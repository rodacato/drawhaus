import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { ForbiddenError } from "../../../domain/errors";

export class ListFoldersUseCase {
  constructor(
    private readonly folders: FolderRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  /** Those of one workspace, or of all the ones that the person is in. */
  async execute(userId: string, workspaceId?: string) {
    if (workspaceId) {
      const role = await this.workspaces.findMemberRole(workspaceId, userId);
      if (!role) throw new ForbiddenError();
      return this.folders.findByWorkspaces([workspaceId]);
    }
    const mine = await this.workspaces.findByUser(userId);
    return this.folders.findByWorkspaces(mine.map((workspace) => workspace.id));
  }
}
