import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { shareApi } from "@/api/share";
import { CanvasTopBar } from "@/components/CanvasTopBar";
import { ExcalidrawCanvas } from "@/components/ExcalidrawCanvas";
import { useDiagramTitle } from "@/lib/hooks/useDiagramTitle";
import { ConnectionBadge } from "@/components/ConnectionBadge";
import { BoardToolbarTrigger, BoardToolbarPanel, FollowingBanner } from "@/components/BoardToolbar";
import { CollaborationBadge } from "@/components/CollaborationBadge";
import { OfflineRecoveryDialog } from "@/components/OfflineRecoveryDialog";
import { useCollaboration } from "@/lib/hooks/useCollaboration";
import { useCollaborationFeedback } from "@/lib/hooks/useCollaborationFeedback";
import { useCanvasPrefs } from "@/lib/hooks/useCanvasPrefs";
import { AuthShell } from "@/components/AuthShell";
import { isMaintenance } from "@/lib/api-error";
import { MaintenancePage } from "@/pages/MaintenancePage";
import { ui } from "@/lib/ui";
import { BrandLogo } from "@/components/BrandLogo";

type ShareData = {
  diagramId: string;
  title: string;
  role: "editor" | "viewer";
  elements: unknown[];
  appState: Record<string, unknown>;
};

export function Share() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<ShareData | null>(null);
  const [error, setError] = useState<{ notFound: boolean; maintenance: boolean } | null>(null);

  useEffect(() => {
    if (!token) return;
    shareApi
      .resolve(token)
      .then((res) => {
        const d = res.diagram ?? res;
        setData({
          diagramId: d.diagramId ?? d.id,
          title: d.title ?? "",
          role: res.share?.role ?? res.role ?? d.role ?? "viewer",
          elements: d.elements ?? [],
          appState: d.appState ?? d.app_state ?? {},
        });
      })
      .catch((err: { response?: { status?: number } }) => {
        const status = err?.response?.status;
        setError({
          notFound: status === 404 || status === 410,
          maintenance: isMaintenance(err),
        });
      });
  }, [token]);

  if (error?.maintenance) return <MaintenancePage />;
  if (error)
    return (
      <AuthShell>
        <div className="space-y-2 text-center">
          <BrandLogo alt="Drawhaus" className="mx-auto h-10 w-10" />
          <h1 className={ui.h1}>Link unavailable</h1>
          <p className={ui.subtitle}>
            {error.notFound
              ? "This share link was not found, was revoked or has expired."
              : "We could not load this link. Check your connection and try again."}
          </p>
        </div>
        <div className="flex justify-center gap-3">
          {!error.notFound && (
            <button
              type="button"
              className={`${ui.btn} ${ui.btnPrimary}`}
              onClick={() => globalThis.location.reload()}
            >
              Try again
            </button>
          )}
          <Link className={`${ui.btn} ${ui.btnSecondary}`} to="/">
            Go to Drawhaus
          </Link>
        </div>
      </AuthShell>
    );
  if (!data)
    return (
      <div className="flex h-screen items-center justify-center text-sm text-text-muted">
        Loading...
      </div>
    );

  return <ShareViewInner shareToken={token!} data={data} />;
}

function ShareViewInner({
  shareToken,
  data,
}: {
  readonly shareToken: string;
  readonly data: ShareData;
}) {
  const storageKey = `drawhaus_guest_${shareToken}`;
  const [guestName, setGuestName] = useState(() => localStorage.getItem(storageKey) ?? "");
  const [joined, setJoined] = useState(false);
  const autoJoinedRef = useRef(false);
  const canEdit = data.role === "editor";

  useEffect(() => {
    if (autoJoinedRef.current) return;
    const saved = localStorage.getItem(storageKey);
    if (saved) {
      autoJoinedRef.current = true;
      setGuestName(saved);
      setJoined(true);
    }
  }, [storageKey]);

  function handleJoin() {
    const name = guestName.trim() || "Guest";
    setGuestName(name);
    localStorage.setItem(storageKey, name);
    setJoined(true);
  }

  if (!joined) {
    return (
      <div className="relative grid min-h-screen place-items-center bg-surface px-4 py-8 overflow-hidden">
        <div className="pointer-events-none absolute -left-32 -top-32 h-96 w-96 rounded-full bg-primary/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-accent-coral/10 blur-3xl" />

        <div className="relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-surface-raised shadow-2xl">
          {/* Session preview header */}
          <div className="p-1">
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-gradient-to-br from-primary/20 via-surface-dark to-accent-coral/20">
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="h-3/4 w-3/4 rounded-lg border-2 border-dashed border-border/50 flex items-center justify-center">
                  <svg
                    className="text-text-muted/30"
                    width="48"
                    height="48"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                    <line x1="3" y1="9" x2="21" y2="9" />
                    <line x1="9" y1="21" x2="9" y2="9" />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-5 px-8 pb-8 pt-4">
            <div className="space-y-1 text-center">
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                Drawhaus Workspace
              </p>
              <h1 className={ui.h1}>{data.title || "Shared Diagram"}</h1>
              <p className="text-sm text-text-muted">
                {canEdit
                  ? "You've been invited to collaborate."
                  : "You've been invited to view this diagram."}
              </p>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleJoin();
              }}
              className="space-y-4"
            >
              <label className={ui.label}>
                Your Name
                <div className="relative">
                  <svg
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                  <input
                    className={`${ui.input} h-12 pl-11 text-base`}
                    type="text"
                    placeholder="Enter your name to join"
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    maxLength={50}
                    autoFocus
                  />
                </div>
              </label>
              <button
                type="submit"
                className={`${ui.btn} ${ui.btnPrimary} h-12 w-full gap-2 text-base shadow-lg shadow-primary/20`}
              >
                {canEdit ? "Join Session" : "View Diagram"}
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <line x1="5" y1="12" x2="19" y2="12" />
                  <polyline points="12 5 19 12 12 19" />
                </svg>
              </button>
            </form>
            <div className="flex flex-col items-center gap-3 pt-1">
              <div className="flex items-center gap-2 rounded-full bg-surface px-3 py-1.5 ring-1 ring-inset ring-border">
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-primary"
                >
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
                <span className="text-xs font-medium uppercase tracking-tight text-text-muted">
                  Viewing as {data.role}
                </span>
              </div>
              <p className="text-center text-xs text-text-muted/60 px-4 leading-relaxed">
                By joining, you agree to the workspace terms and real-time collaboration protocols.
              </p>
            </div>
          </div>
        </div>

        {/* Branding footer */}
        <div className="mt-10 flex flex-col items-center gap-3 opacity-60">
          <div className="flex items-center gap-2">
            <BrandLogo alt="" className="h-6 w-6" />
            <span className="text-lg font-bold tracking-tight text-text-primary font-[family-name:var(--font-family-heading)]">
              Drawhaus
            </span>
          </div>
          <div className="flex gap-6 text-sm text-text-muted">
            <Link to="/terms" className="hover:text-primary transition-colors">
              Terms
            </Link>
            <Link to="/privacy" className="hover:text-primary transition-colors">
              Privacy
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <ShareCanvas shareToken={shareToken} data={data} guestName={guestName} />;
}

function ShareCanvas({
  shareToken,
  data,
  guestName,
}: {
  readonly shareToken: string;
  readonly data: ShareData;
  readonly guestName: string;
}) {
  const { prefs: canvasPrefs } = useCanvasPrefs();
  const feedback = useCollaborationFeedback();
  const collab = useCollaboration({
    diagramId: data.diagramId,
    joinMode: { type: "guest", shareToken, guestName },
    initialElements: data.elements,
    initialAppState: data.appState,
    canvasPrefs,
    ...feedback.callbacks,
  });
  feedback.collabRef.current = collab;
  const [title] = useDiagramTitle(data.diagramId, data.title, collab.socketRef);
  const { canEdit } = collab;

  // No lock acquisition needed — concurrent editing
  const handleCanvasPointerDown = useCallback(() => {}, []);

  // Status badge logic
  let statusBadge: { label: string; className: string };
  if (canEdit) {
    statusBadge = { label: collab.saveLabel, className: collab.saveColor };
  } else {
    statusBadge = { label: "View only", className: "bg-selection text-text-secondary" };
  }

  return (
    <div className="relative h-screen w-screen">
      <CanvasTopBar>
        <div className="flex items-center">
          <div className="pointer-events-auto min-w-0 truncate rounded-lg bg-surface-raised px-4 py-2 shadow-sm">
            <span className="text-lg font-medium text-text-primary" title={title}>
              {title || "Untitled"}
            </span>
          </div>
        </div>
        <div className="pointer-events-auto flex w-max max-w-[calc(100cqw-1rem)] flex-wrap items-center gap-2">
          <div
            className={`w-fit rounded-full px-2.5 py-1 text-xs font-medium shadow-sm ${statusBadge.className}`}
          >
            {statusBadge.label}
          </div>
          <CollaborationBadge
            canEdit={canEdit}
            raisedHands={collab.raisedHands}
            isHandRaised={collab.isHandRaised}
            onRaiseHand={collab.raiseHand}
            onLowerHand={collab.lowerHand}
          />
          <div className="hidden max-w-32 truncate @min-[600px]:block rounded-full bg-accent-violet/10 px-2.5 py-1 text-xs font-medium text-accent-violet shadow-sm">
            {guestName} (guest)
          </div>
          <div className="relative">
            <BoardToolbarTrigger
              open={collab.toolbarOpen}
              onToggle={() => collab.setToolbarOpen(!collab.toolbarOpen)}
              userCount={collab.presenceUsers.length || 1}
            />
            {collab.toolbarOpen && (
              <BoardToolbarPanel
                presenceUsers={collab.presenceUsers}
                followingUserId={collab.followingUserId}
                onFollow={collab.setFollowingUserId}
                onCreateShareLink={async () => null}
                showShare={false}
                onClose={() => collab.setToolbarOpen(false)}
                raisedHands={collab.raisedHands}
              />
            )}
          </div>
          <ConnectionBadge
            connectionState={collab.connectionState}
            connectionError={collab.connectionError}
          />
        </div>
      </CanvasTopBar>

      {collab.followingUserId && (
        <FollowingBanner
          presenceUsers={collab.presenceUsers}
          followingUserId={collab.followingUserId}
          onStop={() => collab.setFollowingUserId(null)}
        />
      )}

      <div className="relative h-full w-full" onPointerDown={handleCanvasPointerDown}>
        <ExcalidrawCanvas
          {...collab.editorPresence}
          files={collab.boardFiles}
          onExcalidrawAPI={collab.onExcalidrawApi}
          initialData={collab.initialData}
          hasTopBar
          onChange={collab.onChange}
          viewModeEnabled={collab.viewModeEnabled}
        />
      </div>
      <OfflineRecoveryDialog recovery={collab.recovery} />
    </div>
  );
}
