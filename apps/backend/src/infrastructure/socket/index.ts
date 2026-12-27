import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import msgpackParser from "socket.io-msgpack-parser";
import type { AuthenticateSocketUseCase } from "../../application/use-cases/realtime/authenticate-socket";
import type { JoinRoomUseCase } from "../../application/use-cases/realtime/join-room";
import type { JoinRoomGuestUseCase } from "../../application/use-cases/realtime/join-room-guest";
import type { SaveSceneUseCase } from "../../application/use-cases/realtime/save-scene";
import type { SyncToDriveUseCase } from "../../application/use-cases/drive/sync-to-drive";
import type { CreateCommentUseCase } from "../../application/use-cases/comments/create-comment";
import type { ReplyCommentUseCase } from "../../application/use-cases/comments/reply-comment";
import type { ResolveCommentUseCase } from "../../application/use-cases/comments/resolve-comment";
import type { DeleteCommentUseCase } from "../../application/use-cases/comments/delete-comment";
import type { CreateSnapshotUseCase } from "../../application/use-cases/snapshots/create-snapshot";
import type { MaintenanceMode } from "../../application/helpers/maintenance-mode";
import { handshakeAuth } from "./handshake-auth";
import { maintenanceGuard } from "./maintenance-guard";
import { registerRoomHandlers } from "./handlers/room.handler";
import { registerSceneHandlers } from "./handlers/scene.handler";
import { registerCursorHandlers } from "./handlers/cursor.handler";
import { registerCommentHandlers } from "./handlers/comment.handler";
import { registerLockHandlers } from "./handlers/lock.handler";
import { config } from "../config";
import { MAX_PAYLOAD_BYTES } from "../payload-limit";
import { attachRedisAdapter } from "./redis-adapter";
import { activeCollaborators } from "../metrics";

export async function setupSocketServer(
  httpServer: HttpServer,
  useCases: {
    authenticateSocket: AuthenticateSocketUseCase;
    joinRoom: JoinRoomUseCase;
    joinRoomGuest: JoinRoomGuestUseCase;
    saveScene: SaveSceneUseCase;
    syncToDrive: SyncToDriveUseCase;
    createComment: CreateCommentUseCase;
    replyComment: ReplyCommentUseCase;
    resolveComment: ResolveCommentUseCase;
    deleteComment: DeleteCommentUseCase;
    createSnapshot: CreateSnapshotUseCase;
    maintenance: MaintenanceMode;
  },
): Promise<Server> {
  const io = new Server(httpServer, {
    parser: msgpackParser,
    maxHttpBufferSize: MAX_PAYLOAD_BYTES,
    cors: {
      origin: config.frontendUrl,
      credentials: true,
    },
    perMessageDeflate: {
      threshold: 1024, // only compress messages larger than 1KB
      zlibDeflateOptions: { level: 6 },
    },
  });

  await attachRedisAdapter(io);

  io.use(handshakeAuth(useCases.authenticateSocket));

  io.on("connection", (socket) => {
    socket.data.roomRoles = {};
    socket.data.isGuest = false;

    activeCollaborators.inc();
    socket.on("disconnect", () => activeCollaborators.dec());

    socket.use(maintenanceGuard(socket, useCases.maintenance));

    registerRoomHandlers(io, socket, {
      joinRoom: useCases.joinRoom,
      joinRoomGuest: useCases.joinRoomGuest,
      createSnapshot: useCases.createSnapshot,
    });
    registerSceneHandlers(io, socket, {
      saveScene: useCases.saveScene,
      syncToDrive: useCases.syncToDrive,
      createSnapshot: useCases.createSnapshot,
    });
    registerLockHandlers(io, socket);
    registerCursorHandlers(socket, io);
    registerCommentHandlers(io, socket, {
      createComment: useCases.createComment,
      replyComment: useCases.replyComment,
      resolveComment: useCases.resolveComment,
      deleteComment: useCases.deleteComment,
    });
  });

  return io;
}
