import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { requireFolderOwner } from "../../helpers/require-folder-owner";

export class DeleteFolderUseCase {
  constructor(
    private readonly folders: FolderRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async execute(folderId: string, userId: string) {
    await requireFolderOwner(
      { folders: this.folders, workspaces: this.workspaces },
      folderId,
      userId,
    );
    await this.folders.delete(folderId);
  }
}
