import type { Diagram } from "../../../domain/entities/diagram";
import { ForbiddenError } from "../../../domain/errors";
import type { DiagramDrawer, DiagramSource } from "../../../domain/ports/diagram-drawer";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { SnapshotRepository } from "../../../domain/ports/snapshot-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { requireEditAccess } from "../../helpers/require-access";
import { requireWorkspaceAccess } from "../../helpers/require-placement";
import { purgeOldSnapshots } from "../snapshots/create-snapshot";
import type { CreateDiagramUseCase } from "./create-diagram";
import type { UpdateDiagramUseCase } from "./update-diagram";

type DrawInput = {
  userId: string;
  workspaceId: string;
  diagramId?: string;
  title?: string;
  source: DiagramSource;
  createdVia: string;
};

/** Draws what the caller describes, in a new diagram or in place of the content of an existing one. */
export class DrawDiagramUseCase {
  constructor(
    private readonly drawer: DiagramDrawer,
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly create: CreateDiagramUseCase,
    private readonly update: UpdateDiagramUseCase,
    private readonly snapshots: SnapshotRepository,
  ) {}

  async execute({ diagramId, source, ...input }: DrawInput): Promise<Diagram> {
    if (!diagramId) {
      await requireWorkspaceAccess(this.workspaces, input);
      const elements = await this.drawer.draw(source, input.userId);
      return this.create.execute({
        ownerId: input.userId,
        workspaceId: input.workspaceId,
        title: input.title,
        elements,
        createdVia: input.createdVia,
      });
    }

    requireEditAccess(await this.diagrams.findAccessRole(diagramId, input.userId));
    const diagram = await this.diagrams.findById(diagramId);
    if (diagram?.workspaceId !== input.workspaceId) throw new ForbiddenError();

    const elements = await this.drawer.draw(source, input.userId);
    // Someone may have edited the board by hand.
    const updated = await this.update.execute(
      diagramId,
      input.userId,
      { title: input.title, elements },
      { keepPrevious: true, drawThumbnail: true },
    );
    purgeOldSnapshots(this.snapshots, diagramId);
    return updated;
  }
}
