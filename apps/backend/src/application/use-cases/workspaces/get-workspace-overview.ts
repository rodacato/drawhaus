import type { WaitingComments } from "../../../domain/entities/comment";
import type { DiagramOutline } from "../../../domain/entities/diagram";
import type { Folder } from "../../../domain/entities/folder";
import type { Workspace } from "../../../domain/entities/workspace";
import { NotFoundError } from "../../../domain/errors";
import type { CommentRepository } from "../../../domain/ports/comment-repository";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { requireMembership } from "../../helpers/require-access";

const RECENT_MS = 7 * 86_400_000;

export type BoardStats = {
  diagrams: number;
  changedLast7Days: number;
  waiting: WaitingComments;
  /** The last one that changed. */
  latest: DiagramOutline | null;
};

export type WorkspaceOverview = {
  workspace: Workspace;
  total: BoardStats;
  folders: { folder: Folder; stats: BoardStats }[];
  /** The diagrams that are in no folder. */
  unfiled: BoardStats;
};

/** What there is in a workspace, folder by folder, without the content of any diagram. */
export class GetWorkspaceOverviewUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly folders: FolderRepository,
    private readonly diagrams: DiagramRepository,
    private readonly comments: CommentRepository,
  ) {}

  async execute(userId: string, workspaceId: string): Promise<WorkspaceOverview> {
    requireMembership(await this.workspaces.findMemberRole(workspaceId, userId));
    const [workspace, folders, diagrams] = await Promise.all([
      this.workspaces.findById(workspaceId),
      this.folders.findByWorkspaces([workspaceId]),
      this.diagrams.listOutlines(workspaceId),
    ]);
    if (!workspace) throw new NotFoundError("Workspace");
    const waiting = await this.comments.countWaiting(
      diagrams.map((diagram) => diagram.id),
      userId,
    );

    const since = Date.now() - RECENT_MS;
    const statsOf = (some: DiagramOutline[]): BoardStats => {
      const counts = some.flatMap((diagram) => waiting.get(diagram.id) ?? []);
      return {
        diagrams: some.length,
        changedLast7Days: some.filter((diagram) => diagram.updatedAt.getTime() >= since).length,
        waiting: {
          person: counts.reduce((sum, count) => sum + count.person, 0),
          agent: counts.reduce((sum, count) => sum + count.agent, 0),
        },
        latest: some[0] ?? null,
      };
    };
    const statsIn = (folderId: string | null) =>
      statsOf(diagrams.filter((diagram) => diagram.folderId === folderId));

    return {
      workspace,
      total: statsOf(diagrams),
      folders: folders.map((folder) => ({ folder, stats: statsIn(folder.id) })),
      unfiled: statsIn(null),
    };
  }
}
