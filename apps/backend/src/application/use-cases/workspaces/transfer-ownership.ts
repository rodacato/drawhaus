import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { AuditLogger } from "../../../domain/ports/audit-logger";
import { NotFoundError, ForbiddenError } from "../../../domain/errors";

export class TransferWorkspaceOwnershipUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly audit: AuditLogger,
  ) {}

  async execute(
    workspaceId: string,
    actorId: string,
    newOwnerId: string,
    transferResources = false,
  ) {
    const workspace = await this.workspaces.findById(workspaceId);
    if (!workspace) throw new NotFoundError("Workspace");
    if (workspace.isPersonal) throw new ForbiddenError();
    if (workspace.ownerId !== actorId) throw new ForbiddenError();
    if (newOwnerId === actorId) throw new ForbiddenError();

    // New owner must be an admin of the workspace
    const newOwnerRole = await this.workspaces.findMemberRole(workspaceId, newOwnerId);
    if (newOwnerRole !== "admin") throw new ForbiddenError();

    const counts = await this.workspaces.transferOwnership(workspaceId, actorId, newOwnerId, {
      withContent: transferResources,
    });

    this.audit.log({
      actor: actorId,
      action: "workspace.transfer_ownership",
      target: newOwnerId,
      meta: { workspaceId, transferResources, ...counts },
    });

    return counts;
  }
}
