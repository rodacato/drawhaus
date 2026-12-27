import type { Server, Socket } from "socket.io";
import { z } from "zod";
import { roomId, uuid } from "../../uuid";
import type { CreateCommentUseCase } from "../../../application/use-cases/comments/create-comment";
import type { ReplyCommentUseCase } from "../../../application/use-cases/comments/reply-comment";
import type { ResolveCommentUseCase } from "../../../application/use-cases/comments/resolve-comment";
import type { DeleteCommentUseCase } from "../../../application/use-cases/comments/delete-comment";
import type { SocketData } from "../helpers";
import { accountUserId, checkRateLimit, onEvent } from "../helpers";
import { logger } from "../../logger";

const RATE_LIMIT_MAX_COMMENT = 10;

const reject = (
  socket: Socket,
  action: string,
  reason: "rate-limited" | "failed" | "sign-in-required",
) => socket.emit("comment-rejected", { action, reason });

/** Guest ids are not user rows; commenting needs an account. */
function commenterId(socket: Socket, action: string): string | null {
  const userId = accountUserId(socket.data as SocketData);
  if (!userId) reject(socket, action, "sign-in-required");
  return userId;
}

const commentBody = z.string().trim().min(1).max(5000);

const commentCreateSchema = z.object({
  roomId: roomId(),
  elementId: z.string().min(1).max(200),
  body: commentBody,
  sceneId: uuid().nullish(),
});

const commentReplySchema = z.object({ roomId: roomId(), threadId: uuid(), body: commentBody });

const commentResolveSchema = z.object({
  roomId: roomId(),
  threadId: uuid(),
  resolved: z.boolean(),
});

const commentDeleteSchema = z.object({ roomId: roomId(), threadId: uuid() });

export function registerCommentHandlers(
  _io: Server,
  socket: Socket,
  useCases: {
    createComment: CreateCommentUseCase;
    replyComment: ReplyCommentUseCase;
    resolveComment: ResolveCommentUseCase;
    deleteComment: DeleteCommentUseCase;
  },
) {
  // Comment events gate on room membership only, not canEdit: viewers may comment by design (use cases call requireAccess, not requireEditAccess).
  onEvent(
    socket,
    "comment-create",
    commentCreateSchema,
    async ({ roomId, elementId, body, sceneId }) => {
      try {
        if (!socket.rooms.has(roomId)) return;
        if (!checkRateLimit(socket, "comment", RATE_LIMIT_MAX_COMMENT)) {
          reject(socket, "create", "rate-limited");
          return;
        }
        const userId = commenterId(socket, "create");
        if (!userId) return;
        const thread = await useCases.createComment.execute(
          roomId,
          userId,
          elementId,
          body,
          sceneId,
        );
        socket.to(roomId).emit("comment-created", { roomId, thread });
        socket.emit("comment-created", { roomId, thread });
      } catch (error: unknown) {
        logger.error({ err: error }, "comment-create failed");
        reject(socket, "create", "failed");
      }
    },
  );

  onEvent(socket, "comment-reply", commentReplySchema, async ({ roomId, threadId, body }) => {
    try {
      if (!socket.rooms.has(roomId)) return;
      if (!checkRateLimit(socket, "comment", RATE_LIMIT_MAX_COMMENT)) {
        reject(socket, "reply", "rate-limited");
        return;
      }
      const userId = commenterId(socket, "reply");
      if (!userId) return;
      const reply = await useCases.replyComment.execute(threadId, userId, body, roomId);
      socket.to(roomId).emit("comment-replied", { roomId, threadId, reply });
      socket.emit("comment-replied", { roomId, threadId, reply });
    } catch (error: unknown) {
      logger.error({ err: error }, "comment-reply failed");
      reject(socket, "reply", "failed");
    }
  });

  onEvent(
    socket,
    "comment-resolve",
    commentResolveSchema,
    async ({ roomId, threadId, resolved }) => {
      try {
        if (!socket.rooms.has(roomId)) return;
        if (!checkRateLimit(socket, "comment", RATE_LIMIT_MAX_COMMENT)) {
          reject(socket, "resolve", "rate-limited");
          return;
        }
        const userId = commenterId(socket, "resolve");
        if (!userId) return;
        const thread = await useCases.resolveComment.execute(threadId, userId, resolved, roomId);
        socket.to(roomId).emit("comment-resolved", { roomId, thread });
        socket.emit("comment-resolved", { roomId, thread });
      } catch (error: unknown) {
        logger.error({ err: error }, "comment-resolve failed");
        reject(socket, "resolve", "failed");
      }
    },
  );

  onEvent(socket, "comment-delete", commentDeleteSchema, async ({ roomId, threadId }) => {
    try {
      if (!socket.rooms.has(roomId)) return;
      if (!checkRateLimit(socket, "comment", RATE_LIMIT_MAX_COMMENT)) {
        reject(socket, "delete", "rate-limited");
        return;
      }
      const userId = commenterId(socket, "delete");
      if (!userId) return;
      await useCases.deleteComment.execute(threadId, userId, roomId);
      socket.to(roomId).emit("comment-deleted", { roomId, threadId });
      socket.emit("comment-deleted", { roomId, threadId });
    } catch (error: unknown) {
      logger.error({ err: error }, "comment-delete failed");
      reject(socket, "delete", "failed");
    }
  });
}
