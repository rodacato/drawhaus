import { quoteText } from "@drawhaus/helpers";
import type { Diagram } from "../../../domain/entities/diagram";
import type { Folder } from "../../../domain/entities/folder";
import { ForbiddenError, NotFoundError } from "../../../domain/errors";
import type { BoardChanges, DiagramDrawer } from "../../../domain/ports/diagram-drawer";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { SnapshotRepository } from "../../../domain/ports/snapshot-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { RecentEdits } from "../../helpers/recent-edits";
import { requireEditAccess } from "../../helpers/require-access";
import { requireFolderByName } from "../../helpers/require-folder-by-name";
import { requireWorkspaceAccess } from "../../helpers/require-placement";
import { purgeOldSnapshots } from "../snapshots/create-snapshot";
import type { UpdateDiagramUseCase } from "./update-diagram";

type EditInput = {
  userId: string;
  workspaceId: string;
  diagramId: string;
  changes: BoardChanges;
  /** The name of a folder of the workspace, or null to take the diagram out of the one it is in. */
  folder?: string | null;
};

type Edited = {
  diagram: Diagram;
  done: string[];
  /** The elements that the edit added or changed. */
  touched: ReadonlySet<string>;
};

/** Changes a part of a diagram, and leaves the rest where it is. */
export class EditDiagramUseCase {
  constructor(
    private readonly drawer: DiagramDrawer,
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly folders: FolderRepository,
    private readonly update: UpdateDiagramUseCase,
    private readonly snapshots: SnapshotRepository,
    private readonly recentEdits: RecentEdits,
  ) {}

  async execute(input: EditInput): Promise<Edited> {
    const { userId, workspaceId, diagramId, changes, folder } = input;
    const role = requireEditAccess(await this.diagrams.findAccessRole(diagramId, userId));
    const existing = await this.diagrams.findById(diagramId);
    if (existing?.workspaceId !== workspaceId) throw new NotFoundError("Diagram");
    if (folder === undefined) return this.edit(input);

    // Before the edit, so that a folder that does not fit leaves the board as it was.
    if (role !== "owner") throw new ForbiddenError("Only the owner of a board can move it");
    const target = folder === null ? null : await this.findFolder(userId, workspaceId, folder);
    const folderId = target?.id ?? null;
    const changesBoard = Object.values(changes).some((list) => list?.length);
    const edited = changesBoard
      ? await this.edit(input, folderId)
      : {
          diagram: await this.update.execute(diagramId, userId, { folderId }),
          done: [],
          touched: new Set<string>(),
        };
    const moved = target
      ? `moved to the folder ${quoteText(target.name)}`
      : "moved out of its folder";
    return { ...edited, done: [...edited.done, moved] };
  }

  private async findFolder(userId: string, workspaceId: string, name: string): Promise<Folder> {
    await requireWorkspaceAccess(this.workspaces, { userId, workspaceId });
    return requireFolderByName(await this.folders.findByWorkspaces([workspaceId]), name);
  }

  private async edit(
    { userId, diagramId, changes }: EditInput,
    folderId?: string | null,
  ): Promise<Edited> {
    let done: string[] = [];
    let touched: ReadonlySet<string> = new Set();
    let baseRevision: number | null = null;
    const edit = (current: unknown[], revision: number | null) => {
      const edited = this.drawer.edit(current, changes);
      done = edited.done;
      touched = new Set([...Object.keys(edited.delta.patches), ...edited.delta.addedIds]);
      baseRevision = revision;
      if (revision !== null) {
        this.recentEdits.record(diagramId, { baseRevision: revision, ...edited.delta });
      }
      return edited.elements;
    };
    const written = this.update.execute(
      diagramId,
      userId,
      { elements: edit, folderId },
      { keepPrevious: true, drawThumbnail: true },
    );
    const diagram = await written.catch((error: unknown) => {
      if (baseRevision !== null) this.recentEdits.forget(diagramId, baseRevision);
      throw error;
    });
    purgeOldSnapshots(this.snapshots, diagramId);
    return { diagram, done, touched };
  }
}
