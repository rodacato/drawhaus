import type { Server, Socket } from "socket.io";
import { parseCookie } from "cookie";
import { z } from "zod";
import { roomId } from "../../uuid";
import type { JoinRoomUseCase } from "../../../application/use-cases/realtime/join-room";
import type { JoinRoomGuestUseCase } from "../../../application/use-cases/realtime/join-room-guest";
import type { CreateSnapshotUseCase } from "../../../application/use-cases/snapshots/create-snapshot";
import {
  type SocketData,
  type PresenceUser,
  accountUserId,
  canEdit,
  getRoomPresenceUsers,
  onEvent,
  runSafely,
} from "../helpers";
import { accessRoom, diagramAccessRoom } from "../access-rooms";
import { config } from "../../config";
import { logger } from "../../logger";

type RoomUseCases = {
  joinRoom: JoinRoomUseCase;
  joinRoomGuest: JoinRoomGuestUseCase;
  createSnapshot: CreateSnapshotUseCase;
};

const joinRoomSchema = z.object({ roomId: roomId() });

const joinRoomGuestSchema = z.object({
  shareToken: z.string(),
  guestName: z.string().nullish(),
});

function formatScene(s: { id: string; name: string; sortOrder: number }) {
  return { id: s.id, name: s.name, sortOrder: s.sortOrder };
}

export function registerRoomHandlers(io: Server, socket: Socket, useCases: RoomUseCases) {
  // A join that fails must not take the access rooms from another one that is still running.
  const joining = new Map<string, number>();
  const startJoin = (roomId: string) => joining.set(roomId, (joining.get(roomId) ?? 0) + 1);
  const endJoin = (roomId: string) => {
    const others = (joining.get(roomId) ?? 1) - 1;
    if (others > 0) joining.set(roomId, others);
    else joining.delete(roomId);
  };

  onEvent(socket, "join-room", joinRoomSchema, async ({ roomId }) => {
    const { accountId } = socket.data as SocketData;
    const accessRooms = [accessRoom({ kind: "diagram", diagramId: roomId })];
    if (accountId) accessRooms.push(diagramAccessRoom(accountId, roomId));
    startJoin(roomId);
    try {
      const cookieHeader = socket.handshake.headers.cookie;
      const token = cookieHeader ? (parseCookie(cookieHeader)[config.cookieName] ?? null) : null;

      // Joined before the lookup, so a revoke that commits after it still finds this socket.
      await socket.join(accessRooms);
      const result = await useCases.joinRoom.execute(token, roomId);

      socket.data.userId = result.user.id;
      socket.data.userName = result.user.name;
      socket.data.userEmail = result.user.email;
      socket.data.isGuest = false;
      (socket.data.roomRoles as Record<string, string>)[roomId] = result.role;

      socket.join(roomId);

      // Join the first scene's sub-room
      const firstScene = result.scenes[0];
      if (firstScene) {
        socket.join(`${roomId}:${firstScene.id}`);
        socket.data.activeSceneId = firstScene.id;
      }

      socket.emit("scene-from-db", {
        elements: result.elements,
        appState: result.appState,
        scenes: result.scenes.map(formatScene),
        activeSceneId: firstScene?.id ?? null,
        revision: firstScene?.revision ?? 0,
        userId: result.user.id,
      });

      socket.emit("diagram-renamed", { diagramId: roomId, title: result.title });
      socket.emit("room-joined", { roomId, role: result.role, userId: result.user.id });

      // With concurrent editing, everyone who can edit is always "unlocked"
      if (canEdit(socket, roomId)) {
        socket.emit("edit-lock-acquired", {
          roomId,
          holder: { userId: result.user.id, userName: result.user.name },
        });
      }

      io.to(roomId).emit("room-presence", {
        roomId,
        users: await getRoomPresenceUsers(io, roomId),
      });
    } catch (error: unknown) {
      if (!socket.rooms.has(roomId) && joining.get(roomId) === 1) {
        await Promise.all(accessRooms.map((room) => socket.leave(room)));
      }
      logger.error({ err: error }, "join-room failed");
      socket.emit("room-error", { message: "Join failed" });
    } finally {
      endJoin(roomId);
    }
  });

  onEvent(socket, "join-room-guest", joinRoomGuestSchema, async ({ shareToken, guestName }) => {
    let diagramId: string | null = null;
    try {
      const name = (guestName ?? "").trim().slice(0, 50) || "Guest";
      // Joined before the lookup, so a revoke that commits after it still finds this socket.
      await socket.join(accessRoom({ kind: "share-link", shareToken }));
      diagramId = await useCases.joinRoomGuest.diagramOf(shareToken);
      if (diagramId) {
        startJoin(diagramId);
        await socket.join(accessRoom({ kind: "diagram", diagramId }));
      }
      const result = await useCases.joinRoomGuest.execute(shareToken);

      const roomId = result.diagramId;
      const guestId = `guest_${socket.id}`;

      socket.data.userId = guestId;
      socket.data.userName = name;
      socket.data.userEmail = "";
      socket.data.isGuest = true;
      socket.data.shareToken = shareToken;
      (socket.data.roomRoles as Record<string, string>)[roomId] = result.role;

      socket.join(roomId);

      const firstScene = result.scenes[0];
      if (firstScene) {
        socket.join(`${roomId}:${firstScene.id}`);
        socket.data.activeSceneId = firstScene.id;
      }

      socket.emit("scene-from-db", {
        elements: result.elements,
        appState: result.appState,
        scenes: result.scenes.map(formatScene),
        activeSceneId: firstScene?.id ?? null,
        revision: firstScene?.revision ?? 0,
      });

      socket.emit("diagram-renamed", { diagramId: roomId, title: result.title });
      socket.emit("room-joined", { roomId, role: result.role, userId: guestId });

      // With concurrent editing, everyone who can edit is always "unlocked"
      if (canEdit(socket, roomId)) {
        socket.emit("edit-lock-acquired", {
          roomId,
          holder: { userId: guestId, userName: name },
        });
      }

      io.to(roomId).emit("room-presence", {
        roomId,
        users: await getRoomPresenceUsers(io, roomId),
      });
    } catch (error: unknown) {
      logger.error({ err: error }, "join-room-guest failed");
      socket.emit("room-error", { message: "Invalid or expired share link" });
    } finally {
      if (diagramId) endJoin(diagramId);
    }
  });

  socket.on("disconnecting", () =>
    runSafely(socket, "disconnecting", async () => {
      const myData = socket.data as SocketData;

      for (const roomId of socket.rooms) {
        if (roomId === socket.id || roomId.includes(":")) continue;

        const futureUsers = await collectFutureUsers(io, roomId, socket.id);
        await maybeSnapshotOnLastEditorLeaving(useCases, socket, roomId, myData, futureUsers);

        socket.to(roomId).emit("room-presence", { roomId, users: futureUsers });
        socket.to(roomId).emit("cursor-left", { userId: myData.userId });
      }
    }),
  );
}

async function collectFutureUsers(
  io: Server,
  roomId: string,
  leavingSocketId: string,
): Promise<PresenceUser[]> {
  const allSockets = await io.in(roomId).fetchSockets();
  const seen = new Set<string>();
  const futureUsers: PresenceUser[] = [];

  for (const s of allSockets) {
    if (s.id === leavingSocketId) continue;
    const data = s.data as SocketData;
    if (data.userId && !seen.has(data.userId)) {
      seen.add(data.userId);
      futureUsers.push({
        userId: data.userId,
        name: data.userName,
        isGuest: data.isGuest ?? false,
      });
    }
  }

  return futureUsers;
}

async function maybeSnapshotOnLastEditorLeaving(
  useCases: RoomUseCases,
  socket: Socket,
  roomId: string,
  myData: SocketData,
  futureUsers: PresenceUser[],
): Promise<void> {
  const hasRemainingEditors = futureUsers.some((u) => !u.isGuest);
  if (hasRemainingEditors || !myData.userId) return;

  const activeCount = futureUsers.length + 1;
  const actorId = accountUserId(myData);

  try {
    const snap = await useCases.createSnapshot.createAutomatic(
      roomId,
      "close",
      actorId,
      activeCount,
    );
    if (snap) {
      socket.to(roomId).emit("snapshot-created", {
        diagramId: roomId,
        snapshot: {
          id: snap.id,
          trigger: snap.trigger,
          name: snap.name,
          createdBy: snap.createdBy,
          createdByName: snap.createdByName,
          activeUsers: snap.activeUsers,
          createdAt: snap.createdAt.toISOString(),
        },
      });
    }
  } catch {
    // snapshot is best-effort on disconnect
  }
}
