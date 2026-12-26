import type { Diagram } from "../../../domain/entities/diagram";
import { NotFoundError } from "../../../domain/errors";
import type { BoardChanges, DiagramDrawer } from "../../../domain/ports/diagram-drawer";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { SnapshotRepository } from "../../../domain/ports/snapshot-repository";
import type { RecentEdits } from "../../helpers/recent-edits";
import { requireEditAccess } from "../../helpers/require-access";
import { purgeOldSnapshots } from "../snapshots/create-snapshot";
import type { UpdateDiagramUseCase } from "./update-diagram";

type EditInput = {
  userId: string;
  workspaceId: string;
  diagramId: string;
  changes: BoardChanges;
};

/** Changes a part of a diagram, and leaves the rest where it is. */
export class EditDiagramUseCase {
  constructor(
    private readonly drawer: DiagramDrawer,
    private readonly diagrams: DiagramRepository,
    private readonly update: UpdateDiagramUseCase,
    private readonly snapshots: SnapshotRepository,
    private readonly recentEdits: RecentEdits,
  ) {}

  async execute({ userId, workspaceId, diagramId, changes }: EditInput): Promise<{
    diagram: Diagram;
    done: string[];
    /** The elements that the edit added or changed. */
    touched: ReadonlySet<string>;
  }> {
    requireEditAccess(await this.diagrams.findAccessRole(diagramId, userId));
    const existing = await this.diagrams.findById(diagramId);
    if (existing?.workspaceId !== workspaceId) throw new NotFoundError("Diagram");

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
      { elements: edit },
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
