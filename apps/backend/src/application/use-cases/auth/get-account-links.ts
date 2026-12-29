import type { UserRepository } from "../../../domain/ports/user-repository";
import type { PasswordResetRepository } from "../../../domain/ports/password-reset-repository";
import type { InvitationRepository } from "../../../domain/ports/invitation-repository";
import type { WorkspaceInvitationRepository } from "../../../domain/ports/workspace-invitation-repository";
import { createResetToken } from "../../helpers/create-reset-token";

export type AccountLink = { kind: "password reset" | "invitation" | "workspace"; path: string };

/** The links that an email would carry, for whoever runs an instance that cannot send any. */
export class GetAccountLinksUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly resetTokens: PasswordResetRepository,
    private readonly invitations: InvitationRepository,
    private readonly workspaceInvitations: WorkspaceInvitationRepository,
  ) {}

  async execute(rawEmail: string): Promise<AccountLink[]> {
    const email = rawEmail.trim().toLowerCase();
    const links: AccountLink[] = [];

    const user = await this.users.findByEmail(email);
    if (user) {
      const token = await createResetToken(this.resetTokens, user.id);
      links.push({ kind: "password reset", path: `/reset-password/${token}` });
    } else {
      const invitation = (await this.invitations.listPending()).find(
        (i) => i.email.toLowerCase() === email && i.expiresAt.getTime() > Date.now(),
      );
      if (invitation) links.push({ kind: "invitation", path: `/invite/${invitation.token}` });
    }

    for (const invitation of await this.workspaceInvitations.listUsable(email)) {
      links.push({ kind: "workspace", path: `/workspace-invite/${invitation.token}` });
    }
    return links;
  }
}
