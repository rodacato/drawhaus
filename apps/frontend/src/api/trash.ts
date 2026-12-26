import { api } from "./client";

export type TrashedDiagram = {
  id: string;
  title: string;
  thumbnail: string | null;
  workspaceId: string | null;
  deletedAt: string;
  purgeAt: string;
};

export const trashApi = {
  list: () => api.get("/api/trash") as Promise<{ diagrams: TrashedDiagram[] }>,
  restore: (id: string) => api.post(`/api/trash/${id}/restore`),
  deleteForever: (id: string) => api.delete(`/api/trash/${id}`),
};
