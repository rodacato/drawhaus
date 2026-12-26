import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { NotFoundError } from "../../../domain/errors";
import { requireDeleteAccess } from "../../helpers/require-delete-access";

/** Only for what is in the trash already, so nothing is lost in one step. */
export class DeleteForeverUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async execute(diagramId: string, userId: string): Promise<void> {
    const diagram = await this.diagrams.findTrashed(diagramId);
    if (!diagram) throw new NotFoundError("Diagram");
    await requireDeleteAccess(this.workspaces, diagram, userId);
    // Somebody may have restored it since.
    if (!(await this.diagrams.deleteTrashed(diagramId))) throw new NotFoundError("Diagram");
  }
}
