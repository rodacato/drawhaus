import { ForbiddenError, NotFoundError } from "../../domain/errors";
import type { FolderRepository } from "../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";
import { requireWorkspaceAccess } from "./require-placement";

/** Who made the folder, while they are still in its workspace. */
export async function requireFolderOwner(
  repos: { folders: FolderRepository; workspaces: WorkspaceRepository },
  folderId: string,
  userId: string,
): Promise<void> {
  const folder = await repos.folders.findById(folderId);
  if (!folder) throw new NotFoundError("Folder");
  if (folder.ownerId !== userId) throw new ForbiddenError();
  await requireWorkspaceAccess(repos.workspaces, { userId, workspaceId: folder.workspaceId });
}
