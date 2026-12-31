import type { Tag } from "@/api/tags";
import type { Folder as MarkedFolder } from "@/api/folders";
import { DiagramCard } from "@/components/DiagramCard";
import { DiagramListRow } from "@/components/DiagramListRow";
import type { Diagram } from "@/components/shared/DiagramTypes";

type Folder = { id: string; name: string };
type WorkspaceOption = { id: string; name: string; isPersonal: boolean };

export type DiagramActions = {
  onMove: (diagramId: string, folderId: string | null, workspaceId?: string) => void;
  onDelete: (diagramId: string, title: string) => void;
  onDuplicate: (diagramId: string) => void;
  onToggleStar: (diagramId: string, starred: boolean) => void;
  onShare: (diagramId: string) => void;
  onEmbed: (diagramId: string) => void;
  onRename: (diagramId: string, title: string) => void;
  onToggleTag: (diagramId: string, tag: Tag) => void;
  onCreateTag: (name: string, color: string) => Promise<Tag | null>;
  onDeleteTag: (tagId: string) => void;
  onSaveAsTemplate?: (diagramId: string, title: string) => void;
};

type DiagramGridProps = DiagramActions & {
  diagrams: Diagram[];
  folders: Folder[];
  allTags: Tag[];
  viewMode: "grid" | "list";
  /** With it, each board says which folder it is from. */
  everyFolder?: MarkedFolder[] | null;
  appendToGrid?: React.ReactNode;
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
};

export function DiagramGrid({
  diagrams,
  folders,
  allTags,
  viewMode,
  everyFolder,
  appendToGrid,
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
  onDeleteTag,
  onSaveAsTemplate,
}: DiagramGridProps) {
  const folderOf = (diagram: Diagram) => {
    if (!everyFolder) return undefined;
    if (!diagram.folderId) return null;
    return everyFolder.find((folder) => folder.id === diagram.folderId);
  };

  if (viewMode === "list") {
    return (
      <div className="divide-y divide-border rounded-lg border border-border bg-surface-raised">
        {diagrams.map((diagram) => (
          <DiagramListRow
            key={diagram.id}
            diagram={diagram}
            folder={folderOf(diagram)}
            onRename={onRename}
            onToggleStar={onToggleStar}
            onShare={onShare}
            onEmbed={onEmbed}
            onDuplicate={onDuplicate}
            onDelete={onDelete}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
      {diagrams.map((diagram) => (
        <DiagramCard
          key={diagram.id}
          diagram={diagram}
          folder={folderOf(diagram)}
          folders={folders}
          allTags={allTags}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          onMove={onMove}
          onDelete={onDelete}
          onDuplicate={onDuplicate}
          onToggleStar={onToggleStar}
          onShare={(id) => onShare(id)}
          onEmbed={onEmbed}
          onRename={onRename}
          onToggleTag={onToggleTag}
          onCreateTag={onCreateTag}
          onDeleteTag={onDeleteTag}
          onSaveAsTemplate={onSaveAsTemplate}
        />
      ))}
      {appendToGrid}
    </div>
  );
}
