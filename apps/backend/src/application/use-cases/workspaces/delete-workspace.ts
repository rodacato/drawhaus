import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import { NotFoundError, ForbiddenError } from "../../../domain/errors";
import { revokeLostAccess } from "../../helpers/revoke-lost-access";

export class DeleteWorkspaceUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async execute(workspaceId: string, userId: string) {
    const workspace = await this.workspaces.findById(workspaceId);
    if (!workspace) throw new NotFoundError("Workspace");
    if (workspace.isPersonal) throw new ForbiddenError();
    if (workspace.ownerId !== userId) throw new ForbiddenError();

    const lost = await this.workspaces.delete(workspaceId, userId, { moveContent: true });
    revokeLostAccess(this.notifier, lost);
  }
}
