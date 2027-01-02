import { useLocation, useNavigate } from "react-router-dom";
import { useCallback, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ui } from "@/lib/ui";
import type { ShareAccess } from "@/lib/hooks/collaboration/types";
import type { ExcalidrawApi, PresenceUserWithSelf } from "@/lib/types";
import { SidebarButton } from "./board-sidebar/SidebarButton";
import {
  BackIcon,
  ExportIcon,
  CommentIcon,
  ShareIcon,
  GearIcon,
  TemplateIcon,
  CodeIcon,
  HistoryIcon,
  SearchIcon,
} from "./board-sidebar/icons";
import { SidebarDrawer } from "./board-sidebar/SidebarDrawer";
import { ExportPanel } from "./board-sidebar/ExportPanel";
import { SharePanel } from "./board-sidebar/SharePanel";
import { SettingsPanel } from "./board-sidebar/SettingsPanel";
import { SaveTemplatePanel } from "./board-sidebar/SaveTemplatePanel";
import { CodeImportPanel } from "./board-sidebar/CodeImportPanel";
import { SnapshotPanel } from "./board-sidebar/SnapshotPanel";
import { within } from "@/lib/within";
import { returnPlace } from "@/lib/dashboard-url";
import { useSignOut } from "@/lib/hooks/useSignOut";
import type { CanvasPrefs } from "@/lib/hooks/useCanvasPrefs";
import type { Socket } from "socket.io-client";
import { BrandLogo } from "@/components/BrandLogo";

/* ───────────────────────── types ───────────────────────── */

export type ActivePanel =
  "export" | "share" | "settings" | "template" | "code" | "snapshots" | null;

/** Panel width overrides — default is 300 */
const PANEL_LABELS: Record<NonNullable<ActivePanel>, string> = {
  export: "Export",
  share: "Share and collaborate",
  settings: "Settings",
  template: "Save as template",
  code: "Import from code",
  snapshots: "Version history",
};

const PANEL_WIDTH: Partial<Record<NonNullable<ActivePanel>, number>> = {
  code: 380,
};

type BoardSidebarProps = {
  readonly diagramId: string;
  readonly userEmail: string;
  readonly excalidrawApiRef: React.RefObject<ExcalidrawApi | null>;
  readonly activePanel: ActivePanel;
  readonly onActivePanelChange: (panel: ActivePanel) => void;
  readonly commentCount: number;
  readonly commentsPanelOpen: boolean;
  readonly onToggleComments: () => void;
  readonly presenceUsers: PresenceUserWithSelf[];
  readonly followingUserId: string | null;
  readonly onFollow: (userId: string | null) => void;
  readonly onCreateEmbedCode: () => Promise<string>;
  readonly shareAccess: ShareAccess;
  readonly canEdit: boolean;
  readonly saveState: string;
  /** False when the last changes could not be saved. */
  readonly onBeforeLeave: () => Promise<boolean>;
  readonly onSnapshotRestored?: () => void;
  readonly workspaceId?: string | null;
  readonly canvasPrefs: CanvasPrefs;
  readonly onCanvasPrefsChange: (patch: Partial<CanvasPrefs>) => void;
  readonly socketRef?: React.RefObject<Socket | null>;
  readonly raisedHands?: Set<string>;
};

/* ───────────────────────── main sidebar ───────────────────────── */

function leaveMessage(saveState: string): string {
  if (saveState === "error" || saveState === "too-large") {
    return "Your last changes could not be saved. If you leave, this browser keeps them only if it has room.";
  }
  return saveState === "pending" || saveState === "saving"
    ? "You have unsaved changes. They will be saved before leaving."
    : "Are you sure you want to go back to the Dashboard?";
}

export function BoardSidebar({
  diagramId,
  userEmail,
  excalidrawApiRef,
  activePanel,
  onActivePanelChange,
  commentCount,
  commentsPanelOpen,
  onToggleComments,
  presenceUsers,
  followingUserId,
  onFollow,
  onCreateEmbedCode,
  shareAccess,
  canEdit,
  saveState,
  onBeforeLeave,
  onSnapshotRestored,
  workspaceId,
  canvasPrefs,
  onCanvasPrefsChange,
  socketRef,
  raisedHands,
}: BoardSidebarProps) {
  const navigate = useNavigate();
  const back = returnPlace(useLocation().state, workspaceId);
  const signOut = useSignOut();
  const [leaveTo, setLeaveTo] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);

  async function handleLeave(to: string) {
    setLeaving(true);
    try {
      await within(onBeforeLeave(), false);
    } catch {
      /* best effort */
    }
    navigate(to);
  }

  async function handleLogout() {
    const isSaved = await within(onBeforeLeave(), false);
    await signOut(!isSaved);
  }

  function togglePanel(panel: ActivePanel) {
    onActivePanelChange(activePanel === panel ? null : panel);
  }

  const closePanel = useCallback(() => onActivePanelChange(null), [onActivePanelChange]);

  const drawerWidth = activePanel ? (PANEL_WIDTH[activePanel] ?? 300) : 300;

  function leaveFor(to: string) {
    if (leaving) return;
    if (saveState === "idle" || saveState === "saved") handleLeave(to);
    else setLeaveTo(to);
  }

  return (
    <div id="board-sidebar" className="flex h-full shrink-0">
      {/* Icon bar */}
      <div className="flex h-full w-14 flex-col items-center border-r border-border bg-surface-raised/95 backdrop-blur-sm py-3">
        {/* Logo — home nav */}
        <button
          type="button"
          onClick={() => leaveFor("/dashboard")}
          title="Go to Dashboard"
          className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg transition-colors hover:bg-selection"
        >
          <BrandLogo alt="Drawhaus" className="h-7 w-7" />
        </button>

        <div className="mx-3 mb-3 h-px w-6 bg-border" />

        {back && (
          <SidebarButton icon={<BackIcon />} label={back.label} onClick={() => leaveFor(back.to)} />
        )}
        <SidebarButton
          icon={<SearchIcon />}
          label="Search actions (Ctrl+/)"
          active={false}
          onClick={() =>
            excalidrawApiRef.current?.updateScene({
              appState: { openDialog: { name: "commandPalette" } },
            })
          }
        />

        <div className="mx-3 my-3 h-px w-6 bg-border" />

        {/* Create & Import */}
        {canEdit && (
          <div className="flex flex-col items-center gap-1.5">
            <SidebarButton
              icon={<CodeIcon />}
              label="Import from Code"
              active={activePanel === "code"}
              onClick={() => togglePanel("code")}
            />
          </div>
        )}

        {canEdit && <div className="mx-3 my-3 h-px w-6 bg-border" />}

        {/* View & Collaborate */}
        <div className="flex flex-col items-center gap-1.5">
          <SidebarButton
            icon={<ExportIcon />}
            label="Export"
            active={activePanel === "export"}
            onClick={() => togglePanel("export")}
          />
          <SidebarButton
            icon={<CommentIcon />}
            label="Comments"
            active={commentsPanelOpen}
            badge={commentCount}
            onClick={onToggleComments}
          />
          <SidebarButton
            icon={<ShareIcon />}
            label="Share & Collaborate"
            active={activePanel === "share"}
            badge={presenceUsers.length > 1 ? presenceUsers.length : undefined}
            onClick={() => togglePanel("share")}
          />
        </div>

        <div className="mx-3 my-3 h-px w-6 bg-border" />

        {/* Save & History */}
        {canEdit && (
          <div className="flex flex-col items-center gap-1.5">
            <SidebarButton
              icon={<TemplateIcon />}
              label="Save as Template"
              active={activePanel === "template"}
              onClick={() => togglePanel("template")}
            />
            <SidebarButton
              icon={<HistoryIcon />}
              label="Version History"
              active={activePanel === "snapshots"}
              onClick={() => togglePanel("snapshots")}
            />
          </div>
        )}

        {/* Spacer */}
        <div className="flex-1" />

        {/* Bottom */}
        <div className="flex flex-col items-center gap-1.5">
          <SidebarButton
            icon={<GearIcon />}
            label="Settings"
            active={activePanel === "settings"}
            onClick={() => togglePanel("settings")}
          />
        </div>
      </div>

      {/* Expandable drawer panel — pushes canvas */}
      <SidebarDrawer
        open={!!activePanel}
        onClose={closePanel}
        width={drawerWidth}
        label={activePanel ? PANEL_LABELS[activePanel] : undefined}
      >
        {activePanel === "export" && <ExportPanel excalidrawApiRef={excalidrawApiRef} />}
        {activePanel === "share" && (
          <SharePanel
            presenceUsers={presenceUsers}
            followingUserId={followingUserId}
            onFollow={onFollow}
            diagramId={diagramId}
            shareAccess={shareAccess}
            onCreateEmbedCode={onCreateEmbedCode}
            raisedHands={raisedHands}
          />
        )}
        {activePanel === "settings" && (
          <SettingsPanel
            userEmail={userEmail}
            onDashboardClick={() => setLeaveTo("/dashboard")}
            onLogout={handleLogout}
            canvasPrefs={canvasPrefs}
            onCanvasPrefsChange={onCanvasPrefsChange}
          />
        )}
        {activePanel === "template" && (
          <SaveTemplatePanel excalidrawApiRef={excalidrawApiRef} workspaceId={workspaceId} />
        )}
        {activePanel === "code" && (
          <CodeImportPanel excalidrawApiRef={excalidrawApiRef} onClose={closePanel} />
        )}
        {activePanel === "snapshots" && (
          <SnapshotPanel
            diagramId={diagramId}
            workspaceId={workspaceId}
            canEdit={canEdit}
            excalidrawApiRef={excalidrawApiRef}
            onRestored={onSnapshotRestored}
            socketRef={socketRef}
          />
        )}
      </SidebarDrawer>

      {leaveTo && (
        <Dialog
          label="Leave Diagram"
          onClose={() => setLeaveTo(null)}
          dismissible={!leaving}
          className={`${ui.card} max-w-sm space-y-4 shadow-2xl`}
        >
          <>
            <h2 className={ui.h2}>Leave Diagram</h2>
            <p className="text-sm text-text-secondary">{leaveMessage(saveState)}</p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setLeaveTo(null)}
                disabled={leaving}
                className={`${ui.btn} ${ui.btnSecondary}`}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={leaving}
                className={`${ui.btn} ${ui.btnPrimary}`}
                onClick={() => handleLeave(leaveTo)}
              >
                {leaving ? "Saving..." : "Leave"}
              </button>
            </div>
          </>
        </Dialog>
      )}
    </div>
  );
}
