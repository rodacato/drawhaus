import type { Tag } from "@/api/tags";
import type { Folder as MarkedFolder } from "@/api/folders";
import type { DiagramActions } from "./DiagramGrid";
import { DiagramGrid } from "./DiagramGrid";
import { ui } from "@/lib/ui";
import type { Diagram } from "@/components/shared/DiagramTypes";

type Folder = { id: string; name: string };

type WorkspaceOption = { id: string; name: string; isPersonal: boolean };

type GeneralViewProps = DiagramActions & {
  diagrams: Diagram[];
  folders: Folder[];
  allTags: Tag[];
  viewMode: "grid" | "list";
  emptyMessage: string;
  onClearSearch?: () => void;
  everyFolder?: MarkedFolder[] | null;
  workspaces?: WorkspaceOption[];
  activeWorkspaceId?: string | null;
};

export function GeneralView({
  diagrams,
  folders,
  allTags,
  viewMode,
  emptyMessage,
  onClearSearch,
  everyFolder,
  workspaces,
  activeWorkspaceId,
  ...actions
}: GeneralViewProps) {
  if (diagrams.length === 0) {
    return (
      <div className={ui.empty}>
        <p>{emptyMessage}</p>
        {onClearSearch && (
          <button
            type="button"
            onClick={onClearSearch}
            className={`${ui.btn} ${ui.btnSecondary} mt-4`}
          >
            Clear search
          </button>
        )}
      </div>
    );
  }

  return (
    <DiagramGrid
      diagrams={diagrams}
      folders={folders}
      allTags={allTags}
      viewMode={viewMode}
      everyFolder={everyFolder}
      workspaces={workspaces}
      activeWorkspaceId={activeWorkspaceId}
      {...actions}
    />
  );
}
