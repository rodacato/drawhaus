import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  answerAck,
  createMockSocket,
  createExcalidrawApiStub,
  makeRef,
  triggerSocketEvent,
  type MockSocket,
} from "./_helpers/mock-socket";
import type { Socket } from "socket.io-client";

// Stub the heavy Excalidraw import (only exportScene is reached, and only via thumbnail path).
vi.mock("@excalidraw/excalidraw", () => ({
  exportScene: vi.fn(async () => new Blob([""], { type: "image/png" })),
}));

// Stub the diagrams API surface useSaveManager hits (saveScene + updateThumbnail).
vi.mock("../api/diagrams", () => ({
  diagramsApi: {
    saveScene: vi.fn(async () => ({ ok: true })),
    updateThumbnail: vi.fn(async () => ({})),
  },
}));

import { useSaveManager } from "../lib/hooks/collaboration/useSaveManager";
import { SAVE_ACK_TIMEOUT_MS } from "../lib/collaboration";
import { boardFilesApi } from "../api/board-files";
import { BoardFiles } from "../lib/board-files";
import { SceneSync } from "../lib/scene-sync";
import { forgetPerson, UnsavedCopy } from "../lib/unsaved-copy";
import { diagramsApi } from "../api/diagrams";

type RenderOpts = {
  socket: MockSocket;
  api?: ReturnType<typeof createExcalidrawApiStub>;
  canEdit?: boolean;
  diagramId?: string;
  activeSceneId?: string | null;
  socketConnected?: boolean;
  /** The scene the server sent on join; null for a board still waiting for it. */
  serverScene?: unknown[] | null;
  /** The revision that scene came with. */
  revision?: number | null;
  boardFiles?: BoardFiles;
  isGuest?: boolean;
  copy?: UnsavedCopy;
  onCopyRefused?: () => void;
  onSignedOut?: () => void;
  onTooLarge?: (kept: boolean) => void;
  /** Connected is not enough: the server drops what arrives before the room join. */
  joined?: boolean;
};

function renderSaveManager(opts: RenderOpts) {
  const socket = opts.socket;
  if (opts.socketConnected !== undefined) socket.connected = opts.socketConnected;
  const socketRef = makeRef(socket as unknown as Socket | null);
  const api = opts.api ?? createExcalidrawApiStub();
  const excalidrawApiRef = makeRef(api);
  const sync = new SceneSync();
  if (opts.serverScene !== null) sync.reset(opts.serverScene ?? [], opts.revision ?? null);
  const activeSceneIdRef = makeRef<string | null>(opts.activeSceneId ?? "scene-1");
  const followingUserIdRef = makeRef<string | null>(null);
  const followedViewportRef = makeRef<{ scrollX: number; scrollY: number; zoom: number } | null>(
    null,
  );

  const holdOpen = vi.fn<(work: Promise<unknown>) => void>();
  const stopped = { current: false };
  const access = { canEdit: opts.canEdit ?? true };
  const boardFiles = opts.boardFiles ?? new BoardFiles({ diagramId: "diag-1" });

  return {
    api,
    sync,
    holdOpen,
    stopped,
    access,
    boardFiles,
    activeSceneIdRef,
    followingUserIdRef,
    followedViewportRef,
    ...renderHook(() =>
      useSaveManager({
        socketRef,
        socketGeneration: 1,
        diagramId: opts.diagramId ?? "diag-1",
        activeSceneIdRef,
        excalidrawApiRef: excalidrawApiRef as never,
        sync,
        followingUserIdRef,
        followedViewportRef,
        canEdit: access.canEdit,
        boardFiles,
        isGuest: opts.isGuest ?? false,
        isLive: () => socket.connected && (opts.joined ?? true),
        stopped: stopped.current,
        isStopped: () => stopped.current,
        onSignedOut: opts.onSignedOut ?? (() => {}),
        onTooLarge: opts.onTooLarge,
        ownerId: opts.isGuest ? null : "me",
        copy: opts.copy ?? null,
        onCopyRefused: opts.onCopyRefused,
        holdOpen,
      }),
    ),
  };
}

const appStateBase = { scrollX: 0, scrollY: 0, zoom: { value: 1 } };

function emitted(socket: MockSocket, event: string) {
  return socket.emit.mock.calls.filter((c) => c[0] === event).map((c) => c[1]);
}

/** The ack callback each save-scene emit carried, oldest first. */
function saveAcks(socket: MockSocket) {
  return socket.emit.mock.calls
    .filter((c) => c[0] === "save-scene")
    .map((c) => c.at(-1) as (err: unknown, res?: unknown) => void);
}

function sentVersions(socket: MockSocket) {
  return emitted(socket, "scene-delta").flatMap((d) =>
    (d as { changed: { version: number }[] }).changed.map((e) => e.version),
  );
}

describe("useSaveManager", () => {
  let socket: MockSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.mocked(diagramsApi.saveScene).mockClear();
    vi.mocked(diagramsApi.updateThumbnail).mockClear();
    socket = createMockSocket({ id: "self" });
    socket.connected = true;
    try {
      localStorage.clear();
    } catch {
      /* ignore */
    }
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("initial state is 'idle' with derived label 'Ready'", () => {
    const { result } = renderSaveManager({ socket });
    expect(result.current.saveState).toBe("idle");
    expect(result.current.saveLabel).toBe("Ready");
    expect(result.current.lastSavedAt).toBeNull();
  });

  test("onChange sets saveState='pending' immediately when canEdit", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    expect(result.current.saveState).toBe("pending");
  });

  test("onChange does NOT set pending when canEdit=false", () => {
    const { result } = renderSaveManager({ socket, canEdit: false });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    expect(result.current.saveState).toBe("idle");
  });

  test("onChange emits viewport-update on the throttled window", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], { ...appStateBase, scrollX: 30 });
    });
    const viewportEmits = emitted(socket, "viewport-update");
    expect(viewportEmits.length).toBe(1);
    expect(viewportEmits[0]).toMatchObject({
      roomId: "diag-1",
      scrollX: 30,
      scrollY: 0,
      zoom: 1,
    });
  });

  test("first onChange emits scene-delta with the new elements", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      result.current.onChange(
        [
          { id: "e1", version: 1 },
          { id: "e2", version: 1 },
        ],
        appStateBase,
      );
    });
    const deltas = emitted(socket, "scene-delta");
    expect(deltas.length).toBe(1);
    expect(deltas[0]).toMatchObject({ roomId: "diag-1", sceneId: "scene-1" });
  });

  test("edits and saves carry the revision the scene came with", async () => {
    const { result } = renderSaveManager({ socket, revision: 7 });

    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });

    expect(emitted(socket, "scene-delta")[0]).toMatchObject({ revision: 7 });
    expect(emitted(socket, "save-scene")[0]).toMatchObject({ revision: 7 });
  });

  test("a REST save is checked against the revision of its copy, which stays known", async () => {
    const { result, sync } = renderSaveManager({
      socket,
      socketConnected: false,
      revision: 7,
    });

    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(vi.mocked(diagramsApi.saveScene).mock.lastCall?.[1]).toMatchObject({
      sceneId: "scene-1",
      revision: 7,
    });
    expect(sync.revision).toBe(7);
  });

  test("rapid onChange invocations are throttled (no double-emit within one window)", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    act(() => {
      result.current.onChange([{ id: "e1", version: 2 }], appStateBase);
    });
    // Second call is queued behind the throttle timer; only the first delta has been emitted.
    expect(emitted(socket, "scene-delta").length).toBe(1);
  });

  test("a drag's final version is broadcast although Excalidraw mutates the element in place", () => {
    const { result } = renderSaveManager({ socket });
    const rect = { id: "rect", version: 1 };
    const scene = [rect];

    act(() => result.current.onChange(scene, appStateBase));
    rect.version = 4;
    act(() => result.current.onChange(scene, appStateBase));
    rect.version = 9;
    act(() => result.current.onChange(scene, appStateBase));
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(sentVersions(socket)).toEqual([1, 9]);
  });

  test("a scene that only arrived from the room is neither echoed nor saved", async () => {
    const received = [{ id: "r1", version: 3 }];
    const { result } = renderSaveManager({ socket, serverScene: received });

    act(() => {
      result.current.onChange(received, appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });

    expect(emitted(socket, "scene-delta")).toEqual([]);
    expect(emitted(socket, "save-scene")).toEqual([]);
    expect(result.current.saveState).toBe("idle");
  });

  test("nothing is sent before the server's scene sets the baseline", async () => {
    const { result } = renderSaveManager({ socket, serverScene: null });

    act(() => {
      result.current.onChange([{ id: "cached", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(2_000);
    });

    expect(emitted(socket, "scene-delta")).toEqual([]);
    expect(emitted(socket, "save-scene")).toEqual([]);
  });

  test("debounce: after SAVE_DEBOUNCE_MS the scene is persisted (emits save-scene when connected)", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    socket.emit.mockClear();
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    const saves = emitted(socket, "save-scene");
    expect(saves.length).toBe(1);
    expect(saves[0]).toMatchObject({ roomId: "diag-1", sceneId: "scene-1" });
  });

  test("when socket is disconnected the debounced save is merged over REST", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: false });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    // Let the awaited promise inside persistScene resolve before asserting.
    await act(async () => {
      await Promise.resolve();
    });
    expect(vi.mocked(diagramsApi.saveScene)).toHaveBeenCalledWith(
      "diag-1",
      expect.objectContaining({ elements: expect.any(Array) }),
      "me",
    );
  });

  test("REST fallback path transitions saveState to 'saved' on success", async () => {
    vi.mocked(diagramsApi.saveScene).mockResolvedValueOnce({} as never);
    const { result } = renderSaveManager({ socket, socketConnected: false });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    // Flush microtasks queued by the awaited save + thumbnail import chain.
    for (let i = 0; i < 5; i++)
      await act(async () => {
        await Promise.resolve();
      });
    expect(result.current.saveState).toBe("saved");
    expect(result.current.lastSavedAt).not.toBeNull();
  });

  test("REST fallback path sets saveState='error' when the merged save rejects", async () => {
    vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce(new Error("network"));
    const { result } = renderSaveManager({ socket, socketConnected: false });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    for (let i = 0; i < 5; i++)
      await act(async () => {
        await Promise.resolve();
      });
    expect(result.current.saveState).toBe("error");
  });

  test("scene-saved socket event transitions to 'saved' and updates lastSavedAt", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      triggerSocketEvent(socket, "scene-saved", {});
    });
    expect(result.current.saveState).toBe("saved");
    expect(result.current.lastSavedAt).not.toBeNull();
  });

  test("scene-saved derives label as 'Saved <time>'", () => {
    const { result } = renderSaveManager({ socket });
    act(() => {
      triggerSocketEvent(socket, "scene-saved", {});
    });
    expect(result.current.saveLabel.startsWith("Saved ")).toBe(true);
  });

  test("when following another user, onChange skips the edit path entirely", () => {
    const { result, followingUserIdRef, followedViewportRef, api } = renderSaveManager({ socket });
    followingUserIdRef.current = "u-target";
    followedViewportRef.current = { scrollX: 100, scrollY: 100, zoom: 1 };
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], {
        scrollX: 0,
        scrollY: 0,
        zoom: { value: 1 },
      });
    });
    // No scene-delta should be emitted — we're following someone.
    expect(emitted(socket, "scene-delta").length).toBe(0);
    // The hook snaps the viewport back to the followed user's, outside the undo stack.
    expect(api.updateScene).toHaveBeenCalledWith(
      expect.objectContaining({
        appState: { scrollX: 100, scrollY: 100, zoom: { value: 1 } },
        captureUpdate: "NEVER",
      }),
    );
  });

  test("does not save what belongs to the device, because the scene is shared", async () => {
    const phone = {
      preferredSelectionTool: { type: "lasso", initialized: true },
      inputDevice: "touch",
      minimapEnabled: true,
    };
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    api.getAppState = vi.fn(() => ({ ...appStateBase, ...phone })) as never;
    const { result } = renderSaveManager({ socket, api, socketConnected: false });
    await act(async () => {
      await result.current.flushSave();
    });

    const saved = vi.mocked(diagramsApi.saveScene).mock.lastCall?.[1].appState;
    expect(saved).toEqual(appStateBase);
  });

  test("flushSave forces a persist using the current scene state and returns true on success", async () => {
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    const { result } = renderSaveManager({ socket, api, socketConnected: false });
    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.flushSave();
    });
    expect(vi.mocked(diagramsApi.saveScene)).toHaveBeenCalledWith(
      "diag-1",
      expect.objectContaining({ elements: expect.any(Array) }),
      "me",
    );
    expect(returned).toBe(true);
  });

  test("flushSave persists deleted elements, so the delete survives on the server", async () => {
    const api = createExcalidrawApiStub({
      elements: [
        { id: "kept", version: 1 },
        { id: "gone", version: 2, isDeleted: true },
      ],
    });
    const { result } = renderSaveManager({ socket, api });

    await act(async () => {
      const pending = result.current.flushSave();
      answerAck(socket, "save-scene", { ok: true });
      await pending;
    });

    const [save] = emitted(socket, "save-scene") as { elements: { id: string }[] }[];
    expect(save.elements.map((e) => e.id)).toEqual(["kept", "gone"]);
  });

  test("flushSave returns false when the REST persist fails so callers can react", async () => {
    vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce(new Error("boom"));
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    const { result } = renderSaveManager({ socket, api, socketConnected: false });
    let returned: boolean | undefined;
    await act(async () => {
      returned = await result.current.flushSave();
    });
    expect(returned).toBe(false);
    expect(result.current.saveState).toBe("error");
  });

  test("flushSave reports saved only once the server acknowledges the save", async () => {
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    const { result } = renderSaveManager({ socket, api, socketConnected: true });
    let returned: boolean | undefined;
    await act(async () => {
      const pending = result.current.flushSave();
      answerAck(socket, "save-scene", { ok: true, sceneId: "scene-1" });
      returned = await pending;
    });
    expect(emitted(socket, "save-scene").length).toBe(1);
    expect(returned).toBe(true);
    expect(result.current.saveState).toBe("saved");
    expect(result.current.lastSavedAt).not.toBeNull();
  });

  test("a save the server refuses leaves the board in error and tells the caller", async () => {
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    const { result } = renderSaveManager({ socket, api, socketConnected: true });
    let returned: boolean | undefined;
    await act(async () => {
      const pending = result.current.flushSave();
      answerAck(socket, "save-scene", { ok: false, reason: "stale" });
      returned = await pending;
    });
    expect(returned).toBe(false);
    expect(result.current.saveState).toBe("error");
    expect(result.current.lastSavedAt).toBeNull();
  });

  test("a save the server never answers times out as an error", async () => {
    const api = createExcalidrawApiStub({ elements: [{ id: "x", version: 1 }] });
    const { result } = renderSaveManager({ socket, api, socketConnected: true });
    let returned: boolean | undefined;
    await act(async () => {
      const pending = result.current.flushSave();
      vi.advanceTimersByTime(SAVE_ACK_TIMEOUT_MS);
      returned = await pending;
    });
    expect(returned).toBe(false);
    expect(result.current.saveState).toBe("error");
  });

  test("a refused save is unsaved again, and the next debounce retries it", async () => {
    const { result, sync } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    expect(emitted(socket, "save-scene").length).toBe(1);

    await act(async () => {
      answerAck(socket, "save-scene", { ok: false, reason: "server-error" });
      await Promise.resolve();
    });
    expect(sync.hasUnsaved()).toBe(true);

    await act(async () => {
      vi.advanceTimersByTime(1300);
    });

    const saves = emitted(socket, "save-scene") as { elements: { id: string }[] }[];
    expect(saves.length).toBe(2);
    expect(saves[1].elements.map((e) => e.id)).toEqual(["e1"]);
  });

  test("a save that times out is retried the same way", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    await act(async () => {
      vi.advanceTimersByTime(SAVE_ACK_TIMEOUT_MS);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });

    expect(emitted(socket, "save-scene").length).toBe(2);
  });

  test("a save the server accepts is never retried", async () => {
    const { result, sync } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    await act(async () => {
      answerAck(socket, "save-scene", { ok: true, sceneId: "scene-1" });
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    expect(sync.hasUnsaved()).toBe(false);
    expect(emitted(socket, "save-scene").length).toBe(1);
    expect(result.current.saveState).toBe("saved");
  });

  test("a save the server keeps refusing is retried once, not forever", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    await act(async () => {
      answerAck(socket, "save-scene", { ok: false, reason: "forbidden" });
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    expect(emitted(socket, "save-scene").length).toBe(2);

    await act(async () => {
      answerAck(socket, "save-scene", { ok: false, reason: "forbidden" });
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(4000);
    });

    expect(emitted(socket, "save-scene").length).toBe(2);
    expect(result.current.saveState).toBe("error");
  });

  test("edits made while a doomed save was in flight survive the rollback", async () => {
    const { result, sync } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    act(() => {
      result.current.onChange(
        [
          { id: "e1", version: 1 },
          { id: "e2", version: 1 },
        ],
        appStateBase,
      );
    });
    await act(async () => {
      answerAck(socket, "save-scene", { ok: false, reason: "server-error" });
      await Promise.resolve();
    });

    expect(
      sync.editedIds([
        { id: "e1", version: 1 },
        { id: "e2", version: 1 },
      ]),
    ).toEqual(new Set(["e1", "e2"]));
  });

  test("a refusal that lands after a newer save succeeded does not undo its badge", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    act(() => {
      result.current.onChange([{ id: "e1", version: 2 }], appStateBase);
    });
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    const [first, second] = saveAcks(socket);
    expect(second).toBeDefined();

    await act(async () => {
      second(null, { ok: true, sceneId: "scene-1" });
      await Promise.resolve();
    });
    expect(result.current.saveState).toBe("saved");

    await act(async () => {
      first(null, { ok: false, reason: "server-error" });
      await Promise.resolve();
    });
    expect(result.current.saveState).toBe("saved");
  });

  test("an image that is being sent, or that failed, shows on the badge", async () => {
    const boardFiles = new BoardFiles({ diagramId: "diag-1" });
    const upload = Promise.withResolvers<void>();
    vi.spyOn(boardFilesApi, "put").mockReturnValueOnce(upload.promise);
    const dataURL = "data:image/png;base64,iVBORw==";
    const api = createExcalidrawApiStub({
      files: { a: { id: "a", mimeType: "image/png", dataURL } },
    });
    const { result } = renderSaveManager({ socket, boardFiles, api });

    act(() => result.current.onChange([{ id: "e", type: "image", fileId: "a" }], appStateBase));
    await act(async () => {
      const saved = result.current.flushSave();
      answerAck(socket, "save-scene", { ok: true, sceneId: "scene-1" });
      expect(await saved).toBe(true);
    });
    expect(result.current.saveState).toBe("saving");

    await act(async () => upload.reject(new Error("offline")));
    await vi.waitFor(() => expect(result.current.saveState).toBe("error"));

    vi.mocked(boardFilesApi.put).mockResolvedValueOnce(undefined as never);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await vi.waitFor(() => expect(result.current.saveState).toBe("saved"));
  });

  test("flushSave is a no-op when the excalidraw api is not ready", async () => {
    const socketRef = makeRef(socket as unknown as Socket | null);
    const excalidrawApiRef = makeRef(null);
    const sync = new SceneSync();
    sync.reset([]);
    const { result } = renderHook(() =>
      useSaveManager({
        socketRef,
        socketGeneration: 1,
        diagramId: "diag-1",
        activeSceneIdRef: makeRef<string | null>("scene-1"),
        excalidrawApiRef: excalidrawApiRef as never,
        sync,
        followingUserIdRef: makeRef<string | null>(null),
        followedViewportRef: makeRef<{ scrollX: number; scrollY: number; zoom: number } | null>(
          null,
        ),
        canEdit: true,
        boardFiles: new BoardFiles({ diagramId: "diag-1" }),
        isGuest: false,
        isLive: () => true,
        stopped: false,
        isStopped: () => false,
        onSignedOut: () => {},
        ownerId: "me",
        copy: null,
        holdOpen: () => {},
      }),
    );
    await act(async () => {
      await result.current.flushSave();
    });
    expect(vi.mocked(diagramsApi.saveScene)).not.toHaveBeenCalled();
  });

  test("cancelPendingTimers prevents the debounced save from firing", async () => {
    const { result } = renderSaveManager({ socket, socketConnected: true });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    socket.emit.mockClear();
    act(() => {
      result.current.cancelPendingTimers();
    });
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(emitted(socket, "save-scene").length).toBe(0);
  });

  test("persistScene aborts when the captured scene id no longer matches the active scene", async () => {
    const { result, activeSceneIdRef } = renderSaveManager({ socket, socketConnected: false });
    act(() => {
      result.current.onChange([{ id: "e1", version: 1 }], appStateBase);
    });
    // Active scene changes BEFORE debounce fires — persist should bail out.
    activeSceneIdRef.current = "scene-different";
    await act(async () => {
      vi.advanceTimersByTime(1300);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(vi.mocked(diagramsApi.saveScene)).not.toHaveBeenCalled();
  });

  test("falls back to full scene-update when delta removes more than 50% of elements", () => {
    const { result } = renderSaveManager({ socket });
    // Seed previous elements via a first onChange (4 elements).
    act(() => {
      result.current.onChange(
        [
          { id: "a", version: 1 },
          { id: "b", version: 1 },
          { id: "c", version: 1 },
          { id: "d", version: 1 },
        ],
        appStateBase,
      );
    });
    socket.emit.mockClear();
    // Wait past the throttle window so the next onChange emits immediately.
    act(() => {
      vi.advanceTimersByTime(200);
    });
    // Remove 3 of 4 => >50%, should emit scene-update (full) not scene-delta.
    act(() => {
      result.current.onChange([{ id: "a", version: 1 }], appStateBase);
    });
    expect(emitted(socket, "scene-update").length).toBe(1);
    expect(emitted(socket, "scene-delta").length).toBe(0);
  });

  const draw = (version: number) => [{ id: "a", version }];

  test("a socket that is connected but not in the room yet is not used to save", async () => {
    const { result } = renderSaveManager({ socket, joined: false });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  test("a refused REST save leaves the edits unsaved", async () => {
    vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce({ response: { status: 409 } });
    const { result, sync } = renderSaveManager({ socket, socketConnected: false, revision: 1 });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));

    expect(sync.hasUnsaved()).toBe(true);
    expect(result.current.saveState).toBe("error");
  });

  test("a guest without the socket keeps the edits and is told that they are unsaved", async () => {
    const { result, sync } = renderSaveManager({ socket, socketConnected: false, isGuest: true });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(5_000));

    expect(diagramsApi.saveScene).not.toHaveBeenCalled();
    expect(sync.hasUnsaved()).toBe(true);
    expect(result.current.saveLabel).toBe("Unsaved");
  });

  test("somebody who draws without a pause is saved every 10 s", async () => {
    const { result } = renderSaveManager({ socket });
    for (let i = 1; i <= 50; i += 1) {
      act(() => result.current.onChange(draw(i), appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(500));
    }
    expect(emitted(socket, "save-scene")).toHaveLength(2);
  });

  test("leaving the board saves what the debounce was still holding", async () => {
    const { result, unmount, holdOpen } = renderSaveManager({ socket, revision: 3 });
    act(() => result.current.onChange(draw(1), appStateBase));
    act(() => vi.advanceTimersByTime(10));
    act(() => result.current.onChange(draw(2), appStateBase));
    unmount();
    await vi.advanceTimersByTimeAsync(10_000);

    expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);
    expect(vi.mocked(diagramsApi.saveScene).mock.lastCall?.[1]).toMatchObject({
      elements: draw(2),
      revision: 3,
    });
    expect(holdOpen).not.toHaveBeenCalled();
  });

  test("leaving during a save sends it again, because the socket closes before its answer", async () => {
    const { result, unmount } = renderSaveManager({ socket });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));
    expect(emitted(socket, "save-scene")).toHaveLength(1);

    unmount();

    expect(vi.mocked(diagramsApi.saveScene).mock.lastCall?.[1]).toMatchObject({
      elements: draw(1),
    });
  });

  test("leaving a board with everything saved, or one that is read-only, sends nothing", async () => {
    const saved = renderSaveManager({ socket });
    act(() => saved.result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));
    await act(async () => answerAck(socket, "save-scene", { ok: true }));
    saved.unmount();
    const viewer = renderSaveManager({ socket, canEdit: false });
    act(() => viewer.result.current.onChange(draw(1), appStateBase));
    viewer.unmount();

    expect(diagramsApi.saveScene).not.toHaveBeenCalled();
  });

  describe("the copy in this browser", () => {
    const copy = new UnsavedCopy("me", "diag-1");
    const copied = () => copy.read()?.elements ?? null;

    test("has the edits from before they are sent until the server has them", async () => {
      const { result } = renderSaveManager({
        socket,
        copy,
        serverScene: [{ id: "b", version: 1 }],
      });
      act(() => result.current.onChange([...draw(1), { id: "b", version: 1 }], appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(1300));
      expect(emitted(socket, "save-scene")).toHaveLength(1);
      expect(copied()).toEqual(draw(1));

      await act(async () => answerAck(socket, "save-scene", { ok: true }));
      expect(copied()).toBeNull();
    });

    test("stays when a board is left without a network", async () => {
      vi.mocked(diagramsApi.saveScene)
        .mockRejectedValueOnce(new Error("network"))
        .mockRejectedValueOnce(new Error("network"));
      const { result, unmount } = renderSaveManager({ socket, copy, socketConnected: false });
      act(() => result.current.onChange(draw(1), appStateBase));
      unmount();
      await vi.advanceTimersByTimeAsync(10_000);

      expect(diagramsApi.saveScene).toHaveBeenCalledTimes(2);
      expect(copied()).toEqual(draw(1));
    });

    test("keeps what changed in place while an older save was on its way", async () => {
      const { result } = renderSaveManager({ socket, copy });
      const elements = draw(1);
      act(() => result.current.onChange(elements, appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(1300));
      elements[0].version = 2;
      copy.keep(draw(2), {});
      await act(async () => answerAck(socket, "save-scene", { ok: true }));
      expect(copied()).toEqual(draw(2));
    });

    test("is written before the tab closes", () => {
      const { result } = renderSaveManager({ socket, copy });
      act(() => result.current.onChange(draw(1), appStateBase));
      closeTab();
      expect(copied()).toEqual(draw(1));
    });

    test("has the work of a page whose session ended, which leaves without a prompt or a save", async () => {
      const hook = renderSaveManager({ socket, copy, socketConnected: false });
      vi.mocked(diagramsApi.saveScene).mockImplementationOnce(async () => {
        hook.stopped.current = true;
        throw new Error("401");
      });
      act(() => hook.result.current.onChange(draw(1), appStateBase));
      expect(closeTab(), "nobody knows yet that the session ended").toBe(true);
      await act(() => vi.advanceTimersByTimeAsync(0));

      act(() => hook.result.current.onChange(draw(2), appStateBase));
      expect(closeTab()).toBe(false);
      expect(closeTab()).toBe(false);
      await act(() => vi.advanceTimersByTimeAsync(30_000));
      expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);
      expect(copied()).toEqual(draw(2));
      expect(hook.result.current.saveState).toBe("error");
    });

    test("a page whose session ended still asks when the browser has no room for the copy", () => {
      const hook = renderSaveManager({ socket, copy });
      act(() => hook.result.current.onChange(draw(1), appStateBase));
      hook.stopped.current = true;
      const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      expect(closeTab()).toBe(true);
      full.mockRestore();
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
    });

    test("a page left open after a sign-out in another tab stops, and asks before it closes", async () => {
      const hook = renderSaveManager({
        socket,
        copy,
        onSignedOut: () => {
          hook.stopped.current = true;
        },
      });
      act(() => hook.result.current.onChange(draw(1), appStateBase));
      forgetPerson("me");
      await act(() => vi.advanceTimersByTimeAsync(30_000));

      expect(hook.stopped.current).toBe(true);
      expect(emitted(socket, "save-scene")).toEqual([]);
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
      expect(copied()).toBeNull();
      expect(closeTab()).toBe(true);
    });

    test.each([
      ["unsaved work", draw(1), false],
      ["nothing unsaved", [{ id: "b", version: 1 }], true],
    ])("a stopped page with %s says if it is saved", async (_, elements, isSaved) => {
      const serverScene = [{ id: "b", version: 1 }];
      const api = createExcalidrawApiStub({ elements });
      const hook = renderSaveManager({ socket, copy, api, serverScene });
      act(() => hook.result.current.onChange(elements, appStateBase));
      hook.stopped.current = true;
      hook.access.canEdit = false;
      hook.rerender();

      expect(await act(() => hook.result.current.flushSave())).toBe(isSaved);
      expect(emitted(socket, "save-scene")).toEqual([]);
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
    });

    test("a page that stopped asks when its image did not fit in the browser", () => {
      const hook = renderSaveManager({ socket, copy });
      const image = { id: "i", version: 1, type: "image", fileId: "f" };
      hook.api._state.files = { f: { id: "f", dataURL: "x".repeat(2_000) } } as never;
      vi.spyOn(boardFilesApi, "put").mockReturnValue(new Promise(() => {}));
      act(() => hook.result.current.onChange([image], appStateBase));
      hook.stopped.current = true;
      const store = Storage.prototype.setItem;
      const small = vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
        this: Storage,
        key: string,
        value: string,
      ) {
        if (value.length > 1_000) throw new DOMException("full", "QuotaExceededError");
        store.call(this, key, value);
      });
      expect(closeTab()).toBe(true);
      small.mockRestore();
      expect(copied()).toEqual([image]);
      hook.boardFiles.stop();
    });

    test("says once that there is no room for it, and only when the save fails too", async () => {
      const full = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      const onCopyRefused = vi.fn();
      const { result } = renderSaveManager({ socket, copy, onCopyRefused });
      act(() => result.current.onChange(draw(1), appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(1300));
      await act(async () => answerAck(socket, "save-scene", { ok: true }));
      expect(onCopyRefused).not.toHaveBeenCalled();

      socket.connected = false;
      vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce(new Error("network"));
      vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce(new Error("network"));
      act(() => result.current.onChange(draw(2), appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(5_000));
      full.mockRestore();
      expect(diagramsApi.saveScene).toHaveBeenCalledTimes(2);
      expect(onCopyRefused).toHaveBeenCalledTimes(1);
    });
  });

  describe("a board that is too large", () => {
    const copy = new UnsavedCopy("me", "diag-1");
    const big = (id: string, version = 1, more = {}) => ({
      id,
      version,
      text: "x".repeat(6 * 1024 * 1024),
      ...more,
    });
    const small = { id: "s", version: 1 };
    const send = async (hook: ReturnType<typeof renderSaveManager>, elements: unknown[]) => {
      act(() => hook.result.current.onChange(elements, appStateBase));
      await act(() => vi.advanceTimersByTimeAsync(1_300));
    };

    test.each([
      ["signed in", false],
      ["a guest", true],
    ])("%s, it sends nothing, says so once and does not try again", async (_, isGuest) => {
      const onTooLarge = vi.fn();
      const hook = renderSaveManager({
        socket,
        isGuest,
        copy: isGuest ? undefined : copy,
        onTooLarge,
      });
      await send(hook, [big("b")]);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      await send(hook, [big("b"), small]);

      expect(hook.result.current.saveState).toBe("too-large");
      expect(hook.result.current.saveLabel).toBe("Too large");
      expect(onTooLarge).toHaveBeenCalledTimes(1);
      expect(emitted(socket, "save-scene")).toEqual([]);
      expect(emitted(socket, "scene-update")).toEqual([]);
      expect(emitted(socket, "scene-delta")).toEqual([]);
      expect(diagramsApi.saveScene).not.toHaveBeenCalled();
      expect(closeTab()).toBe(true);
    });

    test("it is saved again once what was too large is undone, and the room gets the rest", async () => {
      const onTooLarge = vi.fn();
      const hook = renderSaveManager({ socket, onTooLarge });
      await send(hook, [big("b"), small]);
      // The editor keeps all of the content of what an undo deletes.
      const undone = big("b", 2, { isDeleted: true });
      await send(hook, [undone, small]);

      const light = [{ ...undone, text: "", originalText: "" }, small];
      expect(emitted(socket, "save-scene")).toMatchObject([{ elements: light }]);
      expect(emitted(socket, "scene-update")).toMatchObject([{ elements: light }]);
      await act(async () => answerAck(socket, "save-scene", { ok: true }));
      expect(hook.result.current.saveState).toBe("saved");

      const next = { id: "n", version: 1 };
      await send(hook, [undone, small, next]);
      expect(emitted(socket, "scene-delta"), "the room is live again").toMatchObject([
        { changed: [next] },
      ]);

      await send(hook, [big("b", 3), small, next]);
      expect(onTooLarge, "it is news again").toHaveBeenCalledTimes(2);
    });

    test("a deletion always reaches the server, which may have the element from a teammate", async () => {
      const hook = renderSaveManager({ socket });
      const half = (id: string, version = 1, more = {}) => ({
        ...big(id, version, more),
        text: "x".repeat(3 * 1024 * 1024),
      });
      await send(hook, [half("a")]);
      expect(emitted(socket, "scene-delta")).toHaveLength(1);
      await send(hook, [half("a"), half("b")]);
      expect(hook.result.current.saveState).toBe("too-large");

      await send(hook, [half("a", 2, { isDeleted: true }), half("b")]);
      const last = emitted(socket, "save-scene").at(-1);
      expect(last).toMatchObject({
        elements: [{ id: "a", version: 2, isDeleted: true }, { id: "b" }],
      });
    });

    test("one that only fits in a request goes there, although the socket works", async () => {
      const hook = renderSaveManager({ socket });
      await send(hook, [{ id: "p", version: 1, points: new Array(700_000).fill(0.5) }]);
      expect(emitted(socket, "save-scene")).toEqual([]);
      expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);
      expect(hook.result.current.saveState).toBe("saved");
    });

    test("a refusal of the server for its size is not repeated either", async () => {
      vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce({ response: { status: 413 } });
      const onTooLarge = vi.fn();
      const hook = renderSaveManager({ socket, copy, onTooLarge, socketConnected: false });
      await send(hook, draw(1));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(diagramsApi.saveScene).toHaveBeenCalledTimes(1);
      expect(onTooLarge).toHaveBeenCalledWith(true);
      expect(copy.read()?.elements).toEqual(draw(1));
    });
  });

  test("a view that stays is sent again with each edit, for who starts to follow", () => {
    const { result } = renderSaveManager({ socket });
    act(() => result.current.onChange(draw(1), appStateBase));
    act(() => vi.advanceTimersByTime(1_000));
    expect(emitted(socket, "viewport-update")).toHaveLength(1);
    act(() => result.current.onChange(draw(2), appStateBase));
    expect(emitted(socket, "viewport-update")).toHaveLength(2);
  });

  test("a follower gets the last place where the view stopped", () => {
    const { result } = renderSaveManager({ socket });
    const move = (scrollX: number) =>
      act(() => result.current.onChange([], { ...appStateBase, scrollX }));
    move(10);
    act(() => vi.advanceTimersByTime(16));
    move(300);
    act(() => vi.advanceTimersByTime(16));
    move(500);
    act(() => vi.advanceTimersByTime(5_000));

    const sent = emitted(socket, "viewport-update") as { scrollX: number }[];
    expect(sent.map(({ scrollX }) => scrollX)).toEqual([10, 500]);
  });

  test("a save on leaving that fails is tried once more", async () => {
    vi.mocked(diagramsApi.saveScene).mockRejectedValueOnce(new Error("network"));
    const { result, unmount } = renderSaveManager({ socket });
    act(() => result.current.onChange(draw(1), appStateBase));
    unmount();
    socket.connected = false;
    await vi.advanceTimersByTimeAsync(10_000);

    expect(diagramsApi.saveScene).toHaveBeenCalledTimes(2);
  });

  test("a guest who leaves holds the socket until the save is answered", async () => {
    const { result, unmount, holdOpen } = renderSaveManager({ socket, isGuest: true });
    act(() => result.current.onChange(draw(1), appStateBase));
    act(() => vi.advanceTimersByTime(10));
    act(() => result.current.onChange(draw(2), appStateBase));
    unmount();

    expect(sentVersions(socket)).toEqual([1, 2]);
    expect(emitted(socket, "save-scene")).toHaveLength(1);
    expect(diagramsApi.saveScene).not.toHaveBeenCalled();
    const answered = vi.fn();
    void holdOpen.mock.lastCall![0].then(answered);
    await vi.advanceTimersByTimeAsync(100);
    expect(answered).not.toHaveBeenCalled();
    answerAck(socket, "save-scene", { ok: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(answered).toHaveBeenCalledWith(true);
  });

  function closeTab() {
    const event = new Event("beforeunload", { cancelable: true });
    act(() => void window.dispatchEvent(event));
    return event.defaultPrevented;
  }

  test("closing the tab asks while something is unsaved, and tries to save it", async () => {
    const { result } = renderSaveManager({ socket });
    expect(closeTab()).toBe(false);

    act(() => result.current.onChange(draw(1), appStateBase));
    expect(closeTab()).toBe(true);
    expect(emitted(socket, "save-scene")).toHaveLength(1);

    expect(closeTab(), "the save has no answer yet").toBe(true);
    await act(async () => answerAck(socket, "save-scene", { ok: true }));
    expect(closeTab()).toBe(false);
    expect(emitted(socket, "save-scene")).toHaveLength(1);
  });

  test("the answer to a save does not say Saved while a newer edit is pending", async () => {
    const { result } = renderSaveManager({ socket });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));
    act(() => result.current.onChange(draw(2), appStateBase));

    act(() => triggerSocketEvent(socket, "scene-saved", {}));
    expect(result.current.saveState).toBe("pending");
    await act(async () => answerAck(socket, "save-scene", { ok: true }));
    expect(result.current.saveState).toBe("pending");

    await act(() => vi.advanceTimersByTimeAsync(1300));
    act(() => triggerSocketEvent(socket, "scene-saved", {}));
    expect(result.current.saveState).toBe("saving");
    await act(async () => answerAck(socket, "save-scene", { ok: true }));
    expect(result.current.saveState).toBe("saved");
  });

  test("an older save that fails after a newer one was sent leaves nothing pending", async () => {
    const { result, sync } = renderSaveManager({ socket });
    act(() => result.current.onChange(draw(1), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));
    act(() => result.current.onChange(draw(2), appStateBase));
    await act(() => vi.advanceTimersByTimeAsync(1300));
    const [first, second] = saveAcks(socket);

    await act(async () => first(null, { ok: false, reason: "server-error" }));
    await act(async () => second(null, { ok: true }));

    expect(sync.hasUnsaved()).toBe(false);
    expect(result.current.saveState).toBe("saved");
  });
});
