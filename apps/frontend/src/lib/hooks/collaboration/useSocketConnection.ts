import { useEffect, useRef, useState } from "react";
import type { Socket } from "socket.io-client";
import { createSocket } from "@/lib/services/socket";
import type { ConnectionState } from "@/lib/types";
import type { JoinMode } from "./types";

export interface UseSocketConnectionParams {
  diagramId: string;
  joinMode: JoinMode;
}

export interface UseSocketConnectionReturn {
  socketRef: React.MutableRefObject<Socket | null>;
  socketGeneration: number;
  connectionState: ConnectionState;
  connectionError: string | null;
  userRole: string | null;
  selfUserId: string | null;
}

type ConnectError = Error & { data?: { reason?: string } };

const SESSION_ENDED = "Your session ended. Reload the page to sign in again.";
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
}: UseSocketConnectionParams): UseSocketConnectionReturn {
  const [connectionState, setConnectionState] = useState<ConnectionState>("connecting");
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string | null>(null);
  const [selfUserId, setSelfUserId] = useState<string | null>(null);
  const [socketGeneration, setSocketGeneration] = useState(0);
  const socketRef = useRef<Socket | null>(null);
  // Callers pass joinMode as a fresh object literal; the connection depends on its values.
  const roomId = joinMode.type === "authenticated" ? joinMode.roomId : null;
  const shareToken = joinMode.type === "guest" ? joinMode.shareToken : null;
  const guestName = joinMode.type === "guest" ? joinMode.guestName : null;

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

    socket.on("connect", () => {
      if (cancelled) {
        return;
      }
      setConnectionState("connected");
      setConnectionError(null);
      joinRoom();
    });
    socket.on("connect_error", (err: ConnectError) => {
      if (cancelled) {
        return;
      }
      console.warn("Socket connect_error:", err.message);
      setConnectionState("error");
      // An inactive socket was refused by the server and socket.io will not retry it.
      setConnectionError(socket.active ? err.message : refusalMessage(isGuest, err.data?.reason));
    });
    let revokedReason: string | undefined;
    socket.on("access-revoked", ({ reason }: { reason?: string }) => {
      revokedReason = reason;
    });
    socket.on("disconnect", (reason) => {
      if (cancelled) {
        return;
      }
      console.warn("Socket disconnected:", reason);
      // socket.io-client never retries a server-initiated disconnect, and the handshake would refuse it.
      if (reason === "io server disconnect") {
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
    socket.io.on("reconnect_failed", () => {
      if (cancelled) {
        return;
      }
      setConnectionState("error");
      setConnectionError("No se pudo reconectar al servidor");
    });

    socket.on("room-joined", ({ role, userId }: { role?: string; userId?: string }) => {
      if (cancelled) return;
      if (role) setUserRole(role);
      if (userId) setSelfUserId(userId);
      setConnectionError(null);
    });

    return () => {
      cancelled = true;
      socket.disconnect();
      socketRef.current = null;
    };
  }, [diagramId, roomId, shareToken, guestName]);

  return { socketRef, socketGeneration, connectionState, connectionError, userRole, selfUserId };
}
