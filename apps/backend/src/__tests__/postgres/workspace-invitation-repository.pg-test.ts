import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgWorkspaceInvitationRepository } from "../../infrastructure/persistence/pg-workspace-invitation-repository";
import { countRows, createUser, createWorkspace } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const invitations = new PgWorkspaceInvitationRepository();

describe("PgWorkspaceInvitationRepository.accept", () => {
  it("claims an invitation once and refuses a second claim", async () => {
    const ownerId = await createUser();
    const workspaceId = await createWorkspace(ownerId);
    const invite = await invitations.create({
      workspaceId,
      email: "guest@test.local",
      role: "viewer",
      token: "claim-once-token",
      invitedBy: ownerId,
      expiresAt: new Date(Date.now() + 60_000),
    });

    const guests = [await createUser(), await createUser()];
    const claims = await Promise.all(guests.map((guest) => invitations.accept(invite.id, guest)));

    assert.deepEqual(new Set(claims), new Set([null, "viewer"]));
    assert.equal(await invitations.accept(invite.id, guests[0]), null);
    assert.equal(await countRows("workspace_members", "workspace_id = $1", [workspaceId]), 2);
  });
});

describe("PgWorkspaceInvitationRepository.listUsable", () => {
  it("lists the ones of an email that are not used or expired", async () => {
    const invitedBy = await createUser();
    const workspaceId = await createWorkspace(invitedBy);
    const invite = (token: string, email: string, expiresIn: number) =>
      invitations.create({
        workspaceId,
        email,
        role: "viewer",
        token,
        invitedBy,
        expiresAt: new Date(Date.now() + expiresIn),
      });
    await invite("good", "Guest@test.local", 60_000);
    await invite("expired", "guest@test.local", -60_000);
    await invite("of-other", "other@test.local", 60_000);

    const usable = await invitations.listUsable("guest@test.local");
    assert.deepEqual(
      usable.map((i) => i.token),
      ["good"],
    );

    await invitations.accept(usable[0].id, await createUser());
    assert.deepEqual(await invitations.listUsable("guest@test.local"), []);
  });
});
