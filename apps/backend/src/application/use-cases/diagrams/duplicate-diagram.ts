import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { BoardFileRepository } from "../../../domain/ports/board-file-repository";
import type { SceneRepository } from "../../../domain/ports/scene-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { Diagram } from "../../../domain/entities/diagram";
import { ForbiddenError, InvalidInputError, NotFoundError } from "../../../domain/errors";
import { requireAccess } from "../../helpers/require-access";
import { requirePlacement } from "../../helpers/require-placement";
import { withSceneContent } from "../../helpers/scene-content";
import type { CreateDiagramUseCase } from "./create-diagram";

type Placement = { workspaceId?: string; folderId?: string | null };

export class DuplicateDiagramUseCase {
  constructor(
    private readonly diagramRepo: DiagramRepository,
    private readonly scenes: SceneRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly folders: FolderRepository,
    private readonly files: BoardFileRepository,
    private readonly create: CreateDiagramUseCase,
  ) {}

  async execute(diagramId: string, userId: string): Promise<Diagram> {
    const original = await this.diagramRepo.findById(diagramId);
    if (!original) throw new NotFoundError("Diagram");
    const role = await this.diagramRepo.findAccessRole(diagramId, userId);
    requireAccess(role);
    const source = await withSceneContent(original, this.scenes);
    const placement = await this.resolvePlacement(original, userId);
    return this.create.execute(
      {
        title: `${original.title} (copy)`,
        ownerId: userId,
        ...placement,
        elements: source.elements,
        appState: source.appState,
        thumbnail: original.thumbnail,
      },
      async (copy) => {
        if (!(await this.files.copyUsed(diagramId, copy.id))) {
          throw new InvalidInputError("There is no room for the images of the copy");
        }
      },
    );
  }

  private async resolvePlacement(original: Diagram, userId: string): Promise<Placement> {
    const { workspaceId, folderId } = original;
    if (!workspaceId) return {};
    const repos = { workspaces: this.workspaces, folders: this.folders };
    const target = { userId, workspaceId };
    for (const candidate of [folderId, null]) {
      try {
        await requirePlacement(repos, target, candidate);
        return { workspaceId, folderId: candidate };
      } catch (err) {
        if (!(err instanceof ForbiddenError)) throw err;
      }
    }
    return {};
  }
}
