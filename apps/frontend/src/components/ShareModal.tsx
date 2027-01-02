import { useState, useEffect, useRef, useCallback } from "react";
import { Dialog } from "@/components/Dialog";
import { ui } from "@/lib/ui";
import { shareApi } from "@/api/share";
import { useToast } from "@/components/Toast";
import {
  IconShare,
  IconX,
  IconCopy,
  IconCheck,
  IconEdit,
  IconEye,
  IconCalendar,
  IconTrash,
  IconLink,
} from "@/components/Icons";
import { LoadError } from "@/components/LoadError";
import { explainFailure } from "@/lib/api-error";
import { copyWhenReady } from "@/lib/clipboard";
import { isExpired, formatDate, formatRelativeDate } from "@/lib/format-utils";
import { createShareLink, findPermanentLink, shareUrlFor } from "@/lib/share-links";

const MAX_EXPIRY_DAYS = 30;

function parseExpiryDays(value: string): number | undefined | "invalid" {
  if (!value.trim()) return undefined;
  const days = Number(value);
  return Number.isInteger(days) && days >= 1 && days <= MAX_EXPIRY_DAYS ? days : "invalid";
}

type ShareLink = {
  token: string;
  diagramId: string;
  role: string;
  expiresAt: string | null;
  createdAt: string;
  isMine: boolean;
};

/** The list on screen is not true any more. Its message is for the person. */
class StaleLinkError extends Error {}

const LINK_GONE = "That link was deleted, or you can no longer manage it.";
const LINK_CHANGED = "What that link lets people do changed. Check it and try again.";

function roleName(role: string): string {
  return role === "editor" ? "Editor" : "Viewer";
}

function isNotFound(err: unknown): boolean {
  return (err as { response?: { status?: number } })?.response?.status === 404;
}

export function computeLinkBadge(link: Pick<ShareLink, "expiresAt">): {
  badgeText: string;
  badgeClass: string;
} {
  if (isExpired(link.expiresAt)) {
    return { badgeText: "Expired", badgeClass: "bg-error/10 text-error ring-error/20" };
  }
  if (link.expiresAt) {
    const d = new Date(link.expiresAt);
    const badgeText = `Expires ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
    return { badgeText, badgeClass: "bg-warning/10 text-warning ring-warning/20" };
  }
  return { badgeText: "Never expires", badgeClass: "bg-success/10 text-success ring-success/20" };
}

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  diagramId: string;
  onLinkDeleted?: (token: string) => void;
}

/** What the window is doing, and the button that shows it. */
type Action = { text: string; shares?: boolean; copies?: string; deletes?: string };

function Spinner() {
  return (
    <span
      aria-hidden="true"
      className="h-[15px] w-[15px] shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
    />
  );
}

/* ── Component ───────────────────────────────────────────── */

export function ShareModal({ open, onClose, diagramId, onLinkDeleted }: ShareModalProps) {
  const [selectedRole, setSelectedRole] = useState("viewer");
  const [expiresIn, setExpiresIn] = useState("");
  const toast = useToast();
  const expiryDays = parseExpiryDays(expiresIn);
  const [copied, setCopied] = useState(false);
  // To copy by hand when the browser refuses.
  const [shown, setShown] = useState<{ url: string; role: string } | null>(null);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [loadingLinks, setLoadingLinks] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const linksSection = useRef<HTMLElement>(null);
  const isBusy = useRef(false);
  const [action, setAction] = useState<Action | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);

  /** One at a time: a slow answer of the one before could bring back a link or win the clipboard. */
  const runAlone = useCallback(async (next: Action, work: () => Promise<unknown>) => {
    if (isBusy.current) return;
    isBusy.current = true;
    setAction(next);
    try {
      await work();
    } finally {
      isBusy.current = false;
      setAction(null);
    }
  }, []);

  const loadLinks = useCallback(async (): Promise<ShareLink[] | null> => {
    setLoadingLinks(true);
    try {
      const data = await shareApi.list(diagramId);
      const current: ShareLink[] = data.links ?? [];
      setLinks(current);
      setLoadError(null);
      return current;
    } catch (err) {
      setLoadError(explainFailure(err, "Could not load the links."));
      return null;
    } finally {
      setLoadingLinks(false);
    }
  }, [diagramId]);

  // Load links when modal opens
  useEffect(() => {
    if (open) {
      loadLinks();
      setShown(null);
      setCopied(false);
    }
  }, [open, loadLinks]);

  const forgetLink = useCallback(
    (token: string) => {
      onLinkDeleted?.(token);
      setShown((link) => (link?.url === shareUrlFor(token) ? null : link));
      setCopied(false);
    },
    [onLinkDeleted],
  );

  /** Somebody can have deleted or changed it since the window opened. */
  const findLiveLink = useCallback(
    async ({ token, role }: ShareLink) => {
      const data = await shareApi.list(diagramId);
      const current: ShareLink[] = data.links ?? [];
      setLinks(current);
      const live = current.find((link) => link.token === token);
      if (!live) {
        forgetLink(token);
        throw new StaleLinkError(LINK_GONE);
      }
      if (live.role !== role) throw new StaleLinkError(LINK_CHANGED);
      return { url: shareUrlFor(token), role };
    },
    [diagramId, forgetLink],
  );

  const reportCopyFailure = useCallback(
    (err: unknown) => {
      if (err instanceof StaleLinkError) toast(err.message, "error");
      else toast(explainFailure(err, "Could not copy the link."), "error");
    },
    [toast],
  );

  const existing = expiryDays === undefined ? findPermanentLink(links, selectedRole) : undefined;

  // Without the list it cannot say if the link exists already.
  const canShare = expiryDays !== "invalid" && !loadingLinks && loadError === null;
  const canPressShare = canShare && action === null && (existing !== undefined || !copied);

  const handleShare = useCallback(async () => {
    if (expiryDays === "invalid") return;
    setShown(null);
    const link = existing
      ? findLiveLink(existing)
      : createShareLink(diagramId, selectedRole, expiryDays && expiryDays * 24).then((token) => ({
          url: shareUrlFor(token),
          role: selectedRole,
        }));
    const copying = copyWhenReady(link.then(({ url }) => url)).then(
      () => true,
      () => false,
    );
    try {
      setShown(await link);
      if (await copying) setCopied(true);
      else if (existing) toast("Could not copy the link. Copy it from the box.", "error");
      else toast("Link created, but it could not be copied. Copy it from the box.", "error");
      if (!existing) await loadLinks();
    } catch (err) {
      if (existing) reportCopyFailure(err);
      else {
        toast(explainFailure(err, "Could not create the share link."), "error");
        // Without an answer, it can exist all the same.
        await loadLinks();
      }
    }
  }, [
    existing,
    diagramId,
    selectedRole,
    expiryDays,
    loadLinks,
    toast,
    findLiveLink,
    reportCopyFailure,
  ]);

  const handleDeleteLink = useCallback(
    async (token: string) => {
      try {
        // The server answers the same for a deleted link and for one that is not theirs any more.
        await shareApi.deleteLink(token).catch((err: unknown) => {
          if (!isNotFound(err)) throw err;
          toast(LINK_GONE, "error");
        });
        forgetLink(token);
        // The button that had the focus goes with its row.
        linksSection.current?.focus();
        await loadLinks();
      } catch {
        // Without an answer, it can be gone all the same.
        const current = await loadLinks();
        if (current && !current.some((link) => link.token === token)) forgetLink(token);
        else toast("Could not delete the link", "error");
      }
    },
    [loadLinks, forgetLink, toast],
  );

  const handleCopyExistingLink = useCallback(
    async (row: ShareLink) => {
      const link = findLiveLink(row);
      const copying = copyWhenReady(link.then(({ url }) => url)).then(
        () => true,
        () => false,
      );
      try {
        const ready = await link;
        if (await copying) {
          setCopiedToken(row.token);
          return;
        }
        setShown(ready);
        toast("Could not copy the link. Copy it from the box.", "error");
      } catch (err) {
        reportCopyFailure(err);
      }
    },
    [toast, findLiveLink, reportCopyFailure],
  );

  // Reset copied state after 2 seconds
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  useEffect(() => {
    if (!copiedToken) return;
    const t = setTimeout(() => setCopiedToken(null), 2000);
    return () => clearTimeout(t);
  }, [copiedToken]);

  if (!open) return null;

  const sectionLabel = "mb-3 text-xs font-semibold uppercase tracking-widest text-text-muted";

  function renderCopyButtonContent({
    copied: isCopied,
    creating: isCreating,
  }: {
    copied: boolean;
    creating: boolean;
  }) {
    if (isCopied) {
      return (
        <>
          <IconCheck size={14} />
          Copied!
        </>
      );
    }
    if (isCreating) {
      return (
        <>
          <Spinner />
          {action?.text}
        </>
      );
    }
    return (
      <>
        <IconCopy size={14} />
        {existing ? "Copy link" : "Create and copy link"}
      </>
    );
  }

  function describeLink() {
    const access = `Anyone with the link can ${selectedRole === "editor" ? "edit" : "view"}.`;
    if (existing) return `You already have this link. ${access} It does not expire.`;
    if (typeof expiryDays !== "number") return `${access} It does not expire.`;
    const end = new Date(Date.now() + expiryDays * 86_400_000).toISOString();
    return `${access} It expires on ${formatDate(end)}.`;
  }

  function renderLinksList() {
    if (loadError)
      return (
        <LoadError
          message={loadError}
          onRetry={() => runAlone({ text: "Loading..." }, loadLinks)}
        />
      );
    if (loadingLinks && links.length === 0) {
      return <p className="py-4 text-center text-sm text-text-muted">Loading...</p>;
    }
    if (links.length === 0) {
      return <p className="py-4 text-center text-sm text-text-muted">None yet</p>;
    }
    return links.map(renderLinkRow);
  }

  function renderCopyIcon(token: string) {
    if (action?.copies === token) return <Spinner />;
    return copiedToken === token ? <IconCheck size={15} /> : <IconCopy size={15} />;
  }

  function renderLinkRow(link: ShareLink) {
    const isEditor = link.role === "editor";
    const { badgeText, badgeClass } = computeLinkBadge(link);
    return (
      <div
        key={link.token}
        className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3 transition hover:border-border/80"
      >
        {/* Icon circle */}
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            isEditor ? "bg-primary/10 text-primary" : "bg-accent-coral/10 text-accent-coral"
          }`}
        >
          {isEditor ? <IconEdit size={14} /> : <IconEye size={14} />}
        </div>

        {/* Text content */}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-text-primary">
              {roleName(link.role)} Link
            </span>
            <span
              className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${badgeClass}`}
            >
              {badgeText}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-text-muted">
            {formatRelativeDate(link.createdAt)}
            {!link.isMine && " by someone else"}
          </p>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1">
          <button
            onClick={() =>
              runAlone({ text: "Copying...", copies: link.token }, () =>
                handleCopyExistingLink(link),
              )
            }
            aria-disabled={action !== null}
            className={`rounded-lg p-2 transition aria-disabled:opacity-50 ${copiedToken === link.token ? "text-success" : "text-text-muted hover:bg-primary/10 hover:text-primary"}`}
            aria-label="Copy link"
            title="Copy link"
          >
            {renderCopyIcon(link.token)}
          </button>
          <button
            onClick={() =>
              runAlone({ text: "Deleting...", deletes: link.token }, () =>
                handleDeleteLink(link.token),
              )
            }
            aria-disabled={action !== null}
            className="rounded-lg p-2 text-text-muted transition aria-disabled:opacity-50 hover:bg-error/10 hover:text-error"
            aria-label="Delete link"
            title="Delete link"
          >
            {action?.deletes === link.token ? <Spinner /> : <IconTrash size={15} />}
          </button>
        </div>
      </div>
    );
  }

  return (
    <Dialog
      label="Share Diagram"
      onClose={onClose}
      className="max-h-[calc(100dvh-2rem)] max-w-[560px] overflow-y-auto rounded-xl border border-border bg-surface-raised shadow-2xl"
    >
      <>
        <p role="status" className="sr-only">
          {action?.text}
        </p>
        {/* ── Header ──────────────────────────────────── */}
        <div className="flex items-start justify-between border-b border-border px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <IconShare size={20} />
            </div>
            <div>
              <h2 className={ui.h2}>Share Diagram</h2>
              <p className="mt-0.5 text-sm text-text-secondary">
                Manage access and collaboration links
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-text-muted transition hover:bg-surface hover:text-text-primary"
            aria-label="Close"
          >
            <IconX size={20} />
          </button>
        </div>

        {/* ── Body ────────────────────────────────────── */}
        <div
          aria-busy={action !== null}
          className={`space-y-6 px-6 py-5 ${action ? "cursor-progress" : ""}`}
        >
          {/* ── Create New Link ───────────────────────── */}
          <section>
            <p className={sectionLabel}>Share a link</p>

            <div className="grid grid-cols-2 gap-3">
              {/* Role selector */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-text-secondary">Role</span>
                <select
                  value={selectedRole}
                  disabled={action !== null}
                  onChange={(e) => {
                    setSelectedRole(e.target.value);
                    setCopied(false);
                    setShown(null);
                  }}
                  className={ui.input}
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
              </label>

              {/* Expiration input */}
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-text-secondary">Expires in (days)</span>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted">
                    <IconCalendar size={14} />
                  </span>
                  <input
                    type="number"
                    min={1}
                    max={MAX_EXPIRY_DAYS}
                    step={1}
                    placeholder="Never"
                    value={expiresIn}
                    disabled={action !== null}
                    onChange={(e) => {
                      setExpiresIn(e.target.value);
                      setCopied(false);
                      setShown(null);
                    }}
                    aria-invalid={expiryDays === "invalid"}
                    aria-describedby={expiryDays === "invalid" ? "share-expiry-error" : undefined}
                    className={`${ui.input} pl-8`}
                  />
                </div>
                {expiryDays === "invalid" && (
                  <p id="share-expiry-error" role="alert" className="text-xs text-error">
                    Enter a whole number of days from 1 to {MAX_EXPIRY_DAYS}.
                  </p>
                )}
              </label>
            </div>

            <div className="mt-3 flex items-center justify-between gap-3">
              <p id="share-link-description" className="text-xs text-text-secondary">
                {canShare && describeLink()}
              </p>
              <button
                onClick={() =>
                  canPressShare &&
                  runAlone(
                    { text: existing ? "Copying..." : "Creating...", shares: true },
                    handleShare,
                  )
                }
                aria-disabled={!canPressShare}
                aria-describedby="share-link-description"
                className={`${ui.btn} ${ui.btnPrimary} shrink-0 gap-1.5 aria-disabled:pointer-events-none aria-disabled:opacity-50`}
              >
                {renderCopyButtonContent({ copied, creating: action?.shares === true })}
              </button>
            </div>
            {shown && (
              <div className="mt-3 flex items-center gap-2 rounded-lg bg-surface-dark px-3 py-2.5">
                <span className="shrink-0 text-white/60">
                  <IconLink size={14} />
                </span>
                <span aria-hidden="true" className="shrink-0 text-xs font-medium text-white">
                  {roleName(shown.role)} link
                </span>
                <input
                  readOnly
                  aria-label={`${roleName(shown.role)} link`}
                  value={shown.url}
                  onFocus={(e) => e.target.select()}
                  className="min-w-0 flex-1 bg-transparent font-[family-name:var(--font-family-mono)] text-xs text-white/80 outline-none"
                />
              </div>
            )}
          </section>

          {/* ── Active Links ──────────────────────────── */}
          <section
            ref={linksSection}
            tabIndex={-1}
            aria-label="Links you can manage"
            className="outline-none"
          >
            <p className={sectionLabel}>Links you can manage</p>

            <div className="space-y-2">{renderLinksList()}</div>
          </section>
        </div>

        {/* ── Footer ──────────────────────────────────── */}
        <div className="flex justify-end border-t border-border px-6 py-4">
          <button onClick={onClose} className={`${ui.btn} ${ui.btnPrimary}`}>
            Done
          </button>
        </div>
      </>
    </Dialog>
  );
}
