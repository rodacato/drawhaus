import { describe, test, expect, beforeEach, afterEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { usePresence } from "../lib/hooks/collaboration/usePresence";
import {
  createMockSocket,
  createExcalidrawApiStub,
  makeRef,
  triggerSocketEvent,
  type MockSocket,
} from "./_helpers/mock-socket";
import type { Socket } from "socket.io-client";

// Excalidraw does not load in jsdom; e2e covers the real one.
vi.mock("@excalidraw/excalidraw", () => ({
  PointerBatcher: class {
    constructor(private readonly send: (batch: unknown, delivery: { volatile: boolean }) => void) {}
    push(pointer: unknown, button: string) {
      this.send({ pointer, button, samples: [] }, { volatile: button === "up" });
    }
    stop() {}
    reset() {}
  },
}));

type RenderOpts = {
  socket: MockSocket;
  api?: ReturnType<typeof createExcalidrawApiStub>;
  selfUserId?: string | null;
  diagramId?: string;
};

function renderPresence(opts: RenderOpts) {
  const socketRef = makeRef(opts.socket as unknown as Socket | null);
  const api = opts.api ?? createExcalidrawApiStub();
  const excalidrawApiRef = makeRef(api);
  const followingUserIdRef = makeRef<string | null>(null);
  const followedViewportRef = makeRef<{ scrollX: number; scrollY: number; zoom: number } | null>(
    null,
  );

  return {
    api,
    followingUserIdRef,
    followedViewportRef,
    ...renderHook(() =>
      usePresence({
        socketRef,
        socketGeneration: 1,
        diagramId: opts.diagramId ?? "diag-1",
        excalidrawApiRef: excalidrawApiRef as never,
        followingUserIdRef,
        followedViewportRef,
        selfUserId: opts.selfUserId ?? "self-user",
        editorReady: true,
      }),
    ),
  };
}

describe("usePresence", () => {
  let socket: MockSocket;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"],
    });
    socket = createMockSocket({ id: "self-sock" });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("starts with empty presence and nobody raising a hand", () => {
    const { result } = renderPresence({ socket });
    expect(result.current.presenceUsers).toEqual([]);
    expect(result.current.followingUserId).toBeNull();
    expect(result.current.raisedHands.size).toBe(0);
    expect(result.current.isHandRaised).toBe(false);
  });

  test("room-presence event populates presenceUsers and marks self", () => {
    const { result } = renderPresence({ socket, selfUserId: "u1" });
    act(() => {
      triggerSocketEvent(socket, "room-presence", {
        users: [
          { userId: "u1", name: "Me" },
          { userId: "u2", name: "Other" },
        ],
      });
    });
    expect(result.current.presenceUsers).toHaveLength(2);
    expect(result.current.presenceUsers.find((u) => u.userId === "u1")?.isSelf).toBe(true);
    expect(result.current.presenceUsers.find((u) => u.userId === "u2")?.isSelf).toBe(false);
  });

  const others = (api: ReturnType<typeof createExcalidrawApiStub>) =>
    (api.updateScene.mock.lastCall![0] as unknown as { collaborators: Map<string, unknown> })
      .collaborators;

  test("tells the editor about everybody else, with what they have selected", () => {
    const { api } = renderPresence({ socket, selfUserId: "me" });
    act(() => {
      triggerSocketEvent(socket, "room-presence", {
        users: [
          { userId: "me", name: "Me" },
          { userId: "u2", name: "B" },
        ],
      });
      triggerSocketEvent(socket, "selection-changed", { userId: "u2", elementIds: ["box"] });
    });
    expect([...others(api).keys()]).toEqual(["u2"]);
    expect(others(api).get("u2")).toMatchObject({
      username: "B",
      selectedElementIds: { box: true },
      userState: "active",
    });
    act(() => {
      triggerSocketEvent(socket, "cursor-left", { userId: "u2" });
    });
    expect(others(api).get("u2")).toMatchObject({ selectedElementIds: {} });
  });

  test("moves the cursor of others, and not one for another tab of the same person", () => {
    const { api } = renderPresence({ socket, selfUserId: "me" });
    const update = { pointer: { x: 10, y: 20, tool: "laser" }, button: "down", samples: [] };
    act(() => {
      triggerSocketEvent(socket, "pointer-moved", { userId: "u2", ...update });
      triggerSocketEvent(socket, "pointer-moved", { userId: "me", ...update });
    });
    expect(api.updateCollaboratorPointer.mock.calls).toEqual([["u2", update]]);
  });

  test("shows somebody as idle after a minute without moving, and active again after", () => {
    const { api } = renderPresence({ socket });
    const move = { userId: "u2", pointer: { x: 0, y: 0, tool: "pointer" }, button: "up" };
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [{ userId: "u2", name: "B" }] });
      triggerSocketEvent(socket, "pointer-moved", move);
    });
    act(() => {
      vi.advanceTimersByTime(65_000);
    });
    expect(others(api).get("u2")).toMatchObject({ userState: "idle" });
    act(() => {
      triggerSocketEvent(socket, "pointer-moved", move);
      vi.advanceTimersByTime(5_000);
    });
    expect(others(api).get("u2")).toMatchObject({ userState: "active" });
  });

  test("sends the pointer again when the view moves under the mouse, but not under a finger", async () => {
    const api = createExcalidrawApiStub({ appState: { offsetLeft: 50, offsetTop: 10 } });
    const { result } = renderPresence({ socket, api });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const scrollTo = api.onScrollChange.mock.calls[0][0];
    const canvas = document.body.appendChild(document.createElement("div"));
    canvas.className = "excalidraw";
    const moveTo = (clientX: number, clientY: number, pointerType: string) => {
      const event = new MouseEvent("pointermove", { bubbles: true, clientX, clientY });
      canvas.dispatchEvent(Object.assign(event, { pointerType }));
    };
    const pointer = { x: 100, y: 200, tool: "pointer" as const };

    scrollTo(0, -30, { value: 1 });
    expect(socket.volatile.emit).not.toHaveBeenCalled();

    moveTo(150, 210, "mouse");
    result.current.onPointerUpdate({ pointer, button: "up", pointersMap: new Map() });
    scrollTo(0, -300, { value: 2 });
    expect(socket.volatile.emit).toHaveBeenLastCalledWith(
      "pointer-move",
      expect.objectContaining({ pointer: { x: 50, y: 400, tool: "pointer" }, button: "up" }),
    );

    moveTo(160, 220, "touch");
    scrollTo(0, -600, { value: 2 });
    expect(socket.volatile.emit).toHaveBeenCalledTimes(2);
    canvas.remove();
  });

  test("sends the pointer in the coordinates of the drawing, and only movement may be lost", async () => {
    const { result } = renderPresence({ socket });
    await act(async () => {
      await vi.dynamicImportSettled();
    });
    const pointer = { x: 7, y: 8, tool: "pointer" as const };
    act(() => {
      result.current.onPointerUpdate({ pointer, button: "up", pointersMap: new Map() });
      result.current.onPointerUpdate({ pointer, button: "down", pointersMap: new Map() });
    });
    const sent = { roomId: "diag-1", pointer, samples: [] };
    expect(socket.volatile.emit.mock.calls).toEqual([
      ["pointer-move", { ...sent, button: "up", volatile: true }],
    ]);
    expect(socket.emit.mock.calls).toEqual([
      ["pointer-move", { ...sent, button: "down", volatile: false }],
    ]);
  });

  test("sends the selection once it settles, and not again while it is the same", () => {
    const { result } = renderPresence({ socket });
    const select = (...ids: string[]) =>
      act(() => {
        result.current.onSelectionChange({
          selectedElementIds: Object.fromEntries(ids.map((id) => [id, true])),
        });
      });
    select("a");
    select("a", "b");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    select("a", "b");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(socket.emit.mock.calls).toEqual([
      ["selection-change", { roomId: "diag-1", elementIds: ["a", "b"] }],
    ]);
  });

  test("sends the selection again when somebody joins, so that they see it too", () => {
    const { result } = renderPresence({ socket });
    act(() => {
      result.current.onSelectionChange({ selectedElementIds: { a: true } });
      vi.advanceTimersByTime(100);
    });
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [{ userId: "u2", name: "B" }] });
    });
    const sent = ["selection-change", { roomId: "diag-1", elementIds: ["a"] }];
    expect(socket.emit.mock.calls).toEqual([sent, sent]);
  });

  test("setFollowingUserId updates state and emits request-viewport; clearing it nulls followedViewportRef", () => {
    const { result, followedViewportRef } = renderPresence({ socket });
    // Target must be present in room-presence — otherwise the hook resets following to null.
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [{ userId: "u-target", name: "T" }] });
    });
    followedViewportRef.current = { scrollX: 1, scrollY: 2, zoom: 1 };
    act(() => {
      result.current.setFollowingUserId("u-target");
    });
    expect(result.current.followingUserId).toBe("u-target");
    expect(socket.emit).toHaveBeenCalledWith("request-viewport", {
      roomId: "diag-1",
      targetUserId: "u-target",
    });
    act(() => {
      result.current.setFollowingUserId(null);
    });
    expect(result.current.followingUserId).toBeNull();
    expect(followedViewportRef.current).toBeNull();
  });

  test("stops following when the followed user leaves presence", () => {
    const { result } = renderPresence({ socket });
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [{ userId: "u-target", name: "T" }] });
    });
    act(() => {
      result.current.setFollowingUserId("u-target");
    });
    expect(result.current.followingUserId).toBe("u-target");
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [] });
    });
    expect(result.current.followingUserId).toBeNull();
  });

  test("viewport-updated only applies when matching the followed user", () => {
    const { result, api } = renderPresence({ socket });
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [{ userId: "u-target", name: "T" }] });
    });
    act(() => {
      result.current.setFollowingUserId("u-target");
    });
    act(() => {
      triggerSocketEvent(socket, "viewport-updated", {
        userId: "OTHER",
        scrollX: 9,
        scrollY: 9,
        zoom: 2,
      });
    });
    expect(api.updateScene).not.toHaveBeenCalledWith(
      expect.objectContaining({ appState: expect.anything() }),
    );
    act(() => {
      triggerSocketEvent(socket, "viewport-updated", {
        userId: "u-target",
        scrollX: 100,
        scrollY: 200,
        zoom: 2,
      });
    });
    expect(api.updateScene).toHaveBeenCalledWith(
      expect.objectContaining({
        appState: { scrollX: 100, scrollY: 200, zoom: { value: 2 } },
        captureUpdate: "NEVER",
      }),
    );
  });

  test("provide-viewport responds with current viewport-update", () => {
    const api = createExcalidrawApiStub({
      appState: { scrollX: 5, scrollY: 7, zoom: { value: 1.5 } },
    });
    renderPresence({ socket, api });
    act(() => {
      triggerSocketEvent(socket, "provide-viewport", {});
    });
    expect(socket.emit).toHaveBeenCalledWith(
      "viewport-update",
      expect.objectContaining({ roomId: "diag-1", scrollX: 5, scrollY: 7, zoom: 1.5 }),
    );
  });

  test("hand-raised / hand-lowered update raisedHands set", () => {
    const { result } = renderPresence({ socket });
    act(() => {
      triggerSocketEvent(socket, "hand-raised", { userId: "u3" });
    });
    expect(result.current.raisedHands.has("u3")).toBe(true);
    act(() => {
      triggerSocketEvent(socket, "hand-lowered", { userId: "u3" });
    });
    expect(result.current.raisedHands.has("u3")).toBe(false);
  });

  test("raiseHand emits, marks self in raisedHands, sets isHandRaised=true", () => {
    const { result } = renderPresence({ socket, selfUserId: "me" });
    act(() => {
      result.current.raiseHand();
    });
    expect(socket.emit).toHaveBeenCalledWith("raise-hand", { roomId: "diag-1" });
    expect(result.current.isHandRaised).toBe(true);
    expect(result.current.raisedHands.has("me")).toBe(true);
  });

  test("lowerHand emits and unsets isHandRaised", () => {
    const { result } = renderPresence({ socket, selfUserId: "me" });
    act(() => {
      result.current.raiseHand();
    });
    act(() => {
      result.current.lowerHand();
    });
    expect(socket.emit).toHaveBeenCalledWith("lower-hand", { roomId: "diag-1" });
    expect(result.current.isHandRaised).toBe(false);
    expect(result.current.raisedHands.has("me")).toBe(false);
  });

  test("raised hands are dropped when their user leaves presence", () => {
    const { result } = renderPresence({ socket });
    act(() => {
      triggerSocketEvent(socket, "hand-raised", { userId: "ghost" });
    });
    act(() => {
      triggerSocketEvent(socket, "room-presence", { users: [] });
    });
    expect(result.current.raisedHands.has("ghost")).toBe(false);
  });
});
