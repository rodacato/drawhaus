import { useCallback, useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { onOtherPerson, onUnauthorized } from "@/api/client";
import { isSignedOut, isSignOutOf } from "@/lib/unsaved-copy";
import { createSocket } from "@/lib/services/socket";
import type { ConnectionState } from "@/lib/types";
import type { JoinMode } from "./types";

export interface UseSocketConnectionParams {
  diagramId: string;
  joinMode: JoinMode;
  onStopped?: () => void;
}

/** Why the server gets nothing more from this page until it is loaded again. */
export type Stopped = "session-ended" | "signed-out" | "other-person";

export interface UseSocketConnectionReturn {
  socketRef: React.MutableRefObject<Socket | null>;
  socketGeneration: number;
  connectionState: ConnectionState;
  connectionError: string | null;
  userRole: string | null;
  selfUserId: string | null;
  /** Connected and in the room: before that the server drops what is sent. */
  isLive: () => boolean;
  stopped: Stopped | null;
  /** The same, without waiting for a render. */
  isStopped: () => boolean;
  stop: (reason: Stopped) => void;
  /** Leaving the board then waits for `work` before it closes the socket. */
  holdOpen: (work: Promise<unknown>) => void;
}

type ConnectError = Error & { data?: { reason?: string } };

const SESSION_ENDED = "Your session ended. Reload the page to sign in again.";
const STOPPED_MESSAGES: Record<Stopped, string> = {
  "session-ended": SESSION_ENDED,
  "signed-out":
    "You logged out in another tab. What is not saved here is lost when you reload the page.",
  "other-person": "Somebody else signed in on this browser. Reload the page to go on.",
};
const ACCESS_CHANGED = "Your access to this board changed. Reload the page.";
const BOARD_DELETED = "This board was deleted. Its owner can restore it from the trash.";
const LINK_INVALID = "This link is no longer valid. Ask for a new one.";

function refusalMessage(isGuest: boolean, reason: string | undefined): string {
  if (reason === "unauthenticated") {
    return isGuest ? LINK_INVALID : SESSION_ENDED;
  }
  return "Could not verify your access. Reload the page.";
}

function revokedMessage(isGuest: boolean, reason: string | undefined): string {
  if (reason === "access-changed") return ACCESS_CHANGED;
  if (reason === "diagram-deleted") return BOARD_DELETED;
  return reason === "session-ended" ? SESSION_ENDED : refusalMessage(isGuest, "unauthenticated");
}

export function useSocketConnection({
  diagramId,
  joinMode,
  onStopped,
}: UseSocketConnectionParams): UseSocketConnectionReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [selfUserId, setSelfUserId] = useState<string | null>(null);
  const [socketGeneration, setSocketGeneration] = useState(0);
  const socketRef = useRef<Socket | null>(null);
  const joinedRef = useRef(false);
  const heldRef = useRef<Promise<unknown> | null>(null);
  // Callers pass joinMode as a fresh object literal; the connection depends on its values.
  const roomId = joinMode.type === "authenticated" ? joinMode.roomId : null;
  const shareToken = joinMode.type === "guest" ? joinMode.shareToken : null;
  const guestName = joinMode.type === "guest" ? joinMode.guestName : null;
  const ownerId = joinMode.type === "authenticated" ? joinMode.userId : null;

  const [stopped, setStopped] = useState<Stopped | null>(null);
  const stoppedRef = useRef<Stopped | null>(null);
  const onStoppedRef = useRef(onStopped);
  onStoppedRef.current = onStopped;
  const stop = useCallback(
    (found: Stopped) => {
      const signedOut = found === "session-ended" && ownerId !== null && isSignedOut(ownerId);
      const reason = signedOut ? "signed-out" : found;
      // The server ends the session before the other tab can say that it was a sign-out.
      const isNews = stoppedRef.current === "session-ended" && reason === "signed-out";
      if (stoppedRef.current && !isNews) return;
      stoppedRef.current = reason;
      joinedRef.current = false;
      setStopped(reason);
      setConnectionState("error");
      setConnectionError(STOPPED_MESSAGES[reason]);
      socketRef.current?.disconnect();
      onStoppedRef.current?.();
    },
    [ownerId],
  );

  useEffect(() => {
    let cancelled = false;
    const isGuest = shareToken !== null;
    const socket = createSocket(isGuest ? { shareToken } : undefined);
    socketRef.current = socket;
    setSocketGeneration((g) => g + 1);

    function joinRoom() {
      if (cancelled) return;
      if (isGuest) {
        socket.emit("join-room-guest", { shareToken, guestName });
      } else {
        socket.emit("join-room", { roomId });
      }
    }

    // socket.io waits up to 5 s between attempts; when the network or the person is back, do not.
    function connectNow() {
      if (socket.connected || !socket.active) return;
      setConnectionState("connecting");
      // `connect` alone does nothing while an attempt is scheduled.
      socket.disconnect().connect();
    }
    function onVisibilityChange() {
      if (!document.hidden) connectNow();
    }
    window.addEventListener("online", connectNow);
    document.addEventListener("visibilitychange", onVisibilityChange);

    // The cookie is the browser's, and somebody else may have signed in from another tab.
    const isOtherPerson = (userId: string | undefined) =>
      ownerId !== null && userId !== undefined && userId !== ownerId;
    const offUnauthorized = isGuest ? undefined : onUnauthorized(() => stop("session-ended"));
    const offOtherPerson = onOtherPerson((refusedUserId) => {
      if (refusedUserId === ownerId) stop("other-person");
    });
    function onStorage(event: StorageEvent) {
      if (ownerId !== null && isSignOutOf(ownerId, event)) stop("signed-out");
    }
    window.addEventListener("storage", onStorage);

    let connectedBefore = false;
    socket.on("connect", () => {
      if (cancelled) {
        return;
      }
      connectedBefore = true;
      setConnectionState("connected");
      setConnectionError(null);
      joinRoom();
    });
    socket.on("connect_error", (err: ConnectError) => {
      if (cancelled) {
        return;
      }
      console.warn("Socket connect_error:", err.message);
      // It tries again, so there is nothing for the person to do but to know it.
      if (socket.active) {
        setConnectionState(connectedBefore ? "disconnected" : "connecting");
        setConnectionError(null);
        return;
      }
      if (!isGuest && err.data?.reason === "unauthenticated") return stop("session-ended");
      setConnectionState("error");
      setConnectionError(refusalMessage(isGuest, err.data?.reason));
    });
    let revokedReason: string | undefined;
    socket.on("access-revoked", ({ reason }: { reason?: string }) => {
      revokedReason = reason;
    });
    socket.on("disconnect", (reason) => {
      if (cancelled || stoppedRef.current) {
        return;
      }
      joinedRef.current = false;
      console.warn("Socket disconnected:", reason);
      // socket.io-client never retries a server-initiated disconnect, and the handshake would refuse it.
      if (reason === "io server disconnect") {
        if (!isGuest && revokedReason === "session-ended") return stop("session-ended");
        setConnectionState("error");
        setConnectionError(revokedMessage(isGuest, revokedReason));
        return;
      }
      setConnectionState("disconnected");
    });
    socket.on("room-error", ({ message }: { message: string }) => {
      if (cancelled) {
        return;
      }
      console.warn("Room error:", message);
      setConnectionError(message);
      setConnectionState("error");
    });

    // No manager "reconnect" handler: socket.io fires "connect" on every reconnection,
    // and a second join would make the server resend scene-from-db over the canvas.
    socket.io.on("reconnect_attempt", () => {
      if (cancelled) {
        return;
      }
      setConnectionState("connecting");
    });

    // The first answer to a join. `room-joined` comes after it, and the canvas can report edits between.
    socket.on("scene-from-db", ({ userId }: { userId?: string }) => {
      if (cancelled || stoppedRef.current) return;
      if (isOtherPerson(userId)) stop("other-person");
      else joinedRef.current = true;
    });
    socket.on("room-joined", ({ role, userId }: { role?: string; userId?: string }) => {
      if (cancelled || stoppedRef.current) return;
      if (isOtherPerson(userId)) return stop("other-person");
      if (role) setUserRole(role);
      if (userId) setSelfUserId(userId);
      setConnectionError(null);
    });

    return () => {
      cancelled = true;
      offUnauthorized?.();
      offOtherPerson();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("online", connectNow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      const held = heldRef.current;
      heldRef.current = null;
      if (held) held.finally(() => socket.disconnect());
      else socket.disconnect();
      socketRef.current = null;
      joinedRef.current = false;
    };
  }, [diagramId, roomId, ownerId, shareToken, guestName, stop]);

  const isLive = useCallback(() => joinedRef.current && socketRef.current?.connected === true, []);
  const isStopped = useCallback(() => stoppedRef.current !== null, []);
  const holdOpen = useCallback((work: Promise<unknown>) => {
    heldRef.current = work;
  }, []);

  return {
    socketRef,
    socketGeneration,
    connectionState,
    connectionError,
    userRole,
    selfUserId,
    isLive,
    stopped,
    isStopped,
    stop,
    holdOpen,
  };
}
