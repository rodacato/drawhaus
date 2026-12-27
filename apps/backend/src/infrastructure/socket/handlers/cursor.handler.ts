import type { Socket, Server } from "socket.io";
import { z } from "zod";
import { roomId } from "../../uuid";
import {
  type SocketData,
  checkRateLimit,
  onEvent,
  RATE_LIMIT_MAX_CURSOR,
  RATE_LIMIT_MAX_RELIABLE_CURSOR,
  RATE_LIMIT_MAX_SELECTION,
} from "../helpers";

const pointSchema = z.object({ x: z.number(), y: z.number() });

// All positions are in the coordinates of the drawing, never of a screen.
const pointerMoveSchema = z.object({
  roomId: roomId(),
  pointer: pointSchema.extend({
    tool: z.enum(["pointer", "laser"]),
    renderCursor: z.boolean().optional(),
    selectionBoxOrigin: pointSchema.optional(),
    lassoOrigin: pointSchema.optional(),
  }),
  button: z.enum(["up", "down"]),
  // A second of movement: a hidden tab sends that much at once.
  samples: z.array(pointSchema.extend({ t: z.number() })).max(128),
  volatile: z.boolean(),
});

const selectionChangeSchema = z.object({
  roomId: roomId(),
  elementIds: z.array(z.string().max(100)).max(500),
});

const viewportUpdateSchema = z.object({
  roomId: roomId(),
  scrollX: z.number(),
  scrollY: z.number(),
  zoom: z.number(),
});

const requestViewportSchema = z.object({ roomId: roomId(), targetUserId: z.string() });

export function registerCursorHandlers(socket: Socket, io: Server) {
  onEvent(
    socket,
    "pointer-move",
    pointerMoveSchema,
    ({ roomId, pointer, button, samples, volatile }) => {
      if (!socket.rooms.has(roomId)) return;
      if (!checkRateLimit(socket, "cursor", RATE_LIMIT_MAX_CURSOR)) return;

      const { userId } = socket.data as SocketData;
      // Plain movement may be lost, the next one makes up for it. A click or the end of it may not.
      // Those wait in memory for a slow receiver, so nobody can ask for many of them.
      const reliable =
        !volatile && checkRateLimit(socket, "reliable-cursor", RATE_LIMIT_MAX_RELIABLE_CURSOR);
      const sender = reliable ? socket : socket.volatile;
      sender.to(roomId).emit("pointer-moved", { userId, pointer, button, samples });
    },
  );

  onEvent(socket, "selection-change", selectionChangeSchema, ({ roomId, elementIds }) => {
    if (!socket.rooms.has(roomId)) return;
    if (!checkRateLimit(socket, "selection", RATE_LIMIT_MAX_SELECTION)) return;

    const { userId } = socket.data as SocketData;
    socket.to(roomId).emit("selection-changed", { userId, elementIds });
  });

  onEvent(socket, "viewport-update", viewportUpdateSchema, ({ roomId, scrollX, scrollY, zoom }) => {
    if (!socket.rooms.has(roomId)) return;
    if (!checkRateLimit(socket, "viewport", RATE_LIMIT_MAX_CURSOR)) return;

    const data = socket.data as SocketData;
    socket.volatile.to(roomId).emit("viewport-updated", {
      userId: data.userId,
      scrollX,
      scrollY,
      zoom,
    });
  });

  /* ─── request-viewport: ask a specific user to send their viewport ─── */
  onEvent(socket, "request-viewport", requestViewportSchema, async ({ roomId, targetUserId }) => {
    if (!socket.rooms.has(roomId)) return;

    const remoteSockets = await io.in(roomId).fetchSockets();
    for (const s of remoteSockets) {
      const d = s.data as SocketData;
      if (d.userId === targetUserId) {
        s.emit("provide-viewport", { requesterId: (socket.data as SocketData).userId });
        break;
      }
    }
  });
}
