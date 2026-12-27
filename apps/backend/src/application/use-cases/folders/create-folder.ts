import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { ensurePersonalWorkspace } from "../../helpers/personal-workspace";
import { requireWorkspaceAccess } from "../../helpers/require-placement";

export class CreateFolderUseCase {
  constructor(
    private readonly folders: FolderRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async execute(userId: string, name: string, workspaceId?: string | null) {
    const target = workspaceId ?? (await ensurePersonalWorkspace(this.workspaces, userId)).id;
    await requireWorkspaceAccess(this.workspaces, { userId, workspaceId: target });
    return this.folders.create({ ownerId: userId, workspaceId: target, name });
  }
}
