import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  answerAck,
  createExcalidrawApiStub,
  createMockSocket,
  simulateReconnect,
  triggerSocketEvent,
  type MockSocket,
} from "./_helpers/mock-socket";

let nextSocket: MockSocket;

vi.mock("../lib/services/socket", () => ({
  createSocket: () => nextSocket,
}));

vi.mock("@excalidraw/excalidraw", () => ({
  restoreElements: (els: unknown[]) => els,
  exportScene: vi.fn(async () => new Blob([""], { type: "image/png" })),
}));

vi.mock("../api/diagrams", () => ({
  diagramsApi: {
    saveScene: vi.fn(async () => ({ ok: true })),
    updateThumbnail: vi.fn(async () => ({})),
  },
}));

import { useCollaboration, type JoinMode } from "../lib/hooks/useCollaboration";
import { diagramsApi } from "../api/diagrams";
import { boardFilesApi } from "../api/board-files";
import { snapshotsApi } from "../api/snapshots";
import { forgetPerson, UnsavedCopy } from "../lib/unsaved-copy";

const EDIT_EVENTS = ["scene-delta", "scene-update", "save-scene"];

const canvasPrefs = {
  gridModeEnabled: false,
  gridSize: 10,
  viewBackgroundColor: "#fff",
  objectsSnapModeEnabled: false,
};

const signedIn: JoinMode = { type: "authenticated", roomId: "diag-1", userId: "me" };
const guest: JoinMode = { type: "guest", shareToken: "tok", guestName: "Visitor" };

function renderBoard(joinMode = signedIn) {
  const hook = renderHook(() =>
    useCollaboration({
      diagramId: "diag-1",
      joinMode,
      initialElements: [],
      initialAppState: {},
      canvasPrefs,
    }),
  );
  act(() => {
    triggerSocketEvent(nextSocket, "connect");
  });
  return hook;
}

function joinAs(role: string) {
  act(() => {
    triggerSocketEvent(nextSocket, "room-joined", { roomId: "diag-1", role, userId: "me" });
  });
}

function sentEdits() {
  return nextSocket.emit.mock.calls.filter(([event]) => EDIT_EVENTS.includes(event as string));
}

describe("useCollaboration roles", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    nextSocket = createMockSocket({ id: "sock-1" });
    vi.mocked(diagramsApi.saveScene).mockClear();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("the board stays read-only until the room join names a role", () => {
    const { result } = renderBoard();

    expect(result.current.canEdit).toBe(false);
    expect(result.current.viewModeEnabled).toBe(true);
  });

  test.each(["owner", "editor"])("an %s gets an editable canvas once joined", (role) => {
    const { result } = renderBoard();

    joinAs(role);

    expect(result.current.canEdit).toBe(true);
    expect(result.current.viewModeEnabled).toBe(false);
  });

  test("a viewer stays in view mode and sends no edits, not even on an explicit save", async () => {
    const { result } = renderBoard();
    joinAs("viewer");

    act(() => {
      result.current.onChange([{ id: "e1", version: 2 }], { scrollX: 0, scrollY: 0 });
    });
    await act(async () => {
      vi.advanceTimersByTime(2_000);
      await result.current.flushSave();
    });

    expect(result.current.viewModeEnabled).toBe(true);
    expect(sentEdits()).toEqual([]);
    expect(diagramsApi.saveScene).not.toHaveBeenCalled();
  });

  test("an editor following someone is put in view mode, and back to editing after", () => {
    const { result } = renderBoard();
    joinAs("editor");
    act(() => {
      triggerSocketEvent(nextSocket, "room-presence", {
        users: [{ userId: "leader", name: "Leader" }],
      });
    });

    act(() => result.current.setFollowingUserId("leader"));
    expect(result.current.viewModeEnabled).toBe(true);

    act(() => result.current.setFollowingUserId(null));
    expect(result.current.viewModeEnabled).toBe(false);
  });
});

describe("useCollaboration without a connection", () => {
  type El = { id: string; version: number };
  const view = { scrollX: 0, scrollY: 0, zoom: { value: 1 } };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    nextSocket = createMockSocket({ id: "sock-1" });
    vi.mocked(diagramsApi.saveScene)
      .mockReset()
      .mockResolvedValue({ ok: true } as never);
    localStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  /** An open board, whose canvas reports each change of its scene as the real one does. */
  async function openBoard(joinMode: JoinMode, elements: El[]) {
    const hook = renderBoard(joinMode);
    const canvas = createExcalidrawApiStub();
    const show = canvas.updateScene.getMockImplementation()!;
    canvas.updateScene.mockImplementation((scene) => {
      show(scene);
      queueMicrotask(() => hook.result.current.onChange(canvas._state.elements, view));
    });
    act(() => {
      hook.result.current.onExcalidrawApi(canvas as never);
      hook.result.current.editorPresence.onInitialize?.(canvas as never);
    });
    const join = async (serverElements: El[], revision = 4) => {
      await act(async () => {
        const scene = { elements: serverElements, activeSceneId: "s1", revision };
        triggerSocketEvent(nextSocket, "scene-from-db", scene);
        // The canvas can show the scene, and report it, before the next message arrives.
        await vi.advanceTimersByTimeAsync(0);
        triggerSocketEvent(nextSocket, "room-joined", { role: "editor", userId: "me" });
        await vi.advanceTimersByTimeAsync(0);
      });
    };
    await join(elements);
    return {
      ...hook,
      canvas,
      offered: () => {
        const offer = hook.result.current.recovery.offer;
        return offer && (offer.elements as El[]).map(({ id }) => id);
      },
      draw: (el: El) =>
        act(() => canvas.updateScene({ elements: [...canvas._state.elements, el] })),
      onCanvas: () => (canvas._state.elements as El[]).map(({ id }) => id).sort(),
      cut: () =>
        act(() => {
          nextSocket.connected = false;
          triggerSocketEvent(nextSocket, "disconnect", "transport close");
        }),
      comeBack: async (serverElements: El[], revision?: number) => {
        act(() => simulateReconnect(nextSocket));
        await join(serverElements, revision);
      },
    };
  }

  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const saved = () =>
    nextSocket.emit.mock.calls
      .filter(([event]) => event === "save-scene")
      .map(([, { elements }]) => (elements as El[]).map(({ id }) => id).sort());

  test("what a guest drew without the connection is saved after it, with no new change", async () => {
    const board = await openBoard(guest, [{ id: "shared", version: 1 }]);
    board.cut();
    await board.draw({ id: "mine", version: 1 });
    await wait(60_000);
    expect(board.result.current.saveLabel).toBe("Unsaved");
    expect(sentEdits()).toEqual([]);

    await board.comeBack([
      { id: "shared", version: 1 },
      { id: "theirs", version: 1 },
    ]);
    await wait(2_000);

    expect(board.onCanvas()).toEqual(["mine", "shared", "theirs"]);
    expect(saved()).toEqual([["mine", "shared", "theirs"]]);
    const deltas = sentEdits().filter(([event]) => event === "scene-delta");
    expect(deltas.map(([, { changed }]) => (changed as El[]).map(({ id }) => id))).toEqual([
      ["mine"],
    ]);
    await act(async () => answerAck(nextSocket, "save-scene", { ok: true }));
    expect(board.result.current.saveState).toBe("saved");
  });

  test("a REST save still on its way when the board comes back does not lose its edits", async () => {
    vi.mocked(diagramsApi.saveScene).mockReturnValue(new Promise(() => {}) as never);
    const board = await openBoard(signedIn, [{ id: "shared", version: 1 }]);
    board.cut();
    await board.draw({ id: "mine", version: 1 });
    await wait(2_000);
    expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);

    await board.comeBack([{ id: "shared", version: 1 }]);
    await wait(2_000);

    expect(board.onCanvas()).toEqual(["mine", "shared"]);
    expect(saved()).toEqual([["mine", "shared"]]);
  });

  test("a guest who leaves right after drawing is saved before the socket closes", async () => {
    const board = await openBoard(guest, []);
    await board.draw({ id: "mine", version: 1 });
    board.unmount();
    await vi.advanceTimersByTimeAsync(100);
    expect(saved()).toEqual([["mine"]]);
    expect(nextSocket.disconnect).not.toHaveBeenCalled();

    answerAck(nextSocket, "save-scene", { ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(nextSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  test("a guest whose last save gets no answer does not stay connected", async () => {
    const board = await openBoard(guest, []);
    await board.draw({ id: "mine", version: 1 });
    board.unmount();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(nextSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  describe("recovering what was never saved", () => {
    const copy = new UnsavedCopy("me", "diag-1");
    const shared = { id: "shared", version: 1 };
    const mine = { id: "mine", version: 1 };
    const theirs = { id: "theirs", version: 1 };
    const noNetwork = () =>
      vi.mocked(diagramsApi.saveScene).mockRejectedValue(new Error("network"));

    /** Draws without a network, and closes the page. */
    async function loseWork() {
      noNetwork();
      const board = await openBoard(signedIn, [shared]);
      board.cut();
      await board.draw(mine);
      await wait(2_000);
      board.unmount();
      await vi.advanceTimersByTimeAsync(10_000);
      nextSocket = createMockSocket({ id: "sock-2" });
      vi.mocked(diagramsApi.saveScene)
        .mockReset()
        .mockResolvedValue({ ok: true } as never);
    }

    test("the next visit offers it, and recovering keeps what others added", async () => {
      await loseWork();
      const board = await openBoard(signedIn, [shared, theirs]);
      expect(board.offered()).toEqual(["mine"]);
      expect(board.onCanvas()).toEqual(["shared", "theirs"]);

      let done: Promise<boolean>;
      await act(async () => {
        done = board.result.current.recovery.recover();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(board.onCanvas()).toEqual(["mine", "shared", "theirs"]);
      expect(board.offered()).toBeNull();
      expect(copy.read(), "the server does not have it yet").not.toBeNull();
      await act(async () => answerAck(nextSocket, "save-scene", { ok: true }));
      expect(await done!).toBe(true);
      expect(copy.read()).toBeNull();
    });

    test("recovering without a connection keeps the copy, and says that it is not saved", async () => {
      await loseWork();
      const board = await openBoard(signedIn, [shared]);
      noNetwork();
      board.cut();
      let saved: boolean | undefined;
      await act(async () => {
        saved = await board.result.current.recovery.recover();
      });
      expect(saved).toBe(false);
      expect(board.onCanvas()).toEqual(["mine", "shared"]);
      expect(copy.read()?.elements).toEqual([mine]);
    });

    test("nothing is offered when the server has it already, or a newer one", async () => {
      await loseWork();
      const board = await openBoard(signedIn, [shared, { id: "mine", version: 2 }]);
      expect(board.offered()).toBeNull();
      expect(copy.read()).toBeNull();
    });

    test.each(["error", "saving"])(
      "a save that arrived but whose answer was lost is safe after the next join (%s)",
      async (badge) => {
        const board = await openBoard(signedIn, [shared]);
        await board.draw(mine);
        await wait(2_000);
        noNetwork();
        board.cut();
        if (badge === "error") await wait(10_000);
        expect(board.result.current.saveState).toBe(badge);
        expect(copy.read()).not.toBeNull();

        await board.comeBack([shared, mine]);
        expect(board.result.current.saveState).toBe("saved");
        expect(copy.read()).toBeNull();
        await wait(20_000);
        expect(board.result.current.saveState).toBe("saved");
      },
    );

    test("a page whose browser now has the session of somebody else sends nothing", async () => {
      noNetwork();
      const board = await openBoard(signedIn, [shared]);
      board.cut();
      await board.draw(mine);
      await wait(20_000);
      vi.mocked(diagramsApi.saveScene).mockClear();
      nextSocket.emit.mockClear();

      act(() => simulateReconnect(nextSocket));
      await act(async () => {
        const scene = { elements: [shared], activeSceneId: "s1", revision: 4, userId: "bob" };
        triggerSocketEvent(nextSocket, "scene-from-db", scene);
        await vi.advanceTimersByTimeAsync(20_000);
        triggerSocketEvent(nextSocket, "room-joined", { role: "editor", userId: "bob" });
      });
      await wait(20_000);

      expect(board.result.current.canEdit).toBe(false);
      expect(board.result.current.connectionError).toMatch(/Somebody else/);
      expect(sentEdits()).toEqual([]);
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
      board.unmount();
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
      expect(copy.read()?.elements).toEqual([mine]);
      expect(new UnsavedCopy("bob", "diag-1").read()).toBeNull();
    });

    test("storing a version sends none of the other images of the board again", async () => {
      const image = (id: string) => ({ id, version: 1, type: "image", fileId: id.repeat(40) });
      const file = (id: string) => ({
        [id.repeat(40)]: {
          id: id.repeat(40),
          mimeType: "image/png",
          dataURL: "data:image/png;base64,AA==",
        },
      });
      const put = vi.spyOn(boardFilesApi, "put").mockResolvedValue(undefined as never);
      vi.spyOn(snapshotsApi, "create").mockResolvedValue({} as never);
      copy.keep([image("b")], file("b") as never);

      const board = await openBoard(signedIn, [image("a")]);
      board.canvas._state.files = file("a") as never;
      const report = () =>
        act(async () => {
          board.result.current.onChange(board.canvas._state.elements, view);
          await vi.waitFor(() => expect(board.result.current.boardFiles.getState()).toBe("idle"));
        });
      await report();
      expect(put).toHaveBeenCalledTimes(1);

      await act(() => board.result.current.recovery.saveAsVersion!());
      await report();
      expect(put.mock.calls.map(([, id]) => id[0])).toEqual(["a", "b"]);
    });

    describe("an image that was not sent yet", () => {
      const id = "f".repeat(40);
      const image = { id: "i", version: 1, type: "image", fileId: id };
      const dataURL = "data:image/png;base64,AA==";
      const files = { [id]: { id, mimeType: "image/png", dataURL } };
      const notThere = () =>
        vi.spyOn(boardFilesApi, "get").mockRejectedValue({ response: { status: 404 } });
      const settle = () => act(() => vi.advanceTimersByTimeAsync(10));

      /** Its element is saved, and the page closes before the image arrives. */
      async function loseImage() {
        const put = vi.spyOn(boardFilesApi, "put").mockRejectedValue(new Error("network"));
        const board = await openBoard(signedIn, [shared]);
        board.canvas._state.files = files as never;
        await board.draw(image);
        await wait(2_000);
        await act(async () => answerAck(nextSocket, "save-scene", { ok: true }));
        expect(copy.read()).toMatchObject({ elements: [], files });
        board.result.current.boardFiles.stop();
        board.unmount();
        nextSocket = createMockSocket({ id: "sock-2" });
        return put;
      }

      test("is offered at the next visit, and goes from the copy once the server has it", async () => {
        const put = await loseImage();
        notThere();
        const board = await openBoard(signedIn, [shared, image]);
        await settle();
        expect(board.offered()).toEqual(["i"]);

        put.mockReset().mockRejectedValueOnce(new Error("network")).mockResolvedValue(undefined);
        await act(async () => {
          void board.result.current.recovery.recover();
          await vi.advanceTimersByTimeAsync(500);
        });
        expect(copy.read()?.files).toEqual(files);
        await wait(5_000);
        expect(put.mock.lastCall?.slice(0, 2)).toEqual([{ diagramId: "diag-1", userId: "me" }, id]);
        expect(copy.read()).toBeNull();
        board.unmount();
      });

      test.each([
        ["the server has it after all", [shared, image], false],
        ["it is not on the board any more", [shared], true],
      ])("is not offered when %s", async (_, server, isMissing) => {
        await loseImage();
        if (isMissing) notThere();
        else
          vi.spyOn(boardFilesApi, "get").mockResolvedValue(new Blob(["x"], { type: "image/png" }));
        const board = await openBoard(signedIn, server);
        await settle();
        await vi.waitFor(() => expect(copy.read()).toBeNull());
        expect(board.offered()).toBeNull();
      });
    });

    test("a guest is asked before the page closes with an offer that is nowhere else", async () => {
      const closing = () => {
        const event = new Event("beforeunload", { cancelable: true });
        act(() => void window.dispatchEvent(event));
        return event.defaultPrevented;
      };
      const board = await openBoard(guest, [shared]);
      board.cut();
      await board.draw(mine);
      await wait(2_000);
      await board.comeBack([theirs], 5);
      await wait(2_000);
      expect(closing()).toBe(true);
      act(() => board.result.current.recovery.discard());
      expect(closing()).toBe(false);
    });

    test("a sign-out in another tab leaves the board to read only", async () => {
      const board = await openBoard(signedIn, [shared]);
      await board.draw(mine);
      forgetPerson("me");
      await wait(20_000);
      expect(board.result.current.canEdit).toBe(false);
      expect(board.result.current.stopped).toBe(true);
      expect(board.result.current.connectionError).toMatch(/logged out in another tab/);
      expect(saved()).toEqual([]);
      expect(board.onCanvas()).toEqual(["mine", "shared"]);
    });

    test("somebody else at the same browser is not offered it", async () => {
      await loseWork();
      localStorage.setItem(
        "drawhaus_unsaved_other_diag-1",
        localStorage.getItem("drawhaus_unsaved_me_diag-1")!,
      );
      localStorage.removeItem("drawhaus_unsaved_me_diag-1");
      expect((await openBoard(signedIn, [shared])).offered()).toBeNull();
    });

    test("discarding deletes the copy and leaves the board alone", async () => {
      await loseWork();
      const board = await openBoard(signedIn, [shared]);
      act(() => board.result.current.recovery.discard());
      expect(board.offered()).toBeNull();
      expect(copy.read()).toBeNull();
      expect(board.onCanvas()).toEqual(["shared"]);
    });

    test("a version has the unsaved work, and the copy goes only once it is stored", async () => {
      await loseWork();
      const board = await openBoard(signedIn, [shared, theirs]);
      const create = vi.spyOn(snapshotsApi, "create").mockRejectedValueOnce(new Error("503"));
      const save = () => act(() => board.result.current.recovery.saveAsVersion!());
      await expect(save()).rejects.toThrow("503");
      expect(board.offered()).toEqual(["mine"]);
      expect(copy.read()).not.toBeNull();

      create.mockResolvedValueOnce({} as never);
      await save();
      const content = create.mock.lastCall?.[2]?.elements as El[];
      expect(content.map(({ id }) => id).sort()).toEqual(["mine", "shared", "theirs"]);
      expect(board.onCanvas()).toEqual(["shared", "theirs"]);
      expect(copy.read()).toBeNull();
    });

    test("a reconnect of the same visit merges, and asks nothing", async () => {
      noNetwork();
      const board = await openBoard(signedIn, [shared]);
      board.cut();
      await board.draw(mine);
      await wait(10 * 60_000);
      await board.comeBack([shared]);
      expect(board.offered()).toBeNull();
      expect(board.onCanvas()).toEqual(["mine", "shared"]);
    });

    test.each([
      ["signed in", signedIn],
      ["a guest", guest],
    ])("%s, a scene that was replaced meanwhile offers what it took away", async (_, who) => {
      noNetwork();
      const board = await openBoard(who, [shared]);
      board.cut();
      await board.draw(mine);
      await wait(2_000);
      await board.comeBack([theirs], 5);
      expect(board.onCanvas()).toEqual(["theirs"]);
      expect(board.offered()).toEqual(["mine"]);
      expect(board.result.current.recovery.saveAsVersion === null).toBe(who === guest);

      await act(async () => {
        void board.result.current.recovery.recover();
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(board.onCanvas()).toEqual(["mine", "theirs"]);
    });

    test("a board opened again does not wait for ever for a save that stalls", async () => {
      vi.mocked(diagramsApi.saveScene).mockReturnValue(new Promise(() => {}) as never);
      const first = await openBoard(signedIn, [shared]);
      await first.draw(mine);
      first.unmount();
      nextSocket = createMockSocket({ id: "sock-2" });

      const board = await openBoard(signedIn, [shared]);
      expect(board.offered()).toBeNull();
      await wait(5_000);
      expect(board.offered()).toEqual(["mine"]);
    });

    test("a board opened again waits for the save of the last visit before it offers", async () => {
      const save = Promise.withResolvers<unknown>();
      vi.mocked(diagramsApi.saveScene).mockReturnValue(save.promise as never);
      const first = await openBoard(signedIn, [shared]);
      await first.draw(mine);
      first.unmount();
      nextSocket = createMockSocket({ id: "sock-2" });

      const board = await openBoard(signedIn, [shared]);
      expect(board.offered()).toBeNull();
      await act(async () => save.resolve({ ok: true }));
      expect(board.offered()).toBeNull();
      expect(copy.read()).toBeNull();
    });
  });
});
