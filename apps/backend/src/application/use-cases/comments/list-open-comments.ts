import type { CommentThread } from "../../../domain/entities/comment";
import { NotFoundError } from "../../../domain/errors";
import type { CommentRepository } from "../../../domain/ports/comment-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import { requireAccess } from "../../helpers/require-access";

const MAX_THREADS = 50;

export type OpenComments = {
  /** The newest first. */
  threads: CommentThread[];
  /** How many more there are. */
  older: number;
  /** The authors who may change the diagram. The others can only comment on it. */
  editors: Set<string>;
};

/** What an agent needs to answer: the open threads, and whose requests may change the diagram. */
export class ListOpenCommentsUseCase {
  constructor(
    private readonly comments: CommentRepository,
    private readonly diagrams: DiagramRepository,
  ) {}

  async execute(diagramId: string, userId: string, threadId?: string): Promise<OpenComments> {
    requireAccess(await this.diagrams.findAccessRole(diagramId, userId));

    const all = await this.comments.findByDiagram(diagramId, null, userId);
    const open = all.filter((thread) => !thread.resolved).reverse();
    const wanted = threadId ? open.filter((thread) => thread.id === threadId) : open;
    if (threadId && wanted.length === 0) throw new NotFoundError("Open comment thread");
    const threads = wanted.slice(0, MAX_THREADS);

    const authors = new Set(
      threads.flatMap((thread) => [thread.authorId, ...thread.replies.map((r) => r.authorId)]),
    );
    const editors = new Set<string>();
    for (const author of authors) {
      const role = await this.diagrams.findAccessRole(diagramId, author);
      if (role && role !== "viewer") editors.add(author);
    }
    return { threads, older: wanted.length - threads.length, editors };
  }
}
