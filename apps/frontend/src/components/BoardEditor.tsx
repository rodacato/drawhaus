import { useCallback, useEffect, useRef, useState } from "react";
import { ExcalidrawCanvas } from "@/components/ExcalidrawCanvas";
import { CanvasTopBar } from "@/components/CanvasTopBar";
import { useDiagramTitle } from "@/lib/hooks/useDiagramTitle";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import { DriveSyncBadge } from "@/components/DriveSyncBadge";
import { FollowingBanner } from "@/components/BoardToolbar";
import { BoardSidebar, type ActivePanel } from "@/components/BoardSidebar";
import { useToast } from "@/components/Toast";
import { CollaborationBadge } from "@/components/CollaborationBadge";
import { OfflineRecoveryDialog } from "@/components/OfflineRecoveryDialog";

import { CommentsPanel } from "@/components/CommentsPanel";
import { CommentIndicators } from "@/components/CommentIndicators";
import { useCollaboration } from "@/lib/hooks/useCollaboration";
import { useCollaborationFeedback } from "@/lib/hooks/useCollaborationFeedback";
import { useOfflineSnapshot } from "@/lib/hooks/collaboration/useOfflineSnapshot";
import type { OfflineSnapshot } from "@/lib/offline-storage";
import { useCanvasPrefs } from "@/lib/hooks/useCanvasPrefs";
import type { CanvasPrefs } from "@/lib/hooks/useCanvasPrefs";
import { useComments } from "@/lib/hooks/useComments";
import { useDriveSyncStatus } from "@/lib/hooks/useDriveSyncStatus";
import { findOrCreateShareUrl } from "@/lib/share-links";
import { useBoardCommands } from "@/lib/hooks/useBoardCommands";
import { useBoardShortcuts } from "@/lib/hooks/useBoardShortcuts";
import { diagramsApi } from "@/api/diagrams";
import type { AppState } from "@excalidraw/excalidraw/types";
import { personalLibrary } from "@/lib/personal-library";
import { applyLocalScene, centerOnElement, savedAppState } from "@/lib/excalidraw";

type BoardEditorProps = {
  readonly diagramId: string;
  readonly title: string;
  readonly userEmail: string;
  readonly initialElements: unknown[];
  readonly initialAppState: Record<string, unknown>;
  readonly workspaceId?: string | null;
  readonly createdVia?: string;
};

export default function BoardEditor({
  diagramId,
  title: initialTitle,
  userEmail,
  initialElements,
  initialAppState,
  workspaceId,
  createdVia,
}: BoardEditorProps) {
  const [commentsPanelOpen, setCommentsPanelOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [showCommentIndicators, setShowCommentIndicators] = useState(true);
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const titleBeforeEdit = useRef("");

  const { prefs: canvasPrefs, updatePrefs: updateCanvasPrefs } = useCanvasPrefs();

  const toast = useToast();
  const feedback = useCollaborationFeedback();
  const collab = useCollaboration({
    diagramId,
    joinMode: { type: "authenticated", roomId: diagramId },
    initialElements,
    initialAppState,
    canvasPrefs,
    ...feedback.callbacks,
  });
  feedback.collabRef.current = collab;

  const handleCanvasPrefsChange = useCallback(
    (patch: Partial<CanvasPrefs>) => {
      updateCanvasPrefs(patch);
      collab.excalidrawApiRef.current?.updateScene({
        appState: patch as Pick<AppState, keyof CanvasPrefs>,
      });
    },
    [updateCanvasPrefs, collab.excalidrawApiRef],
  );

  // Offline snapshot recovery
  const [offlineSnapshot, setOfflineSnapshot] = useState<OfflineSnapshot | null>(null);
  const selfUser = collab.presenceUsers.find((u) => u.isSelf);
  const { clearOfflineSnapshot } = useOfflineSnapshot({
    diagramId,
    connectionState: collab.connectionState,
    excalidrawApiRef: collab.excalidrawApiRef,
    selfUserId: collab.selfUserId,
    selfUserName: selfUser?.name,
    onConflict: setOfflineSnapshot,
  });

  const comments = useComments({
    diagramId,
    sceneId: collab.activeSceneId,
    socketRef: collab.socketRef,
    onRejected: (message) => toast(message, "error"),
  });

  const [diagramTitle, setDiagramTitle] = useDiagramTitle(
    diagramId,
    initialTitle,
    collab.socketRef,
  );

  // Drive sync status from socket
  const { driveSyncState, driveSyncError } = useDriveSyncStatus(collab.socketRef);

  const { canEdit } = collab;

  const commentsPanelRef = useRef(commentsPanelOpen);
  commentsPanelRef.current = commentsPanelOpen;

  // Track selected element and current elements reactively via onChange
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const selectedElementIdRef = useRef<string | null>(null);
  const currentElementsRef = useRef<readonly unknown[]>(initialElements);
  const [currentElementsVersion, setCurrentElementsVersion] = useState(0);
  const _elemVer = currentElementsVersion; // subscribe to version bumps
  const currentElements = currentElementsRef.current;

  // Wrap collab.onChange to also track selection/elements for comments
  const onChangeRef = useRef(collab.onChange);
  onChangeRef.current = collab.onChange;
  const handleChange = useCallback(
    (elements: readonly unknown[], appState: Record<string, unknown>) => {
      onChangeRef.current(elements, appState);
      // "Export image" of the editor, from its palette or its shortcut, leads to our own panel.
      if ((appState as Partial<AppState>).openDialog?.name === "imageExport") {
        collab.excalidrawApiRef.current?.updateScene({ appState: { openDialog: null } });
        setActivePanel("export");
      }
      // Update selected element — only setState if it actually changed
      const selected = appState.selectedElementIds as Record<string, boolean> | undefined;
      let newId: string | null = null;
      if (selected) {
        const ids = Object.keys(selected).filter((k) => selected[k]);
        newId = ids.length === 1 ? ids[0] : null;
      }
      if (newId !== selectedElementIdRef.current) {
        selectedElementIdRef.current = newId;
        setSelectedElementId(newId);
      }
      currentElementsRef.current = elements;
      // Bump version only when comments panel is open
      if (commentsPanelRef.current) {
        setCurrentElementsVersion((v) => v + 1);
      }
    },
    [collab.excalidrawApiRef],
  );

  // Notify when another user restores a snapshot
  useEffect(() => {
    const socket = collab.socketRef.current;
    if (!socket) return;
    const handler = ({
      restoredBy,
    }: {
      diagramId: string;
      restoredBy: { userId: string; userName: string };
    }) => {
      if (restoredBy.userId !== collab.selfUserId) {
        toast(`${restoredBy.userName} restored a previous version`, "info");
      }
    };
    socket.on("snapshot-restored", handler);
    return () => {
      socket.off("snapshot-restored", handler);
    };
  }, [collab.socketRef, collab.selfUserId, toast]);

  // Keyboard shortcuts
  useBoardShortcuts({
    flushSave: collab.flushSave,
    toast,
  });

  const toggleComments = useCallback(() => {
    setActivePanel(null);
    setCommentsPanelOpen((prev) => !prev);
  }, []);
  const commands = useBoardCommands({
    onOpenPanel: setActivePanel,
    onToggleComments: toggleComments,
  });

  const handleCreateShareLink = useCallback(
    (role: "viewer" | "editor") => findOrCreateShareUrl(diagramId, role),
    [diagramId],
  );

  const canvasRef = useRef<HTMLDivElement>(null);
  const handleHighlightElement = useCallback(
    (elementId: string) => {
      const api = collab.excalidrawApiRef.current;
      if (api && canvasRef.current) {
        centerOnElement(api, elementId, canvasRef.current).catch(() => {});
      }
    },
    [collab.excalidrawApiRef],
  );

  const handleClickIndicator = useCallback(
    (elementId: string) => {
      handleHighlightElement(elementId);
      setCommentsPanelOpen(true);
    },
    [handleHighlightElement],
  );

  // No lock acquisition needed — concurrent editing allows everyone to edit
  const handleCanvasPointerDown = useCallback(() => {
    // Intentionally empty: all editors can edit simultaneously
  }, []);

  function startEditingTitle() {
    if (!canEdit) return;
    titleBeforeEdit.current = diagramTitle;
    setTitleDraft(diagramTitle || "");
    setEditingTitle(true);
  }

  async function saveTitle() {
    setEditingTitle(false);
    const newTitle = titleDraft.trim();
    // Not the current one: someone else may have changed it while this box was open.
    if (!newTitle || newTitle === titleBeforeEdit.current) return;
    const previousTitle = diagramTitle;
    setDiagramTitle(newTitle);
    try {
      await diagramsApi.update(diagramId, { title: newTitle });
    } catch {
      // Someone else's title may have arrived in the meantime.
      setDiagramTitle((current) => (current === newTitle ? previousTitle : current));
    }
  }

  const unresolvedCount = comments.threads.filter((t) => !t.resolved).length;

  return (
    <div className="flex h-screen w-screen">
      {/* Sidebar — icon bar + expandable drawer (pushes canvas) */}
      <BoardSidebar
        diagramId={diagramId}
        userEmail={userEmail}
        excalidrawApiRef={collab.excalidrawApiRef}
        activePanel={activePanel}
        onActivePanelChange={setActivePanel}
        commentCount={unresolvedCount}
        commentsPanelOpen={commentsPanelOpen}
        onToggleComments={toggleComments}
        presenceUsers={collab.presenceUsers}
        followingUserId={collab.followingUserId}
        onFollow={collab.setFollowingUserId}
        onCreateShareLink={handleCreateShareLink}
        canEdit={canEdit}
        saveState={collab.saveState}
        onBeforeLeave={collab.flushSave}
        workspaceId={workspaceId}
        canvasPrefs={canvasPrefs}
        onCanvasPrefsChange={handleCanvasPrefsChange}
        socketRef={collab.socketRef}
        raisedHands={collab.raisedHands}
      />

      {/* Main content area */}
      <div className="relative flex-1 flex h-full min-w-0 overflow-hidden">
        {collab.followingUserId && (
          <FollowingBanner
            presenceUsers={collab.presenceUsers}
            followingUserId={collab.followingUserId}
            onStop={() => collab.setFollowingUserId(null)}
          />
        )}

        {/* Canvas */}
        <div
          ref={canvasRef}
          className="relative flex-1 h-full min-w-0"
          onPointerDown={handleCanvasPointerDown}
        >
          <CanvasTopBar>
            <div className="flex h-10 items-stretch">
              {/* Title */}
              <div className="pointer-events-auto flex min-w-0 items-center rounded-lg bg-surface-raised px-4 shadow-sm @min-[600px]:min-w-[250px]">
                {editingTitle ? (
                  <input
                    className="w-full border-b border-primary bg-transparent text-lg font-medium text-text-primary outline-none"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    onBlur={saveTitle}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") saveTitle();
                      if (e.key === "Escape") setEditingTitle(false);
                    }}
                    autoFocus
                  />
                ) : (
                  <button
                    className="min-w-0 truncate text-left text-lg font-medium text-text-primary hover:text-info transition-colors"
                    onClick={startEditingTitle}
                    title={
                      canEdit ? `${diagramTitle || "Untitled"} (click to rename)` : diagramTitle
                    }
                  >
                    {diagramTitle || "Untitled"}
                  </button>
                )}
                {createdVia && createdVia !== "ui" && (
                  <span className="ml-2 shrink-0 rounded-full bg-accent-violet/10 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent-violet">
                    {createdVia}
                  </span>
                )}
              </div>
            </div>
            {/* Save status + Lock status + Drive sync + Connection */}
            <div className="pointer-events-auto flex w-max max-w-[calc(100cqw-1rem)] flex-wrap items-center gap-2">
              {canEdit && (
                <div
                  className={`w-fit rounded-full px-2.5 py-1 text-xs font-medium shadow-sm ${collab.saveColor}`}
                >
                  {collab.saveLabel}
                </div>
              )}
              <CollaborationBadge
                canEdit={canEdit}
                raisedHands={collab.raisedHands}
                isHandRaised={collab.isHandRaised}
                onRaiseHand={collab.raiseHand}
                onLowerHand={collab.lowerHand}
              />
              <DriveSyncBadge state={driveSyncState} error={driveSyncError} />
              <ConnectionBadge
                connectionState={collab.connectionState}
                connectionError={collab.connectionError}
              />
            </div>
          </CanvasTopBar>
          {showCommentIndicators && (
            <CommentIndicators
              elementsWithComments={comments.elementsWithComments}
              excalidrawApiRef={collab.excalidrawApiRef}
              onClickIndicator={handleClickIndicator}
            />
          )}
          <ExcalidrawCanvas
            {...collab.editorPresence}
            files={collab.boardFiles}
            library={personalLibrary}
            commands={commands}
            onExcalidrawAPI={collab.onExcalidrawApi}
            initialData={collab.initialData}
            hasTopBar
            onChange={handleChange}
            objectsSnapModeEnabled={canvasPrefs.objectsSnapModeEnabled}
            viewModeEnabled={collab.viewModeEnabled}
          />
        </div>

        {/* Comments panel */}
        {commentsPanelOpen && (
          <CommentsPanel
            threads={comments.threads}
            loadError={comments.loadError}
            onRetry={comments.refresh}
            elements={currentElements}
            selectedElementId={selectedElementId}
            showIndicators={showCommentIndicators}
            onToggleIndicators={() => setShowCommentIndicators((v) => !v)}
            onCreateThread={comments.createThread}
            onReply={comments.addReply}
            onResolve={comments.resolveThread}
            onDelete={comments.deleteThread}
            onToggleLike={comments.toggleLike}
            onHighlightElement={handleHighlightElement}
            onClose={() => setCommentsPanelOpen(false)}
          />
        )}
      </div>

      {/* Offline recovery dialog */}
      {offlineSnapshot && (
        <OfflineRecoveryDialog
          snapshot={offlineSnapshot}
          onKeepMine={(elements, appState) => {
            if (collab.excalidrawApiRef.current) {
              applyLocalScene(collab.excalidrawApiRef.current, {
                elements,
                appState: savedAppState(appState),
              });
            }
            clearOfflineSnapshot();
            setOfflineSnapshot(null);
          }}
          onKeepServer={() => {
            clearOfflineSnapshot();
            setOfflineSnapshot(null);
          }}
          onSaveAsSnapshot={() => {
            clearOfflineSnapshot();
            setOfflineSnapshot(null);
          }}
          onClose={() => setOfflineSnapshot(null)}
        />
      )}
    </div>
  );
}
