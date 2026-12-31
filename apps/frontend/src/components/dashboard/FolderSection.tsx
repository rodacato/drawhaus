import type { Folder } from "@/api/folders";
import type { Tag } from "@/api/tags";
import { FolderMark } from "@/components/FolderMark";
import { DiagramGrid, type DiagramActions } from "./DiagramGrid";
import { NewDiagramCard } from "./NewDiagramCard";
import type { Diagram } from "@/components/shared/DiagramTypes";

type WorkspaceOption = { id: string; name: string; isPersonal: boolean };

type FolderSectionProps = DiagramActions & {
  title: string;
  folder?: Folder;
  diagrams: Diagram[];
  folders: Folder[];
  allTags: Tag[];
  viewMode: "grid" | "list";
  actionPending: boolean;
  onCreateDiagram: () => void;
  onDeleteFolder?: () => void;
  onEditFolder?: () => void;
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
};

export function FolderSection({
  title,
  folder,
  diagrams,
  folders,
  allTags,
  viewMode,
  actionPending,
  onCreateDiagram,
  onDeleteFolder,
  onEditFolder,
  workspaces,
  activeWorkspaceId,
  ...actions
}: FolderSectionProps) {
  const newCard = <NewDiagramCard onClick={onCreateDiagram} disabled={actionPending} />;

  return (
    <div className="mb-10">
      <div className="group mb-4 flex items-center gap-3 border-b border-border pb-2">
        {folder && <FolderMark folder={folder} size="header" />}
        <h3 className="min-w-0 truncate font-semibold text-text-primary">{title}</h3>
        {onEditFolder && (
          <button
            onClick={onEditFolder}
            className="shrink-0 rounded p-1 text-text-muted transition hover:bg-primary/10 hover:text-primary"
            aria-label={`Edit ${title}`}
            title="Edit folder"
            type="button"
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
          </button>
        )}
        <span className="flex-1" />
        <button
          onClick={onCreateDiagram}
          disabled={actionPending}
          className="shrink-0 rounded p-1 text-text-muted transition hover:bg-primary/10 hover:text-primary"
          title={`New diagram in ${title}`}
          type="button"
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
            <line x1="12" y1="5" x2="12" y2="19" />
            <line x1="5" y1="12" x2="19" y2="12" />
          </svg>
        </button>
        {onDeleteFolder && (
          <button
            onClick={onDeleteFolder}
            className="shrink-0 rounded p-1 text-text-muted transition hover:bg-error/10 hover:text-error"
            title="Delete folder"
            type="button"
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
              <polyline points="3 6 5 6 21 6" />
              <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
            </svg>
          </button>
        )}
      </div>
      {diagrams.length === 0 ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {newCard}
        </div>
      ) : (
        <DiagramGrid
          diagrams={diagrams}
          folders={folders}
          allTags={allTags}
          viewMode={viewMode}
          appendToGrid={newCard}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          {...actions}
        />
      )}
    </div>
  );
}
