import { api, sentBy } from "./client";

/** Enough for 5 MB at 1.5 Mbit/s. Without it, a save on a network that stalls never ends. */
const SAVE_TIMEOUT_MS = 30_000;

export const diagramsApi = {
  list: (params?: { folderId?: string; workspaceId?: string }) =>
    api.get("/api/diagrams", { params }),

  search: (q: string) => api.get("/api/diagrams/search", { params: { q } }),

  get: (id: string) => api.get(`/api/diagrams/${id}`),

  create: (data: {
    title?: string;
    elements?: unknown;
    appState?: unknown;
    folderId?: string;
    workspaceId?: string;
  }) => api.post("/api/diagrams", data),

  update: (id: string, data: { title?: string; elements?: unknown; appState?: unknown }) =>
    api.patch(`/api/diagrams/${id}`, data),

  /** Merged into the stored scene, unlike `update`, which replaces it. */
  saveScene: (
    id: string,
    data: {
      sceneId: string | null;
      elements: unknown[];
      appState: Record<string, unknown>;
      revision: number | null;
    },
    userId: string | null,
  ) => api.post(`/api/diagrams/${id}/scene`, data, { ...sentBy(userId), timeout: SAVE_TIMEOUT_MS }),

  updateThumbnail: (id: string, thumbnail: string, userId: string | null) =>
    api.put(`/api/diagrams/${id}/thumbnail`, { thumbnail }, sentBy(userId)),

  move: (id: string, folderId: string | null, workspaceId?: string) =>
    api.post(`/api/diagrams/${id}/move`, { folderId, ...(workspaceId && { workspaceId }) }),

  delete: (id: string) => api.delete(`/api/diagrams/${id}`),

  duplicate: (id: string) => api.post(`/api/diagrams/${id}/duplicate`),

  toggleStar: (id: string, starred: boolean) => api.patch(`/api/diagrams/${id}/star`, { starred }),
};
