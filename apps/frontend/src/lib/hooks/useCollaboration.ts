import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OnUserFollowedPayload, SocketId } from "@excalidraw/excalidraw/types";
import { applyRemoteScene, type ExcalidrawApi } from "@/lib/excalidraw";
import { BoardFiles } from "@/lib/board-files";
import { SceneSync } from "@/lib/scene-sync";

// Re-export types for consumers
export type { JoinMode, CollaborationOptions, CollaborationState } from "./collaboration/types";
import type { CollaborationOptions, CollaborationState } from "./collaboration/types";

// Sub-hooks
import { useSocketConnection } from "./collaboration/useSocketConnection";
import { useEditLock } from "./collaboration/useEditLock";
import { useSaveManager } from "./collaboration/useSaveManager";
import { usePresence } from "./collaboration/usePresence";
import { useSceneManager } from "./collaboration/useSceneManager";

const EDIT_ROLES = new Set(["owner", "editor"]);

export function useCollaboration({
  diagramId,
  joinMode,
  initialElements,
  initialAppState,
  canvasPrefs,
  onConflict,
  onRemoteDelete,
  onEditsReplaced,
  onImageRefused,
}: CollaborationOptions): CollaborationState {
  /* ─── toolbar state (owned by parent, not a sub-hook concern) ─── */
  const [toolbarOpen, setToolbarOpen] = useState(false);

  /* ─── shared state created in parent, passed to sub-hooks ─── */
  const excalidrawApiRef = useRef<ExcalidrawApi | null>(null);
  const [sync] = useState(() => new SceneSync());
  const [boardFiles] = useState(
    () =>
      new BoardFiles(
        joinMode.type === "guest" ? { shareToken: joinMode.shareToken } : { diagramId },
      ),
  );
  useEffect(() => {
    boardFiles.onRefused = onImageRefused;
  }, [boardFiles, onImageRefused]);
  const activeSceneIdRef = useRef<string | null>(null);
  const followingUserIdRef = useRef<string | null>(null);
  const followedViewportRef = useRef<{ scrollX: number; scrollY: number; zoom: number } | null>(
    null,
  );
  const pendingSceneRef = useRef<{ elements: unknown[] } | null>(null);

  const cacheKey = `drawhaus_scene_${diagramId}`;

  /* ─── initial data (server-first, localStorage only as offline fallback) ─── */
  const initialData = useMemo(() => {
    let elements = initialElements;
    let appState = initialAppState;
    // Only use localStorage cache when server returned nothing (offline fallback)
    if (!elements || elements.length === 0) {
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed.elements) && parsed.elements.length > 0)
            elements = parsed.elements;
          if (parsed.appState) appState = parsed.appState;
        }
      } catch {
        /* ignore */
      }
    }
    return {
      elements,
      appState: {
        ...appState,
        ...canvasPrefs,
      },
    };
  }, [initialElements, initialAppState, cacheKey, canvasPrefs]);

  const [editorReady, setEditorReady] = useState(false);

  /* ─── 1. Socket connection ─── */
  const { socketRef, socketGeneration, connectionState, connectionError, userRole, selfUserId } =
    useSocketConnection({
      diagramId,
      joinMode,
    });
  // Only the room join knows the role; until it answers, the board stays read-only.
  const canEdit = userRole !== null && EDIT_ROLES.has(userRole);

  /* ─── 2. Edit lock (stub — concurrent editing) ─── */
  const editLock = useEditLock({ socketRef, socketGeneration, selfUserId });
  const { touchCountdown } = editLock;

  /* ─── 3. Save manager ─── */
  const {
    saveState,
    saveLabel,
    saveColor,
    lastSavedAt,
    onChange: rawOnChange,
    flushSave,
  } = useSaveManager({
    socketRef,
    socketGeneration,
    diagramId,
    activeSceneIdRef,
    excalidrawApiRef,
    sync,
    followingUserIdRef,
    followedViewportRef,
    canEdit,
    boardFiles,
  });

  /* ─── 4. Presence ─── */
  const {
    presenceUsers,
    followingUserId,
    setFollowingUserId,
    onPointerUpdate,
    onSelectionChange,
    raisedHands,
    raiseHand,
    lowerHand,
    isHandRaised,
  } = usePresence({
    socketRef,
    socketGeneration,
    diagramId,
    excalidrawApiRef,
    followingUserIdRef,
    followedViewportRef,
    selfUserId,
    editorReady,
  });

  // Wrap onChange to reset lock countdown on each edit
  const onChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      touchCountdown();
      onSelectionChange(appState);
      rawOnChange(elements, appState);
    },
    [rawOnChange, touchCountdown, onSelectionChange],
  );

  /* ─── 5. Scene manager ─── */
  const { activeSceneId } = useSceneManager({
    socketRef,
    socketGeneration,
    excalidrawApiRef,
    sync,
    activeSceneIdRef,
    pendingSceneRef,
    onConflict,
    onRemoteDelete,
    onEditsReplaced,
  });

  // Passed to Excalidraw as a prop: it applies at mount and on every change, whenever the
  // lazily loaded canvas and the room join happen to finish.
  const viewModeEnabled = !canEdit || followingUserId !== null;

  /** What the editor needs to show the others, and to tell them about this person. */
  const editorPresence = useMemo(() => {
    const followed = presenceUsers.find((u) => u.userId === followingUserId);
    return {
      onInitialize: () => setEditorReady(true),
      isCollaborating: presenceUsers.length > 1,
      onPointerUpdate,
      onUserFollow: ({ userToFollow, action }: OnUserFollowedPayload) =>
        setFollowingUserId(action === "FOLLOW" ? userToFollow.socketId : null),
      userToFollow: followed
        ? { socketId: followed.userId as SocketId, username: followed.name }
        : null,
    };
  }, [presenceUsers, followingUserId, onPointerUpdate, setFollowingUserId]);

  /* ─── excalidraw API init ─── */
  const onExcalidrawApi = useCallback((excalidrawApi: ExcalidrawApi | null) => {
    excalidrawApiRef.current = excalidrawApi;
    if (!excalidrawApi) return;
    // Excalidraw calls this from its constructor, before mount, so the pending scene waits a tick.
    if (pendingSceneRef.current) {
      const pending = pendingSceneRef.current;
      pendingSceneRef.current = null;
      setTimeout(() => applyRemoteScene(excalidrawApi, pending), 0);
    }
  }, []);

  return {
    saveState,
    connectionState,
    connectionError,
    selfUserId,
    presenceUsers,
    userRole,
    followingUserId,
    setFollowingUserId,
    toolbarOpen,
    setToolbarOpen,
    initialData,
    canEdit,
    viewModeEnabled,
    saveLabel,
    saveColor,
    lastSavedAt,
    activeSceneId,
    excalidrawApiRef,
    boardFiles,
    socketRef,
    onExcalidrawApi,
    editorPresence,
    onChange,
    flushSave,
    // Edit lock
    editLockHolder: editLock.editLockHolder,
    hasEditLock: editLock.hasEditLock,
    tryAcquireEditLock: editLock.tryAcquireEditLock,
    queuePosition: editLock.queuePosition,
    lockTimeRemaining: editLock.lockTimeRemaining,
    // Raise hand
    raisedHands,
    raiseHand,
    lowerHand,
    isHandRaised,
  };
}
