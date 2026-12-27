import { io, type Socket } from "socket.io-client";
import msgpackParser from "socket.io-msgpack-parser";
import { reportMaintenance } from "@/api/client";

export type HandshakeAuth = { shareToken: string };

export function createSocket(auth?: HandshakeAuth): Socket {
  const socket = io(import.meta.env.VITE_WS_URL || globalThis.location.origin, {
    path: "/socket.io",
    parser: msgpackParser,
    transports: ["websocket", "polling"],
    // Without it only the first one is tried, and some networks block WebSocket.
    tryAllTransports: true,
    withCredentials: true,
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
    ...(auth ? { auth } : {}),
  });
  // The server refused a save or a comment from this board.
  socket.on("maintenance", reportMaintenance);
  return socket;
}
