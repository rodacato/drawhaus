import { useState } from "react";
import { ShareModal } from "@/components/ShareModal";
import { useToast } from "@/components/Toast";
import { explainFailure } from "@/lib/api-error";
import { copyWhenReady } from "@/lib/clipboard";
import { ui } from "@/lib/ui";
import type { ShareAccess } from "@/lib/hooks/collaboration/types";
import type { PresenceUserWithSelf } from "@/lib/types";

export function SharePanel({
  diagramId,
  shareAccess,
  presenceUsers,
  followingUserId,
  onFollow,
  onCreateEmbedCode,
  raisedHands,
}: {
  readonly diagramId: string;
  readonly shareAccess: ShareAccess;
  readonly presenceUsers: PresenceUserWithSelf[];
  readonly followingUserId: string | null;
  readonly onFollow: (userId: string | null) => void;
  readonly onCreateEmbedCode: () => Promise<string>;
  readonly raisedHands?: Set<string>;
}) {
  const [linksOpen, setLinksOpen] = useState(false);
  const [embedSnippet, setEmbedSnippet] = useState<string | null>(null);
  const [embedCopied, setEmbedCopied] = useState(false);
  const [embedLoading, setEmbedLoading] = useState(false);
  const toast = useToast();

  const selfUser = presenceUsers.find((u) => u.isSelf);
  const otherUsers = presenceUsers.filter((u) => !u.isSelf);

  async function handleEmbed() {
    setEmbedLoading(true);
    setEmbedCopied(false);
    const snippet = onCreateEmbedCode();
    const copied = copyWhenReady(snippet).then(
      () => true,
      () => false,
    );
    try {
      setEmbedSnippet(await snippet);
      if (await copied) {
        setEmbedCopied(true);
        setTimeout(() => setEmbedCopied(false), 2000);
      } else {
        toast("Could not copy the embed code. Copy it from the panel.", "error");
      }
    } catch (err) {
      toast(explainFailure(err, "Could not create the embed link."), "error");
    } finally {
      setEmbedLoading(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* Online users */}
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
          Online ({presenceUsers.length})
        </h3>
        <div className="space-y-1">
          {selfUser && (
            <div className="flex items-center gap-2.5 rounded-lg bg-selection px-3 py-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-success/10 text-xs font-bold text-success">
                {(selfUser.name || "?")[0].toUpperCase()}
              </span>
              <div className="flex-1 min-w-0">
                <p className="truncate text-sm font-medium text-text-primary">{selfUser.name}</p>
                <p className="text-xs text-text-muted">You</p>
              </div>
            </div>
          )}
          {otherUsers.map((user) => {
            const isFollowing = followingUserId === user.userId;
            return (
              <div
                key={user.userId}
                className="flex items-center justify-between rounded-lg px-3 py-2 hover:bg-selection transition"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-selection text-xs font-bold text-primary">
                    {(user.name || "?")[0].toUpperCase()}
                  </span>
                  <p className="truncate text-sm font-medium text-text-primary">
                    {user.name}
                    {raisedHands?.has(user.userId) && (
                      <span className="ml-1" title="Hand raised">
                        ✋
                      </span>
                    )}
                  </p>
                </div>
                <button
                  onClick={() => onFollow(isFollowing ? null : user.userId)}
                  className={`ml-2 shrink-0 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    isFollowing
                      ? "bg-primary text-on-primary"
                      : "bg-selection text-text-muted hover:bg-selection hover:text-primary"
                  }`}
                  type="button"
                >
                  {isFollowing ? "Following" : "Follow"}
                </button>
              </div>
            );
          })}
          {otherUsers.length === 0 && (
            <p className="px-3 py-2 text-xs text-text-muted">No one else here yet</p>
          )}
        </div>
      </div>

      {shareAccess === "allowed" && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
            Share link
          </h3>
          <button
            onClick={() => setLinksOpen(true)}
            className={`${ui.btn} ${ui.btnPrimary} w-full`}
            type="button"
          >
            Share or manage links
          </button>
          {linksOpen && (
            <ShareModal
              open
              onClose={() => setLinksOpen(false)}
              diagramId={diagramId}
              onLinkDeleted={(token) =>
                setEmbedSnippet((code) => (code?.includes(`/embed/${token}"`) ? null : code))
              }
            />
          )}
        </div>
      )}

      {shareAccess === "allowed" && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-muted">
            Embed
          </h3>
          <p className="mb-2 text-xs text-text-muted">
            Uses a link to view the board that does not expire.
          </p>
          <button
            onClick={handleEmbed}
            disabled={embedLoading}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-selection text-xs font-medium text-text-secondary transition hover:bg-selection disabled:opacity-50"
            type="button"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="16 18 22 12 16 6" />
              <polyline points="8 6 2 12 8 18" />
            </svg>
            {embedLoading ? "Generating..." : "Copy embed code"}
          </button>
          {embedSnippet && (
            <div className="mt-2 rounded-lg bg-selection p-2.5">
              <p className="break-all text-xs text-text-muted font-mono">{embedSnippet}</p>
              {embedCopied && <p className="mt-1 text-xs font-medium text-success">Copied!</p>}
            </div>
          )}
        </div>
      )}
      {shareAccess === "read-only" && (
        <p className="text-xs text-text-muted">Only people who can edit this board can share it.</p>
      )}
    </div>
  );
}
