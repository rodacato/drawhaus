import type { WorkspaceInvitation } from "../entities/workspace-invitation";
import type { WorkspaceRole } from "../entities/workspace";

export interface WorkspaceInvitationRepository {
  /** Throws ForbiddenError when who invites is not an admin of the workspace any more. */
  create(data: {
    workspaceId: string;
    email: string;
    role: WorkspaceRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<WorkspaceInvitation>;
  findByToken(token: string): Promise<WorkspaceInvitation | null>;
  // All or nothing. It never lowers a role, and ends the other pending ones for the same email.
  /** Adds or raises the member, and returns their role. Null when it is used, expired or gone. */
  accept(id: string, userId: string): Promise<WorkspaceRole | null>;
}
