import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useReturnState } from "@/lib/hooks/useReturnState";
import { foldersApi, type Folder as MarkedFolder } from "@/api/folders";
import type { Tag } from "@/api/tags";
import { formatUpdatedAt } from "@/lib/format-utils";
import { useInlineRename } from "@/lib/hooks/useInlineRename";
import { FolderMark } from "./FolderMark";
import type { Diagram } from "./shared/DiagramTypes";
import { TagBadges } from "./shared/TagBadges";

type Folder = { id: string; name: string };
type WorkspaceOption = { id: string; name: string; isPersonal: boolean };

const TAG_COLORS = [
  "#3B82F6",
  "#EF4444",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#F97316",
];

export interface DiagramCardProps {
  readonly diagram: Diagram;
  /** Undefined where the view already says it, and null when the board is in none. */
  readonly folder?: MarkedFolder | null;
  readonly folders: Folder[];
  readonly allTags: Tag[];
  readonly workspaces?: WorkspaceOption[];
  readonly activeWorkspaceId?: string | null;
  readonly onMove: (id: string, folderId: string | null, workspaceId?: string) => void;
  readonly onDelete: (id: string, title: string) => void;
  readonly onDuplicate: (id: string) => void;
  readonly onToggleStar: (id: string, starred: boolean) => void;
  readonly onShare: (id: string) => void;
  readonly onEmbed: (id: string) => void;
  readonly onRename: (id: string, title: string) => void;
  readonly onToggleTag: (diagramId: string, tag: Tag) => void;
  readonly onCreateTag: (name: string, color: string) => Promise<Tag | null>;
  readonly onDeleteTag: (tagId: string) => void;
  readonly onSaveAsTemplate?: (diagramId: string, title: string) => void;
}

export function DiagramCard({
  diagram,
  folder,
  folders,
  allTags,
  workspaces,
  activeWorkspaceId,
  onMove,
  onDelete,
  onDuplicate,
  onToggleStar,
  onShare,
  onEmbed,
  onRename,
  onToggleTag,
  onCreateTag,
  onSaveAsTemplate,
}: DiagramCardProps) {
  const updatedLabel = formatUpdatedAt(diagram.updatedAt ?? diagram.updated_at);
  const [menuOpen, setMenuOpen] = useState(false);
  const [moveSubOpen, setMoveSubOpen] = useState(false);
  const [tagsSubOpen, setTagsSubOpen] = useState(false);
  const [newTagName, setNewTagName] = useState("");
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const [menuPos, setMenuPos] = useState<{ top: number; left: number } | null>(null);

  const {
    renaming,
    renameValue,
    setRenameValue,
    startRenaming,
    commitRename,
    handleKeyDown,
    handleSubmit,
  } = useInlineRename(diagram.title, onRename, diagram.id);

  // Recent, Starred and a search show boards of other workspaces than the active one.
  const returnState = useReturnState();
  const home = diagram.workspaceId;
  const isInActive = home === activeWorkspaceId;
  const [homeFolders, setHomeFolders] = useState<Folder[] | "loading" | "failed">([]);
  const ownFolders = isInActive ? folders : homeFolders;
  const moveOptions = [
    { id: null as string | null, name: "Unfiled" },
    ...(Array.isArray(ownFolders) ? ownFolders : []),
  ].filter((f) => f.id !== diagram.folderId);
  const otherWorkspaces = (workspaces ?? []).filter((w) => w.id !== home);

  function toggleMove() {
    setMoveSubOpen(!moveSubOpen);
    // The owner of a board can be out of its workspace, and then its folders are not theirs to see.
    if (moveSubOpen || !home || isInActive || !workspaces?.some((w) => w.id === home)) return;
    setHomeFolders("loading");
    foldersApi
      .list(home)
      .then((res) => setHomeFolders(res.folders ?? []))
      .catch(() => setHomeFolders("failed"));
  }

  const hasFolderSection = moveOptions.length > 0 || !Array.isArray(ownFolders);

  function toggleMenu() {
    if (!menuOpen && menuBtnRef.current) {
      const rect = menuBtnRef.current.getBoundingClientRect();
      setMenuPos({ top: rect.bottom + 4, left: rect.right - 176 });
    }
    setMenuOpen(!menuOpen);
    setMoveSubOpen(false);
  }

  function closeMenu() {
    setMenuOpen(false);
    setMoveSubOpen(false);
    setTagsSubOpen(false);
  }

  return (
    <article className="group relative overflow-hidden rounded-xl border border-border bg-surface-raised transition-all hover:shadow-xl hover:border-primary/30">
      <Link
        to={`/board/${diagram.id}`}
        state={returnState}
        aria-label={diagram.title || "Untitled"}
        className="block overflow-hidden"
      >
        <div className="aspect-video relative bg-surface overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent opacity-40 transition-opacity group-hover:opacity-60" />
          {diagram.thumbnail ? (
            <img src={diagram.thumbnail} alt="" className="h-full w-full object-contain" />
          ) : (
            <div className="absolute inset-4 flex items-center justify-center rounded-lg border-2 border-dashed border-border">
              <svg
                width="40"
                height="40"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-text-muted/40"
              >
                <rect x="3" y="3" width="7" height="7" />
                <rect x="14" y="3" width="7" height="7" />
                <rect x="3" y="14" width="7" height="7" />
                <rect x="14" y="14" width="7" height="7" />
              </svg>
            </div>
          )}
        </div>
      </Link>

      {/* Three-dot more button — top-right on hover */}
      <div className="absolute right-2 top-2 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:opacity-100">
        <button
          ref={menuBtnRef}
          onClick={toggleMenu}
          className="flex h-7 w-7 items-center justify-center rounded-lg bg-surface-dark/80 text-white shadow-md transition hover:bg-surface-dark"
          title="More actions"
          type="button"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="5" r="1" />
            <circle cx="12" cy="12" r="1" />
            <circle cx="12" cy="19" r="1" />
          </svg>
        </button>
      </div>

      {/* Three-dot dropdown menu */}
      {menuOpen && menuPos && (
        <>
          <button
            type="button"
            aria-label="Close menu"
            className="fixed inset-0 z-50 cursor-default"
            onClick={closeMenu}
          />
          <div
            className="fixed z-50 w-44 rounded-lg border border-border bg-surface-raised py-1 shadow-xl"
            style={{ top: menuPos.top, left: menuPos.left }}
          >
            {/* Rename */}
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
              type="button"
              onClick={() => {
                closeMenu();
                startRenaming();
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M17 3a2.83 2.83 0 114 4L7.5 20.5 2 22l1.5-5.5L17 3z" />
              </svg>
              Rename
            </button>

            {/* Tags — with sub-menu */}
            <div className="relative">
              <button
                className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                type="button"
                onClick={() => {
                  setTagsSubOpen(!tagsSubOpen);
                  setMoveSubOpen(false);
                }}
              >
                <span className="flex items-center gap-2">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 01-2.83 0L2 12V2h10l8.59 8.59a2 2 0 010 2.82z" />
                    <line x1="7" y1="7" x2="7.01" y2="7" />
                  </svg>
                  Tags
                </span>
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
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
              {tagsSubOpen && (
                <div className="absolute left-full top-0 ml-1 w-48 rounded-lg border border-border bg-surface-raised py-1 shadow-xl">
                  {allTags.map((tag) => {
                    const assigned = diagram.tags?.some((t) => t.id === tag.id);
                    return (
                      <button
                        key={tag.id}
                        onClick={() => onToggleTag(diagram.id, tag)}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                        type="button"
                      >
                        <span
                          className="flex h-3 w-3 shrink-0 rounded-full"
                          style={{ backgroundColor: tag.color }}
                        />
                        <span className="flex-1 truncate">{tag.name}</span>
                        {assigned && (
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="20 6 9 17 4 12" />
                          </svg>
                        )}
                      </button>
                    );
                  })}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!newTagName.trim()) return;
                      const tag = await onCreateTag(
                        newTagName.trim(),
                        TAG_COLORS[allTags.length % TAG_COLORS.length],
                      );
                      if (tag) {
                        onToggleTag(diagram.id, tag);
                        setNewTagName("");
                      }
                    }}
                    className="border-t border-border px-2 pt-1.5 pb-1"
                  >
                    <input
                      className="w-full rounded border border-border bg-surface px-2 py-1 text-xs text-text-primary placeholder:text-text-muted outline-none focus:border-primary"
                      placeholder="New tag..."
                      value={newTagName}
                      maxLength={50}
                      onChange={(e) => setNewTagName(e.target.value)}
                    />
                  </form>
                </div>
              )}
            </div>

            {/* Share */}
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
              type="button"
              onClick={() => {
                closeMenu();
                onShare(diagram.id);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="18" cy="5" r="3" />
                <circle cx="6" cy="12" r="3" />
                <circle cx="18" cy="19" r="3" />
                <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
              </svg>
              Share
            </button>

            {/* Embed */}
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
              type="button"
              onClick={() => {
                closeMenu();
                onEmbed(diagram.id);
              }}
            >
              <svg
                width="14"
                height="14"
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
              Embed
            </button>

            {/* Save as Template */}
            {onSaveAsTemplate && (
              <button
                className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                type="button"
                onClick={() => {
                  closeMenu();
                  onSaveAsTemplate(diagram.id, diagram.title);
                }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path d="M9 3v7l3-2 3 2V3" />
                </svg>
                Save as Template
              </button>
            )}

            {/* Move — with sub-menu */}
            <div className="relative">
              <button
                className="flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                type="button"
                onClick={toggleMove}
              >
                <span className="flex items-center gap-2">
                  <svg
                    width="14"
                    height="14"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z" />
                  </svg>
                  Move
                </span>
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
                  <polyline points="9 18 15 12 9 6" />
                </svg>
              </button>
              {moveSubOpen && (hasFolderSection || otherWorkspaces.length > 0) && (
                <div className="absolute left-full top-0 ml-1 w-48 rounded-lg border border-border bg-surface-raised py-1 shadow-xl max-h-64 overflow-y-auto">
                  {hasFolderSection && (
                    <>
                      <div className="px-3 py-1 text-xs font-bold uppercase tracking-wider text-text-muted">
                        Folders
                      </div>
                      {moveOptions.map((opt) => (
                        <button
                          key={opt.id ?? "unfiled"}
                          onClick={() => {
                            closeMenu();
                            onMove(diagram.id, opt.id);
                          }}
                          className="w-full px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                          type="button"
                        >
                          {opt.name}
                        </button>
                      ))}
                      {ownFolders === "loading" && (
                        <p className="px-3 py-1.5 text-sm text-text-muted">Loading...</p>
                      )}
                      {ownFolders === "failed" && (
                        <p className="px-3 py-1.5 text-sm text-error">
                          Could not load the folders.
                        </p>
                      )}
                    </>
                  )}
                  {otherWorkspaces.length > 0 && (
                    <>
                      <div
                        className={`px-3 py-1 text-xs font-bold uppercase tracking-wider text-text-muted${hasFolderSection ? " mt-1 border-t border-border pt-2" : ""}`}
                      >
                        Workspaces
                      </div>
                      {otherWorkspaces.map((ws) => (
                        <button
                          key={ws.id}
                          onClick={() => {
                            closeMenu();
                            onMove(diagram.id, null, ws.id);
                          }}
                          className="w-full px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
                          type="button"
                        >
                          {ws.isPersonal ? "Personal" : ws.name}
                        </button>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Duplicate */}
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-text-secondary transition hover:bg-surface"
              type="button"
              onClick={() => {
                closeMenu();
                onDuplicate(diagram.id);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
              </svg>
              Duplicate
            </button>

            {/* Delete */}
            <button
              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm text-error transition hover:bg-error/10"
              type="button"
              onClick={() => {
                closeMenu();
                onDelete(diagram.id, diagram.title);
              }}
            >
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M3 6h18M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2" />
              </svg>
              Delete
            </button>
          </div>
        </>
      )}

      {/* Card footer */}
      <div className="flex items-start justify-between p-4">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <form onSubmit={handleSubmit} className="flex">
              <input
                className="w-full rounded border border-primary bg-surface px-1.5 py-0.5 text-sm font-semibold text-text-primary outline-none"
                value={renameValue}
                maxLength={200}
                onChange={(e) => setRenameValue(e.target.value)}
                onBlur={commitRename}
                onKeyDown={handleKeyDown}
                autoFocus
              />
            </form>
          ) : (
            <h2
              className="cursor-text truncate text-sm font-semibold text-text-primary"
              onDoubleClick={startRenaming}
              title="Double-click to rename"
            >
              {diagram.title || "Untitled"}
            </h2>
          )}
          {diagram.tags && diagram.tags.length > 0 && (
            <div className="mt-1">
              <TagBadges tags={diagram.tags} />
            </div>
          )}
          <div className="mt-1 flex items-center gap-2">
            {folder && <FolderMark folder={folder} size="card" />}
            <div className="min-w-0">
              {folder !== undefined && (
                <p className="truncate text-xs text-text-secondary">
                  {folder?.name ?? "No folder"}
                </p>
              )}
              <div className="flex items-center gap-1.5">
                {updatedLabel && <p className="text-xs text-text-secondary">{updatedLabel}</p>}
                {diagram.createdVia && diagram.createdVia !== "ui" && (
                  <span className="rounded-full bg-accent-violet/10 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-accent-violet">
                    {diagram.createdVia}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 pl-2">
          {/* Snapshot count badge */}
          {!!diagram.namedSnapshotCount && diagram.namedSnapshotCount > 0 && (
            <span
              className="flex items-center gap-0.5 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary"
              title={`${diagram.namedSnapshotCount} saved snapshot${diagram.namedSnapshotCount > 1 ? "s" : ""}`}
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
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
              {diagram.namedSnapshotCount}
            </span>
          )}
          {/* Star button */}
          <button
            onClick={() => onToggleStar(diagram.id, !diagram.starred)}
            className={`rounded p-0.5 transition ${diagram.starred ? "text-accent-yellow" : "text-text-muted hover:text-accent-yellow"}`}
            title={diagram.starred ? "Unstar" : "Star"}
            type="button"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill={diagram.starred ? "currentColor" : "none"}
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </button>
        </div>
      </div>
    </article>
  );
}
