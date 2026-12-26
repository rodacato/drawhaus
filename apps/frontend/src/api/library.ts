import { api } from "./client";

export const libraryApi = {
  get: () => api.get("/api/library") as Promise<{ items: unknown[] }>,
  save: (items: readonly unknown[]) => api.put("/api/library", { items }),
};
