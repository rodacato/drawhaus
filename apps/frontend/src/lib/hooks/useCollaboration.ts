import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { OnUserFollowedPayload, SocketId } from "@excalidraw/excalidraw/types";
import { applyRemoteScene, type ExcalidrawApi } from "@/lib/excalidraw";
import { BoardFiles } from "@/lib/board-files";
import { SceneSync } from "@/lib/scene-sync";
import { UnsavedCopy } from "@/lib/unsaved-copy";

// Re-export types for consumers
export type { JoinMode, CollaborationOptions, CollaborationState } from "./collaboration/types";
import type { ShareAccess, CollaborationOptions, CollaborationState } from "./collaboration/types";

// Sub-hooks
import { useSocketConnection } from "./collaboration/useSocketConnection";
import { useEditLock } from "./collaboration/useEditLock";
import { useSaveManager } from "./collaboration/useSaveManager";
import { usePresence } from "./collaboration/usePresence";
import { useSceneManager } from "./collaboration/useSceneManager";
import { useRecovery } from "./collaboration/useRecovery";

const EDIT_ROLES = new Set(["owner", "editor"]);

/** Sharing does not need the socket, so a board that is still connecting allows it. */
export function findShareAccess({
  isSamePerson,
  userRole,
}: {
  isSamePerson: boolean;
  userRole: string | null;
}): ShareAccess {
  if (!isSamePerson) return "stopped";
  return userRole === "viewer" ? "read-only" : "allowed";
}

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
  onCopyRefused,
  onTooLarge,
}: CollaborationOptions): CollaborationState {
  /* ─── toolbar state (owned by parent, not a sub-hook concern) ─── */
  const [toolbarOpen, setToolbarOpen] = useState(false);

  /* ─── shared state created in parent, passed to sub-hooks ─── */
  const excalidrawApiRef = useRef<ExcalidrawApi | null>(null);
  const [sync] = useState(() => new SceneSync());
  const [boardFiles] = useState(
    () =>
      new BoardFiles(
        joinMode.type === "guest"
          ? { shareToken: joinMode.shareToken }
          : { diagramId, userId: joinMode.userId },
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

  const initialData = useMemo(() => {
    return { elements: initialElements, appState: { ...initialAppState, ...canvasPrefs } };
  }, [initialElements, initialAppState, canvasPrefs]);

  const [editorReady, setEditorReady] = useState(false);

  /* ─── 1. Socket connection ─── */
  const {
    socketRef,
    socketGeneration,
    connectionState,
    connectionError,
    userRole,
    selfUserId,
    isLive,
    stopped,
    isStopped,
    stop,
    holdOpen,
  } = useSocketConnection({
    diagramId,
    joinMode,
    onStopped: () => boardFiles.stop(),
  });
  const onSignedOut = useCallback(() => stop("signed-out"), [stop]);
  // Only the room join knows the role; until it answers, the board stays read-only.
  const isSamePerson = stopped === null || stopped === "session-ended";
  const canEdit = userRole !== null && EDIT_ROLES.has(userRole) && isSamePerson;
  const shareAccess = findShareAccess({ isSamePerson, userRole });

  // Guests have none: nothing says that the next one at this browser is the same person.
  const accountId = joinMode.type === "guest" ? null : joinMode.userId;
  const copy = useMemo(
    () => (accountId ? new UnsavedCopy(accountId, diagramId) : null),
    [accountId, diagramId],
  );
  useEffect(() => {
    boardFiles.onSettled = (id) => copy?.forgetFiles([id]);
  }, [boardFiles, copy]);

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
    onServerScene,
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
    isGuest: joinMode.type === "guest",
    isLive,
    stopped: stopped !== null,
    isStopped,
    onSignedOut,
    ownerId: accountId,
    copy,
    onCopyRefused,
    onTooLarge,
    holdOpen,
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
  const { activeSceneId, firstScene } = useSceneManager({
    socketRef,
    socketGeneration,
    excalidrawApiRef,
    sync,
    activeSceneIdRef,
    pendingSceneRef,
    onConflict,
    onRemoteDelete,
    onEditsReplaced: (ids, elements, server) => {
      const offered = canEdit ? offerReplaced(elements, server) : [];
      const lost = ids.filter((id) => !offered.includes(id));
      if (lost.length > 0) onEditsReplaced?.(lost);
    },
    onServerScene,
  });

  const { offerReplaced, ...recovery } = useRecovery({
    diagramId,
    copy,
    firstScene: editorReady && canEdit ? firstScene : null,
    excalidrawApiRef,
    boardFiles,
    flushSave,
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
    shareAccess,
    stopped: stopped !== null,
    viewModeEnabled,
    saveLabel,
    saveColor,
    lastSavedAt,
    activeSceneId,
    excalidrawApiRef,
    boardFiles,
    recovery,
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
