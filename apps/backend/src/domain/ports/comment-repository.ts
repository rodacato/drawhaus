import type { CommentThread, CommentReply, WaitingComments } from "../entities/comment";

export interface CommentRepository {
  findByDiagram(
    diagramId: string,
    sceneId?: string | null,
    currentUserId?: string,
  ): Promise<CommentThread[]>;
  /** A diagram where nothing waits is not in the answer. */
  countWaiting(diagramIds: string[], userId: string): Promise<Map<string, WaitingComments>>;
  findThreadById(id: string, currentUserId?: string): Promise<CommentThread | null>;
  createThread(data: {
    diagramId: string;
    sceneId?: string | null;
    elementId: string;
    authorId: string;
    body: string;
  }): Promise<CommentThread>;
  addReply(data: {
    threadId: string;
    authorId: string;
    body: string;
    agentName?: string;
  }): Promise<CommentReply>;
  resolveThread(id: string, userId: string): Promise<CommentThread | null>;
  unresolveThread(id: string): Promise<CommentThread | null>;
  deleteThread(id: string): Promise<void>;
  deleteReply(id: string): Promise<void>;
  toggleLike(threadId: string, userId: string): Promise<boolean>;
}
