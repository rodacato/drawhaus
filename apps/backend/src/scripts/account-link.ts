/**
 * Prints the links of an email address, for an instance that sends no emails: a new password reset
 * link, or the invitations that wait for an answer.
 *
 * Usage:
 *   npm run account:link --workspace=backend -- <email>
 */

import { config } from "../infrastructure/config";
import { GetAccountLinksUseCase } from "../application/use-cases/auth/get-account-links";
import { PgUserRepository } from "../infrastructure/persistence/pg-user-repository";
import { PgPasswordResetRepository } from "../infrastructure/persistence/pg-password-reset-repository";
import { PgInvitationRepository } from "../infrastructure/persistence/pg-invitation-repository";
import { PgWorkspaceInvitationRepository } from "../infrastructure/persistence/pg-workspace-invitation-repository";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Usage: npm run account:link --workspace=backend -- <email>");
    process.exit(1);
  }

  const links = await new GetAccountLinksUseCase(
    new PgUserRepository(),
    new PgPasswordResetRepository(),
    new PgInvitationRepository(),
    new PgWorkspaceInvitationRepository(),
  ).execute(email);

  if (links.length === 0) {
    console.error(`❌ ${email} has no account and no pending invitation`);
    process.exit(1);
  }
  for (const link of links) console.log(`${link.kind}: ${config.frontendUrl}${link.path}`);
  console.log("\nWhoever has a link can use it: send each one only to its owner.");
  process.exit(0);
}

main().catch((err) => {
  console.error("❌ Could not get the links:", err.message);
  process.exit(1);
});
