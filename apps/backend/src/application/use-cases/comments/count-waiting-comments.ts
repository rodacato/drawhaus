import type { WaitingComments } from "../../../domain/entities/comment";
import type { CommentRepository } from "../../../domain/ports/comment-repository";

/** Only for diagrams that the person can already see: it does not check it. */
export class CountWaitingCommentsUseCase {
  constructor(private readonly comments: CommentRepository) {}

  execute(diagramIds: string[], userId: string): Promise<Map<string, WaitingComments>> {
    return this.comments.countWaiting(diagramIds, userId);
  }
}
