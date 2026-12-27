import { describe, test, expect, beforeEach, vi } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import {
  createMockSocket,
  triggerSocketEvent,
  triggerManagerEvent,
  simulateReconnect,
  type MockSocket,
} from "./_helpers/mock-socket";

let nextSocket: MockSocket;
let handshakeAuth: unknown;

vi.mock("../lib/services/socket", () => ({
  createSocket: (auth?: unknown) => {
    handshakeAuth = auth;
    return nextSocket;
  },
}));

// Import AFTER the mock is registered
import { connectionLabel } from "../components/ConnectionBadge";
import { AxiosError, type AxiosAdapter } from "axios";
import { api, sentBy } from "../api/client";
import type { JoinMode } from "../lib/hooks/collaboration/types";
import { useSocketConnection } from "../lib/hooks/collaboration/useSocketConnection";

const authJoin = { type: "authenticated" as const, roomId: "room-1", userId: "me" };
const guestJoin = { type: "guest" as const, shareToken: "tok-9", guestName: "Visitor" };

describe("useSocketConnection", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    handshakeAuth = "not-created";
    nextSocket = createMockSocket({ id: "sock-1" });
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  test("starts in 'connecting' state and increments socketGeneration", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    expect(result.current.connectionState).toBe("connecting");
    expect(result.current.socketGeneration).toBeGreaterThan(0);
    expect(result.current.socketRef.current).toBe(nextSocket);
  });

  test("on 'connect' moves to 'connected' and emits join-room (authenticated)", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    expect(result.current.connectionState).toBe("connected");
    expect(nextSocket.emit).toHaveBeenCalledWith("join-room", { roomId: "room-1" });
  });

  test("on 'connect' (guest mode) emits join-room-guest with token and name", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: guestJoin }));
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    expect(nextSocket.emit).toHaveBeenCalledWith("join-room-guest", {
      shareToken: "tok-9",
      guestName: "Visitor",
    });
  });

  test("a failed attempt is told in plain words while there will be another one", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    const label = () =>
      connectionLabel(result.current.connectionState, result.current.connectionError);

    act(() => triggerSocketEvent(nextSocket, "connect_error", { message: "xhr poll error" }));
    expect(label()).toBe("Connecting...");
    act(() => triggerSocketEvent(nextSocket, "connect"));
    act(() => triggerSocketEvent(nextSocket, "disconnect", "transport close"));
    act(() => triggerSocketEvent(nextSocket, "connect_error", { message: "websocket error" }));
    expect(label()).toBe("Reconnecting...");
  });

  test("a guest socket presents its share token at the handshake", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: guestJoin }));
    expect(handshakeAuth).toEqual({ shareToken: "tok-9" });
  });

  test("an authenticated socket presents no share token and relies on its cookie", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: authJoin }));
    expect(handshakeAuth).toBeUndefined();
  });

  const refused = { message: "Not authorized to connect. Reload the page." };

  test.each([
    ["authenticated", "unauthenticated", authJoin, /session ended/],
    ["guest", "unauthenticated", guestJoin, /link is no longer valid/],
    ["guest", "server-error", guestJoin, /verify your access/],
  ])(
    "a refused %s handshake (%s) says why instead of the raw message",
    (_, reason, joinMode, copy) => {
      const { result } = renderHook(() => useSocketConnection({ diagramId: "d1", joinMode }));
      nextSocket.active = false;
      act(() => {
        triggerSocketEvent(nextSocket, "connect_error", { ...refused, data: { reason } });
      });
      expect(result.current.connectionState).toBe("error");
      expect(result.current.connectionError).toMatch(copy);
    },
  );

  test("'disconnect' sets state to 'disconnected'", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    act(() => {
      triggerSocketEvent(nextSocket, "disconnect", "transport close");
    });
    expect(result.current.connectionState).toBe("disconnected");
  });

  test.each([
    ["authenticated", "session-ended", authJoin, /session ended/],
    ["guest", "share-link-revoked", guestJoin, /link is no longer valid/],
    ["guest", "session-ended", guestJoin, /session ended/],
    ["guest", undefined, guestJoin, /link is no longer valid/],
  ])(
    "a %s board closed by the server (%s) says why instead of reconnecting",
    (_, reason, joinMode, copy) => {
      const { result } = renderHook(() => useSocketConnection({ diagramId: "d1", joinMode }));
      act(() => {
        triggerSocketEvent(nextSocket, "connect");
      });
      act(() => {
        if (reason) triggerSocketEvent(nextSocket, "access-revoked", { reason });
        triggerSocketEvent(nextSocket, "disconnect", "io server disconnect");
      });
      expect(result.current.connectionState).toBe("error");
      expect(result.current.connectionError).toMatch(copy);
    },
  );

  test("a notice without a server disconnect changes nothing on its own", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
      triggerSocketEvent(nextSocket, "access-revoked", { reason: "session-ended" });
    });
    act(() => {
      triggerSocketEvent(nextSocket, "disconnect", "transport close");
    });
    expect(result.current.connectionState).toBe("disconnected");
    expect(result.current.connectionError).toBeNull();
  });

  test("'room-error' transitions to error with the server message", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "room-error", { message: "denied" });
    });
    expect(result.current.connectionState).toBe("error");
    expect(result.current.connectionError).toBe("denied");
  });

  test("'room-joined' populates userRole and selfUserId and clears the error", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "room-joined", { role: "editor", userId: "me" });
    });
    expect(result.current.userRole).toBe("editor");
    expect(result.current.selfUserId).toBe("me");
    expect(result.current.connectionError).toBeNull();
  });

  test("manager 'reconnect_attempt' moves back to 'connecting'", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    act(() => {
      triggerManagerEvent(nextSocket, "reconnect_attempt");
    });
    expect(result.current.connectionState).toBe("connecting");
  });

  test("each reconnect joins the room exactly once and ends 'connected'", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    nextSocket.emit.mockClear();

    for (let cycle = 1; cycle <= 2; cycle++) {
      act(() => {
        triggerSocketEvent(nextSocket, "disconnect", "transport close");
        triggerManagerEvent(nextSocket, "reconnect_attempt", 1);
      });
      expect(result.current.connectionState).toBe("connecting");
      act(() => {
        simulateReconnect(nextSocket);
      });
      expect(result.current.connectionState).toBe("connected");
      const joins = nextSocket.emit.mock.calls.filter(([event]) => event === "join-room");
      expect(joins).toEqual(
        Array.from({ length: cycle }, () => ["join-room", { roomId: "room-1" }]),
      );
    }
  });

  test("a reconnect clears a previous connection error", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => {
      triggerSocketEvent(nextSocket, "room-error", { message: "Join failed" });
    });
    act(() => {
      simulateReconnect(nextSocket);
    });
    expect(result.current.connectionState).toBe("connected");
    expect(result.current.connectionError).toBeNull();
  });

  test("a guest reconnect re-sends join-room-guest once, never join-room", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: guestJoin }));
    act(() => {
      triggerSocketEvent(nextSocket, "connect");
    });
    nextSocket.emit.mockClear();
    act(() => {
      simulateReconnect(nextSocket);
    });
    expect(nextSocket.emit.mock.calls).toEqual([
      ["join-room-guest", { shareToken: "tok-9", guestName: "Visitor" }],
    ]);
  });

  test("a reconnect attempt alone does not join the room", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: authJoin }));
    act(() => {
      triggerManagerEvent(nextSocket, "reconnect_attempt", 1);
    });
    expect(nextSocket.emit).not.toHaveBeenCalled();
  });

  function setHidden(hidden: boolean) {
    vi.spyOn(document, "hidden", "get").mockReturnValue(hidden);
    document.dispatchEvent(new Event("visibilitychange"));
  }

  test.each([
    ["the network is back", () => window.dispatchEvent(new Event("online"))],
    ["the tab is visible again", () => setHidden(false)],
  ])("when %s it connects at once instead of waiting for the next attempt", (_, comeBack) => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    nextSocket.connected = false;
    act(() => triggerSocketEvent(nextSocket, "disconnect", "transport close"));
    act(comeBack);

    expect(nextSocket.connect).toHaveBeenCalledTimes(1);
    expect(result.current.connectionState).toBe("connecting");
  });

  test("it does not connect again while connected, hidden, or refused by the server", () => {
    renderHook(() => useSocketConnection({ diagramId: "d1", joinMode: authJoin }));
    act(() => void window.dispatchEvent(new Event("online")));
    nextSocket.connected = false;
    act(() => setHidden(true));
    nextSocket.active = false;
    act(() => setHidden(false));
    act(() => void window.dispatchEvent(new Event("online")));

    expect(nextSocket.connect).not.toHaveBeenCalled();
  });

  test("it is live only between the scene of the room and the next cut", () => {
    const { result } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    act(() => triggerSocketEvent(nextSocket, "connect"));
    expect(result.current.isLive()).toBe(false);
    act(() => triggerSocketEvent(nextSocket, "scene-from-db", { elements: [] }));
    expect(result.current.isLive()).toBe(true);
    act(() => triggerSocketEvent(nextSocket, "disconnect", "transport close"));
    act(() => triggerSocketEvent(nextSocket, "connect"));
    expect(result.current.isLive()).toBe(false);
  });

  test("a save that holds the socket open is answered before it closes", async () => {
    const { result, unmount } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: guestJoin }),
    );
    const save = Promise.withResolvers<boolean>();
    result.current.holdOpen(save.promise);
    unmount();
    expect(nextSocket.disconnect).not.toHaveBeenCalled();

    save.resolve(true);
    await waitFor(() => expect(nextSocket.disconnect).toHaveBeenCalledTimes(1));
  });

  test("disconnects the socket on unmount and clears the ref", () => {
    const { result, unmount } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    expect(result.current.socketRef.current).toBe(nextSocket);
    unmount();
    expect(nextSocket.disconnect).toHaveBeenCalled();
    expect(result.current.socketRef.current).toBeNull();
  });

  test("after unmount events do NOT mutate state (cancelled flag)", async () => {
    const { result, unmount } = renderHook(() =>
      useSocketConnection({ diagramId: "d1", joinMode: authJoin }),
    );
    unmount();
    act(() => {
      triggerSocketEvent(nextSocket, "room-joined", { role: "admin", userId: "after" });
    });
    await waitFor(() => {
      expect(result.current.userRole).toBeNull();
      expect(result.current.selfUserId).toBeNull();
    });
  });

  test("changing diagramId tears down the old socket and creates a new one", () => {
    const first = nextSocket;
    const { rerender } = renderHook(
      ({ id }) => useSocketConnection({ diagramId: id, joinMode: authJoin }),
      { initialProps: { id: "d1" } },
    );
    nextSocket = createMockSocket({ id: "sock-2" });
    rerender({ id: "d2" });
    expect(first.disconnect).toHaveBeenCalled();
  });

  describe("a page that may not send anything more", () => {
    const unauthorized: AxiosAdapter = async (config) => {
      const response = { status: 401, statusText: "", headers: {}, config, data: {} };
      throw new AxiosError("401", "ERR_BAD_REQUEST", config, null, response);
    };
    const open = (joinMode: JoinMode = authJoin) => {
      const onStopped = vi.fn();
      const hook = renderHook(() => useSocketConnection({ diagramId: "d1", joinMode, onStopped }));
      act(() => triggerSocketEvent(nextSocket, "connect"));
      return { ...hook, onStopped };
    };

    test.each([
      ["scene-from-db", { elements: [], userId: "somebody-else" }],
      ["room-joined", { role: "editor", userId: "somebody-else" }],
    ])("stops when %s is for another person, and asks to reload", (event, payload) => {
      const { result, onStopped } = open();
      act(() => triggerSocketEvent(nextSocket, event, payload));

      expect(result.current.stopped).toBe("other-person");
      expect(result.current.isStopped()).toBe(true);
      expect(result.current.isLive()).toBe(false);
      expect(result.current.userRole).toBeNull();
      expect(result.current.connectionError).toMatch(/Somebody else signed in.*Reload/);
      expect(nextSocket.disconnect).toHaveBeenCalled();
      expect(onStopped).toHaveBeenCalledTimes(1);
      act(() => triggerSocketEvent(nextSocket, "disconnect", "io client disconnect"));
      expect(result.current.connectionState).toBe("error");
    });

    test("goes on when the join is for the person who opened the page", () => {
      const { result } = open();
      act(() => triggerSocketEvent(nextSocket, "scene-from-db", { elements: [], userId: "me" }));
      act(() => triggerSocketEvent(nextSocket, "room-joined", { role: "editor", userId: "me" }));
      expect(result.current.stopped).toBeNull();
      expect(result.current.isLive()).toBe(true);
    });

    test("stops when any request finds the session ended", async () => {
      const { result } = open();
      await act(() => api.get("/api/any", { adapter: unauthorized }).catch(() => {}));
      expect(result.current.stopped).toBe("session-ended");
      expect(result.current.connectionError).toMatch(/session ended/);
    });

    test.each([
      ["me", "other-person"],
      ["who-had-the-page-before", null],
    ])("a refused write of %s leaves the board: %s", async (writer, expected) => {
      const { result } = open();
      const refused: AxiosAdapter = async (config) => {
        const data = { ok: false, reason: "other-person" };
        const response = { status: 409, statusText: "", headers: {}, config, data };
        throw new AxiosError("409", "ERR_BAD_REQUEST", config, null, response);
      };
      const config = { adapter: refused, ...sentBy(writer) };
      await act(() => api.post("/api/any", {}, config).catch(() => {}));
      expect(result.current.stopped).toBe(expected);
    });

    test("tells a sign-out in another tab from a session that ended, whichever comes first", () => {
      const { result } = open();
      act(() => triggerSocketEvent(nextSocket, "access-revoked", { reason: "session-ended" }));
      act(() => triggerSocketEvent(nextSocket, "disconnect", "io server disconnect"));
      expect(result.current.stopped).toBe("session-ended");

      const signOutOf = (id: string) =>
        act(() => {
          const key = `drawhaus_signed_out_${id}`;
          window.dispatchEvent(new StorageEvent("storage", { key, newValue: "1" }));
        });
      signOutOf("somebody-else");
      expect(result.current.stopped).toBe("session-ended");
      signOutOf("me");
      expect(result.current.stopped).toBe("signed-out");
      expect(result.current.connectionError).toMatch(/logged out in another tab/);
    });

    test("a guest has no session that could end", async () => {
      const { result } = open(guestJoin);
      await act(() => api.get("/api/any", { adapter: unauthorized }).catch(() => {}));
      act(() => triggerSocketEvent(nextSocket, "scene-from-db", { elements: [], userId: "x" }));
      expect(result.current.stopped).toBeNull();
    });
  });
});
