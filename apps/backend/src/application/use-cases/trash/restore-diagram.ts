import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { WebhookDispatcher } from "../../../domain/ports/webhook-dispatcher";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { NotFoundError } from "../../../domain/errors";
import { requireDeleteAccess } from "../../helpers/require-delete-access";
import { diagramEventData } from "../../helpers/webhook-payloads";

export class RestoreDiagramUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly webhooks?: WebhookDispatcher,
  ) {}

  async execute(diagramId: string, userId: string): Promise<void> {
    const diagram = await this.diagrams.findTrashed(diagramId);
    if (!diagram) throw new NotFoundError("Diagram");
    await requireDeleteAccess(this.workspaces, diagram, userId);

    await this.diagrams.restore(diagramId);
    this.webhooks?.dispatch({
      event: "diagram.updated",
      actorId: userId,
      data: diagramEventData(diagram),
    });
  }
}
