import crypto from "crypto";
import type { FolderRepository } from "../../domain/ports/folder-repository";
import type { Folder, FolderChanges } from "../../domain/entities/folder";

export class InMemoryFolderRepository implements FolderRepository {
  store: Folder[] = [];

  async findById(id: string): Promise<Folder | null> {
    return this.store.find((f) => f.id === id) ?? null;
  }

  async findByWorkspaces(workspaceIds: string[]): Promise<Folder[]> {
    return this.store.filter((f) => f.workspaceId !== null && workspaceIds.includes(f.workspaceId));
  }

  async create(data: {
    ownerId: string;
    workspaceId?: string | null;
    name: string;
  }): Promise<Folder> {
    const folder: Folder = {
      id: crypto.randomUUID(),
      ownerId: data.ownerId,
      workspaceId: data.workspaceId ?? null,
      name: data.name,
      color: null,
      letters: null,
      icon: null,
      createdAt: new Date(),
    };
    this.store.push(folder);
    return folder;
  }

  async update(id: string, changes: FolderChanges): Promise<Folder | null> {
    const folder = this.store.find((f) => f.id === id);
    if (!folder) return null;
    return Object.assign(folder, changes);
  }

  async delete(id: string): Promise<void> {
    this.store = this.store.filter((f) => f.id !== id);
  }
}
