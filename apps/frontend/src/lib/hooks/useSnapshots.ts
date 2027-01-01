import { useState, useCallback, useEffect } from "react";
import { snapshotsApi, type SnapshotMeta, type SnapshotFull } from "@/api/snapshots";

export function useSnapshots(diagramId: string | null) {
  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const refresh = useCallback(async () => {
    if (!diagramId) return;
    setLoading(true);
    try {
      const res = await snapshotsApi.list(diagramId);
      setSnapshots(res.snapshots);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [diagramId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const createSnapshot = useCallback(
    async (name?: string) => {
      if (!diagramId) return;
      await snapshotsApi.create(diagramId, name);
      await refresh();
    },
    [diagramId, refresh],
  );

  const restoreSnapshot = useCallback(
    async (snapshotId: string): Promise<SnapshotFull | null> => {
      if (!diagramId) return null;
      // Fetch full snapshot data before restoring (so we can apply to canvas)
      const { snapshot } = await snapshotsApi.get(diagramId, snapshotId);
      await snapshotsApi.restore(diagramId, snapshotId);
      await refresh();
      return snapshot;
    },
    [diagramId, refresh],
  );

  const renameSnapshot = useCallback(
    async (snapshotId: string, name: string | null) => {
      if (!diagramId) return;
      await snapshotsApi.rename(diagramId, snapshotId, name);
      await refresh();
    },
    [diagramId, refresh],
  );

  const deleteSnapshot = useCallback(
    async (snapshotId: string) => {
      if (!diagramId) return;
      await snapshotsApi.delete(diagramId, snapshotId);
      await refresh();
    },
    [diagramId, refresh],
  );

  const getSnapshot = useCallback(
    async (snapshotId: string): Promise<SnapshotFull | null> => {
      if (!diagramId) return null;
      const { snapshot } = await snapshotsApi.get(diagramId, snapshotId);
      return snapshot;
    },
    [diagramId],
  );

  // The backups of earlier versions got a name from the app.
  const isSavedByPerson = (s: SnapshotMeta) =>
    s.trigger === "manual" || (s.name !== null && s.trigger !== "restore");
  const saved = snapshots.filter(isSavedByPerson);
  const auto = snapshots.filter((s) => !isSavedByPerson(s));

  return {
    snapshots,
    saved,
    auto,
    loading,
    loadError,
    refresh,
    createSnapshot,
    getSnapshot,
    restoreSnapshot,
    renameSnapshot,
    deleteSnapshot,
  };
}
