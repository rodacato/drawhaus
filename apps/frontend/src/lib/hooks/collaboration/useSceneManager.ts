import { useEffect, useEffectEvent, useState } from "react";
import type { Socket } from "socket.io-client";
import type { SceneEdit } from "@drawhaus/helpers";
import { mergeElements, mergeDelta, mergeSceneEdits } from "@/lib/collaboration";
import {
  applyLiveChange,
  applyRemoteScene,
  restoreElements,
  type ExcalidrawApi,
} from "@/lib/excalidraw";
import type { SceneSync } from "@/lib/scene-sync";

type Revision = number | null | undefined;

export interface UseSceneManagerParams {
  socketRef: React.MutableRefObject<Socket | null>;
  socketGeneration: number;
  excalidrawApiRef: React.MutableRefObject<ExcalidrawApi | null>;
  sync: SceneSync;
  activeSceneIdRef: React.MutableRefObject<string | null>;
  pendingSceneRef: React.MutableRefObject<{ elements: unknown[] } | null>;
  onConflict?: (conflictIds: string[], fromUserId: string) => void;
  onRemoteDelete?: (deletedIds: string[], fromUserId: string) => void;
  /** `elements` are the discarded edits themselves, except for what was removed for good. */
  onEditsReplaced?: (discardedIds: string[], elements: unknown[], server: unknown[]) => void;
  /** After the canvas shows a scene of the server. */
  onServerScene?: (server: unknown[]) => void;
}

export interface UseSceneManagerReturn {
  activeSceneId: string | null;
  /** What the server sent when the board opened, once the canvas shows it. */
  firstScene: unknown[] | null;
}

/** The copies a merge took from the room rather than kept from the local scene. */
function takenFrom(merged: unknown[], incoming: readonly unknown[]): unknown[] {
  const remote = new Set(incoming);
  return merged.filter((el) => remote.has(el));
}

export function useSceneManager({
  socketRef,
  socketGeneration,
  excalidrawApiRef,
  sync,
  activeSceneIdRef,
  pendingSceneRef,
  onConflict,
  onRemoteDelete,
  onEditsReplaced,
  onServerScene,
}: UseSceneManagerParams): UseSceneManagerReturn {
  const [activeSceneId, setActiveSceneId] = useState<string | null>(null);
  const [firstScene, setFirstScene] = useState<unknown[] | null>(null);
  const editsReplaced = useEffectEvent(
    (ids: Set<string>, canvas: readonly unknown[], server: unknown[]) => {
      if (ids.size === 0) return;
      const edits = (canvas as readonly { id: string }[]).filter(({ id }) => ids.has(id));
      onEditsReplaced?.([...ids], edits, server);
    },
  );
  const serverScene = useEffectEvent((server: unknown[]) => onServerScene?.(server));
  const conflict = useEffectEvent((ids: string[], fromUserId: string) =>
    onConflict?.(ids, fromUserId),
  );
  const remoteDelete = useEffectEvent((ids: string[], fromUserId: string) =>
    onRemoteDelete?.(ids, fromUserId),
  );

  /* ─── sync activeSceneIdRef ─── */
  useEffect(() => {
    activeSceneIdRef.current = activeSceneId;
  }, [activeSceneId, activeSceneIdRef]);

  /* ─── socket event listeners for scene data ─── */
  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    const handleSceneFromDb = ({
      elements,
      activeSceneId: sceneId,
      revision,
      edits = [],
    }: {
      elements: unknown[];
      activeSceneId?: string | null;
      revision?: Revision;
      /** The latest writes, when each one only changed a part of the scene, oldest first. */
      edits?: SceneEdit[];
    }) => {
      if (sceneId) setActiveSceneId(sceneId);

      const apply = (serverElements: unknown[]) => {
        const api = excalidrawApiRef.current;
        const current = api?.getSceneElementsIncludingDeleted() ?? [];
        // A replace (restore, API write) wins over edits made before this client saw it; after a
        // plain reconnect, edits the server has not seen stay on top, still pending a save.
        // Two edits can be announced out of order, and the later one already has both.
        if (edits.length > 0 && sync.isStale(revision)) return;
        const next = edits.findIndex((edit) => edit.baseRevision === sync.revision);
        if (next >= 0) {
          const missed = edits.slice(next);
          const edited = sync.unconfirmedIds(current);
          const removedIds = missed.flatMap((edit) => edit.removedIds);
          const lostIds = removedIds.filter((id) => edited.has(id));
          // What was deleted here and is not saved yet must not come back.
          const present = new Set((current as readonly { id?: string }[]).map((el) => el.id));
          const kept = (serverElements as { id: string }[]).filter(
            ({ id }) => present.has(id) || !edited.has(id),
          );
          const scene = mergeSceneEdits(current, kept, missed);
          sync.reset(serverElements, revision ?? null);
          editsReplaced(new Set(lostIds), current, elements);
          if (api) applyRemoteScene(api, { elements: scene });
          else pendingSceneRef.current = { elements: scene };
          return;
        }
        const replaced = sync.isReplacedBy(revision);
        const discardedIds = replaced ? sync.unconfirmedIds(current) : new Set<string>();
        const localEdits = replaced ? [] : sync.localEdits(current);
        sync.reset(serverElements, revision ?? null);
        editsReplaced(discardedIds, current, elements);
        const scene =
          localEdits.length > 0 ? mergeElements(localEdits, serverElements) : serverElements;
        if (!api) {
          pendingSceneRef.current = { elements: scene };
          return;
        }
        applyRemoteScene(api, { elements: scene });
      };

      restoreElements(elements)
        .then(apply)
        .catch(() => apply(elements)) // fallback: apply raw if import fails
        .finally(() => {
          serverScene(elements);
          setFirstScene((first) => first ?? elements);
        });
    };

    const handleSceneUpdated = ({
      fromSocketId,
      elements: remoteElements,
      revision,
    }: {
      fromSocketId: string;
      elements: unknown[];
      revision?: Revision;
    }) => {
      const api = excalidrawApiRef.current;
      if (fromSocketId === socket.id || !api || sync.isStale(revision)) return;
      const merged = mergeElements(api.getSceneElementsIncludingDeleted(), remoteElements);
      applyRemoteScene(api, { elements: merged });
      // Read after applying: Excalidraw may re-index, and so re-version, what it was given.
      sync.markShared(takenFrom(merged, remoteElements));
    };

    const handleSceneDeltaReceived = ({
      fromSocketId,
      fromUserId,
      changed,
      removedIds,
      revision,
    }: {
      fromSocketId: string;
      fromUserId: string;
      changed: unknown[];
      removedIds: string[];
      revision?: Revision;
    }) => {
      const api = excalidrawApiRef.current;
      if (fromSocketId === socket.id || !api || sync.isStale(revision)) return;
      const local = api.getSceneElementsIncludingDeleted();
      const edited = sync.unconfirmedIds(local);
      const { elements, conflictIds, deletedIds } = mergeDelta(local, changed, removedIds, edited);
      applyLiveChange(api, elements, fromUserId);
      sync.markShared(takenFrom(elements, changed));
      sync.forget(deletedIds);
      if (conflictIds.length > 0) conflict(conflictIds, fromUserId);
      const deletedWhileEdited = deletedIds.filter((id) => edited.has(id));
      if (deletedWhileEdited.length > 0) remoteDelete(deletedWhileEdited, fromUserId);
    };

    socket.on("scene-from-db", handleSceneFromDb);
    socket.on("scene-updated", handleSceneUpdated);
    socket.on("scene-delta-received", handleSceneDeltaReceived);

    return () => {
      socket.off("scene-from-db", handleSceneFromDb);
      socket.off("scene-updated", handleSceneUpdated);
      socket.off("scene-delta-received", handleSceneDeltaReceived);
    };
  }, [socketGeneration, socketRef, excalidrawApiRef, pendingSceneRef, sync]);

  return { activeSceneId, firstScene };
}
