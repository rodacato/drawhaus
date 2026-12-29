import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { GetAccountLinksUseCase } from "../../../application/use-cases/auth/get-account-links";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemoryPasswordResetRepository } from "../../fakes/in-memory-password-reset-repository";
import { InMemoryInvitationRepository } from "../../fakes/in-memory-invitation-repository";
import { InMemoryWorkspaceInvitationRepository } from "../../fakes/in-memory-workspace-invitation-repository";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";

const later = () => new Date(Date.now() + 3600_000);
const before = () => new Date(Date.now() - 1000);

function setup() {
  const users = new InMemoryUserRepository();
  const resetTokens = new InMemoryPasswordResetRepository();
  const invitations = new InMemoryInvitationRepository(users);
  const workspaceInvitations = new InMemoryWorkspaceInvitationRepository(
    new InMemoryWorkspaceRepository(),
  );
  const useCase = new GetAccountLinksUseCase(users, resetTokens, invitations, workspaceInvitations);
  return { users, resetTokens, invitations, workspaceInvitations, useCase };
}

describe("GetAccountLinksUseCase", () => {
  it("makes a reset link that works for an account, whatever the case of the email", async () => {
    const { users, resetTokens, useCase } = setup();
    const ada = await users.create({ email: "ada@example.com", name: "Ada", passwordHash: "x" });

    const links = await useCase.execute(" Ada@Example.com ");

    const [reset] = resetTokens.store;
    assert.deepEqual(links, [{ kind: "password reset", path: `/reset-password/${reset.token}` }]);
    assert.equal(reset.userId, ada.id);
    assert.ok(reset.expiresAt > new Date());
  });

  it("gives the invitations that can still be used, and nothing for a stranger", async () => {
    const { invitations, workspaceInvitations, useCase } = setup();
    const guest = { email: "guest@example.com", invitedBy: "admin" };
    await invitations.create({ ...guest, role: "user", token: "old", expiresAt: before() });
    await invitations.create({ ...guest, role: "user", token: "good", expiresAt: later() });
    const inTeam = { ...guest, workspaceId: "team", role: "editor" as const };
    await workspaceInvitations.create({ ...inTeam, token: "ws-old", expiresAt: before() });
    await workspaceInvitations.create({ ...inTeam, token: "ws-good", expiresAt: later() });

    assert.deepEqual(await useCase.execute("guest@example.com"), [
      { kind: "invitation", path: "/invite/good" },
      { kind: "workspace", path: "/workspace-invite/ws-good" },
    ]);
    assert.deepEqual(await useCase.execute("stranger@example.com"), []);
  });
});
