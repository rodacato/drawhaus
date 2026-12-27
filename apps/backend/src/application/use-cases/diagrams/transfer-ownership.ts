import type { DiagramRepository } from "../../../domain/ports/diagram-repository";
import type { UserRepository } from "../../../domain/ports/user-repository";
import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { AuditLogger } from "../../../domain/ports/audit-logger";
import type { RealtimeNotifier } from "../../../domain/ports/realtime-notifier";
import { NotFoundError, ForbiddenError } from "../../../domain/errors";
import { revokeLostAccess } from "../../helpers/revoke-lost-access";

export class TransferDiagramOwnershipUseCase {
  constructor(
    private readonly diagrams: DiagramRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly users: UserRepository,
    private readonly audit: AuditLogger,
    private readonly notifier: RealtimeNotifier,
  ) {}

  async execute(diagramIds: string[], actorId: string, newOwnerId: string) {
    if (newOwnerId === actorId) throw new ForbiddenError();

    const newOwner = await this.users.findById(newOwnerId);
    if (!newOwner || newOwner.disabled) throw new NotFoundError("User");

    for (const id of diagramIds) {
      const diagram = await this.diagrams.findById(id);
      if (!diagram) throw new NotFoundError("Diagram");
      if (diagram.ownerId !== actorId) throw new ForbiddenError();

      // If diagram belongs to a workspace, new owner must be a member
      if (diagram.workspaceId) {
        const role = await this.workspaces.findMemberRole(diagram.workspaceId, newOwnerId);
        if (!role) throw new ForbiddenError();
      }
    }

    const lost = await this.diagrams.transferBulkOwnership(diagramIds, actorId, newOwnerId);
    revokeLostAccess(this.notifier, lost);

    this.audit.log({
      actor: actorId,
      action: "diagram.transfer_ownership",
      target: newOwnerId,
      meta: { diagramIds },
    });
  }
}
