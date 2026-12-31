import type { Folder, FolderChanges } from "../entities/folder";

export interface FolderRepository {
  findById(id: string): Promise<Folder | null>;
  findByWorkspaces(workspaceIds: string[]): Promise<Folder[]>;
  /** Throws ForbiddenError when the owner is not in the workspace any more. */
  create(data: { ownerId: string; workspaceId?: string | null; name: string }): Promise<Folder>;
  update(id: string, changes: FolderChanges): Promise<Folder | null>;
  delete(id: string): Promise<void>;
}
