import type { Folder } from "@/api/folders";
import type { Tag } from "@/api/tags";
import type { DiagramActions } from "./DiagramGrid";
import { FolderSection } from "./FolderSection";
import type { Diagram } from "@/components/shared/DiagramTypes";

type WorkspaceOption = { id: string; name: string; isPersonal: boolean };

type WorkspaceViewProps = DiagramActions & {
  diagrams: Diagram[];
  folders: Folder[];
  allTags: Tag[];
  viewMode: "grid" | "list";
  actionPending: boolean;
  onCreateDiagram: (folderId?: string) => void;
  onDeleteFolder: (id: string) => void;
  onEditFolder: (folder: Folder) => void;
  userId: string | undefined;
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
};

export function WorkspaceView({
  diagrams,
  folders,
  allTags,
  viewMode,
  actionPending,
  onCreateDiagram,
  onDeleteFolder,
  onEditFolder,
  userId,
  workspaces,
  activeWorkspaceId,
  ...actions
}: WorkspaceViewProps) {
  const unfiled = diagrams.filter((d) => !d.folderId);
  const sortedFolders = [...folders].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <>
      <FolderSection
        title="Uncategorized"
        diagrams={unfiled}
        folders={folders}
        allTags={allTags}
        viewMode={viewMode}
        actionPending={actionPending}
        onCreateDiagram={() => onCreateDiagram()}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        {...actions}
      />
      {sortedFolders.map((folder) => (
        <FolderSection
          key={folder.id}
          title={folder.name}
          folder={folder}
          diagrams={diagrams.filter((d) => d.folderId === folder.id)}
          folders={folders}
          allTags={allTags}
          viewMode={viewMode}
          actionPending={actionPending}
          onCreateDiagram={() => onCreateDiagram(folder.id)}
          onDeleteFolder={() => onDeleteFolder(folder.id)}
          onEditFolder={folder.ownerId === userId ? () => onEditFolder(folder) : undefined}
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          {...actions}
        />
      ))}
    </>
  );
}
