import type { FolderChanges } from "../../../domain/entities/folder";
import { NotFoundError } from "../../../domain/errors";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { requireFolderOwner } from "../../helpers/require-folder-owner";

export class UpdateFolderUseCase {
  constructor(
    private readonly folders: FolderRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async execute(folderId: string, userId: string, changes: FolderChanges) {
    await requireFolderOwner(
      { folders: this.folders, workspaces: this.workspaces },
      folderId,
      userId,
    );
    const folder = await this.folders.update(folderId, changes);
    // Somebody deleted it after the check.
    if (!folder) throw new NotFoundError("Folder");
    return folder;
  }
}
