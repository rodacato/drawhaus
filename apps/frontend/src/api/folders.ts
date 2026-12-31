import { api } from "./client";

export type Folder = {
  id: string;
  ownerId: string;
  workspaceId: string | null;
  name: string;
  /** Null in any of the three means that the app chooses it. */
  color: string | null;
  letters: string | null;
  icon: string | null;
};

export type FolderChanges = Partial<Pick<Folder, "name" | "color" | "letters" | "icon">>;

export const foldersApi = {
  /** Without a workspace, those of all the ones that the person is in. */
  list: (workspaceId?: string) =>
    api.get("/api/folders", { params: workspaceId ? { workspaceId } : undefined }),

  create: (name: string, workspaceId?: string) => api.post("/api/folders", { name, workspaceId }),

  update: (id: string, changes: FolderChanges) =>
    api.patch(`/api/folders/${id}`, changes) as Promise<{ folder: Folder }>,

  delete: (id: string) => api.delete(`/api/folders/${id}`),
};
