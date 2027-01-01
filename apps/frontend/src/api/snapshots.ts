import { api } from "./client";

export type SnapshotMeta = {
  id: string;
  diagramId: string;
  createdBy: string | null;
  createdByName: string | null;
  activeUsers: number;
  trigger: "open" | "close" | "interval" | "manual" | "restore" | "agent";
  name: string | null;
  createdAt: string;
};

export type SnapshotFull = SnapshotMeta & {
  elements: unknown[];
  appState: Record<string, unknown>;
};

// Note: api interceptor unwraps response.data, so these return the data directly
export const snapshotsApi = {
  list: (diagramId: string) =>
    api.get(`/api/diagrams/${diagramId}/snapshots`) as Promise<{ snapshots: SnapshotMeta[] }>,

  get: (diagramId: string, snapshotId: string) =>
    api.get(`/api/diagrams/${diagramId}/snapshots/${snapshotId}`) as Promise<{
      snapshot: SnapshotFull;
    }>,

  /** Of the scene on the server, or of `content` when this browser has something else. */
  create: (
    diagramId: string,
    name?: string,
    content?: { elements: unknown[]; appState: Record<string, unknown> },
  ) =>
    api.post(`/api/diagrams/${diagramId}/snapshots`, { name, ...content }) as Promise<{
      snapshot: SnapshotMeta;
    }>,

  restore: (diagramId: string, snapshotId: string) =>
    api.post(`/api/diagrams/${diagramId}/snapshots/${snapshotId}/restore`) as Promise<{
      success: boolean;
      diagramId: string;
    }>,

  rename: (diagramId: string, snapshotId: string, name: string | null) =>
    api.patch(`/api/diagrams/${diagramId}/snapshots/${snapshotId}`, { name }) as Promise<{
      snapshot: SnapshotMeta;
    }>,

  delete: (diagramId: string, snapshotId: string) =>
    api.delete(`/api/diagrams/${diagramId}/snapshots/${snapshotId}`),
};
