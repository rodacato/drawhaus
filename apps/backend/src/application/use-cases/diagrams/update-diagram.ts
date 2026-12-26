import type { ContentUpdate, DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { SceneRepository } from "../../../domain/ports/scene-repository";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import type { WebhookDispatcher } from "../../../domain/ports/webhook-dispatcher";
import { NotFoundError } from "../../../domain/errors";
import type { RecentEdits } from "../../helpers/recent-edits";
import { requireEditAccess } from "../../helpers/require-access";
import { applySceneContent } from "../../helpers/scene-content";
import { diagramEventData } from "../../helpers/webhook-payloads";

/** Mirrors what the repository treats as a content write; a title-only update never touches a scene (ADR-025). */
function replacesContent(data: ContentUpdate): boolean {
  return data.elements !== undefined || data.appState !== undefined;
}

export class UpdateDiagramUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly scenes: SceneRepository,
    private readonly notifier?: RealtimeNotifier,
    private readonly webhooks?: WebhookDispatcher,
    private readonly recentEdits?: RecentEdits,
  ) {}

  async execute(
    diagramId: string,
    userId: string,
    data: ContentUpdate,
    { keepPrevious = false }: { keepPrevious?: boolean } = {},
  ) {
    const role = await this.diagrams.findAccessRole(diagramId, userId);
    requireEditAccess(role);

    const updated = await this.diagrams.update(diagramId, data, {
      snapshotBy: keepPrevious ? userId : undefined,
    });
    if (!updated) throw new NotFoundError("Diagram");

    const [scene] = await this.scenes.findByDiagram(diagramId);
    if (scene && replacesContent(data)) {
      const edits = this.recentEdits?.leadingTo(diagramId, scene.revision);
      this.notifier?.sceneReplaced({
        diagramId,
        sceneId: scene.id,
        revision: scene.revision,
        elements: scene.elements,
        appState: scene.appState,
        ...(edits?.length && { edits }),
      });
    }

    this.webhooks?.dispatch({
      event: "diagram.updated",
      actorId: userId,
      data: diagramEventData(updated),
    });

    return applySceneContent(updated, scene);
  }
}
