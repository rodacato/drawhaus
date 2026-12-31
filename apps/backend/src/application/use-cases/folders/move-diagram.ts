import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { FolderRepository } from "../../../domain/ports/folder-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import { NotFoundError, ForbiddenError } from "../../../domain/errors";
import { folderFitsTarget } from "../../../domain/policies/access-policy";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import { requireOwnerAccess } from "../../helpers/require-access";
import { revokeLostAccess } from "../../helpers/revoke-lost-access";

export class MoveDiagramUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly folders: FolderRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async execute(diagramId: string, userId: string, folderId: string | null, workspaceId?: string) {
    const role = await this.diagrams.findAccessRole(diagramId, userId);
    requireOwnerAccess(role);

    // If moving to a different workspace, update workspace and reset folder
    if (workspaceId !== undefined) {
      const workspace = await this.workspaces.findById(workspaceId);
      if (!workspace) throw new NotFoundError("Workspace");
      const memberRole = await this.workspaces.findMemberRole(workspaceId, userId);
      if (!memberRole) throw new ForbiddenError();
      const lost = await this.diagrams.moveToWorkspace(diagramId, userId, workspaceId);
      revokeLostAccess(this.notifier, lost);
      return;
    }

    await this.requireFittingFolder(diagramId, userId, folderId);
    await this.diagrams.moveTo(diagramId, folderId);
  }

  /** For who saves the move together with other changes. */
  async check(diagramId: string, userId: string, folderId: string | null): Promise<void> {
    requireOwnerAccess(await this.diagrams.findAccessRole(diagramId, userId));
    await this.requireFittingFolder(diagramId, userId, folderId);
  }

  private async requireFittingFolder(diagramId: string, userId: string, folderId: string | null) {
    if (folderId === null) return;
    const folder = await this.folders.findById(folderId);
    if (!folder) throw new NotFoundError("Folder");
    const diagram = await this.diagrams.findById(diagramId);
    if (!diagram) throw new NotFoundError("Diagram");
    if (!folderFitsTarget(folder, { userId, workspaceId: diagram.workspaceId })) {
      throw new ForbiddenError();
    }
  }
}
