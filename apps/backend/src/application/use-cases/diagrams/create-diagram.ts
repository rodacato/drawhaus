import type { Diagram } from "../../../domain/entities/diagram";
import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { ThumbnailQueue } from "../../../domain/ports/thumbnail-queue";
import type { WebhookDispatcher } from "../../../domain/ports/webhook-dispatcher";
import { ensurePersonalWorkspace } from "../../helpers/personal-workspace";
import { requirePlacement } from "../../helpers/require-placement";
import { diagramEventData } from "../../helpers/webhook-payloads";

/** Every new diagram comes from here, so all get a workspace, a webhook event and a thumbnail. */
export class CreateDiagramUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly folders: FolderRepository,
    private readonly webhooks?: WebhookDispatcher,
    private readonly thumbnails?: ThumbnailQueue,
  ) {}

  /**
   * Without a workspace, it goes to the personal one of its owner. `complete` adds what the diagram
   * needs before anybody hears of it: when it fails, there is no diagram.
   */
  async execute(
    input: {
      ownerId: string;
      title?: string;
      workspaceId?: string | null;
      folderId?: string | null;
      elements?: unknown[];
      appState?: Record<string, unknown>;
      thumbnail?: string | null;
      createdVia?: string;
    },
    complete?: (diagram: Diagram) => Promise<void>,
  ): Promise<Diagram> {
    const workspaceId =
      input.workspaceId ?? (await ensurePersonalWorkspace(this.workspaces, input.ownerId)).id;
    await requirePlacement(
      { workspaces: this.workspaces, folders: this.folders },
      { userId: input.ownerId, workspaceId },
      input.folderId,
    );
    const diagram = await this.diagrams.create({
      ownerId: input.ownerId,
      title: input.title ?? "Untitled",
      workspaceId,
      folderId: input.folderId,
      elements: input.elements,
      appState: input.appState,
      thumbnail: input.thumbnail,
      createdVia: input.createdVia,
    });
    try {
      await complete?.(diagram);
    } catch (error) {
      await this.diagrams.delete(diagram.id);
      throw error;
    }

    this.webhooks?.dispatch({
      event: "diagram.created",
      actorId: input.ownerId,
      data: diagramEventData(diagram),
    });

    if (diagram.elements.length > 0 && !diagram.thumbnail) {
      this.thumbnails?.refresh(diagram.id, input.ownerId);
    }

    return diagram;
  }
}
