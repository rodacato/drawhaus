import type { WorkspaceRepository } from "../../../domain/ports/workspace-repository";
import type { WorkspaceInvitationRepository } from "../../../domain/ports/workspace-invitation-repository";
import type { SiteSettingsRepository } from "../../../domain/ports/site-settings-repository";
import { NotFoundError, ExpiredError, ForbiddenError } from "../../../domain/errors";

export class AcceptWorkspaceInviteUseCase {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly invitations: WorkspaceInvitationRepository,
    private readonly settings: SiteSettingsRepository,
  ) {}

  async execute(token: string, userId: string) {
    const invite = await this.invitations.findByToken(token);
    if (!invite) throw new NotFoundError("Invitation");
    if (invite.usedAt) throw new NotFoundError("Invitation");
    if (invite.expiresAt < new Date()) throw new ExpiredError("Invitation");

    const workspace = await this.workspaces.findById(invite.workspaceId);
    if (!workspace) throw new NotFoundError("Workspace");

    const currentRole = await this.workspaces.findMemberRole(invite.workspaceId, userId);
    if (!currentRole) {
      const { maxMembersPerWorkspace } = await this.settings.get();
      const count = await this.workspaces.countMembers(invite.workspaceId);
      if (count >= maxMembersPerWorkspace) throw new ForbiddenError();
    }

    const role = await this.invitations.accept(invite.id, userId);
    if (!role) {
      if (invite.expiresAt < new Date()) throw new ExpiredError("Invitation");
      throw new NotFoundError("Invitation");
    }

    return { workspace, role };
  }
}
