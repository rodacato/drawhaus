import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { WebhookDispatcher } from "../../../domain/ports/webhook-dispatcher";
import { NotFoundError } from "../../../domain/errors";
import { requireDeleteAccess } from "../../helpers/require-delete-access";
import { diagramEventData } from "../../helpers/webhook-payloads";

/** Sends a diagram to the trash. */
export class DeleteDiagramUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly notifier: RealtimeNotifier,
    private readonly webhooks?: WebhookDispatcher,
  ) {}

  async execute(diagramId: string, userId: string) {
    const diagram = await this.diagrams.findById(diagramId);
    if (!diagram) throw new NotFoundError("Diagram");
    await requireDeleteAccess(this.workspaces, diagram, userId);

    await this.diagrams.trash(diagramId);
    this.notifier.accessRevoked({ kind: "diagram", diagramId });
    this.webhooks?.dispatch({
      event: "diagram.deleted",
      actorId: userId,
      data: diagramEventData(diagram),
    });
  }
}
