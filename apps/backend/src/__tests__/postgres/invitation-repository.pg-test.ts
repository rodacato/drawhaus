import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgInvitationRepository } from "../../infrastructure/persistence/pg-invitation-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
import { countRows } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const users = new PgUserRepository();
const invitations = new PgInvitationRepository();
const account = { name: "Ada", passwordHash: "x" };

async function firstAdmin(email = "owner@x.test") {
  const admin = await users.createFirst({ email, name: "Owner", passwordHash: "x" });
  assert.ok(admin);
  return admin.id;
}

const invite = (invitedBy: string, expiresAt = new Date(Date.now() + 60_000)) =>
  invitations.create({ email: "ada@x.test", role: "admin", token: "t", invitedBy, expiresAt });

describe("PgInvitationRepository.accept", () => {
  it("creates one account, with the email and role of the invitation", async () => {
    const { id } = await invite(await firstAdmin());

    const accepted = await Promise.all([1, 2, 3].map(() => invitations.accept(id, account)));

    const [user, ...others] = accepted.filter(Boolean);
    assert.deepEqual([user?.email, user?.role, others.length], ["ada@x.test", "admin", 0]);
    assert.ok((await invitations.findByToken("t"))?.usedAt);
  });

  it("creates nobody with an expired invitation", async () => {
    const { id } = await invite(await firstAdmin(), new Date(Date.now() - 1000));

    assert.equal(await invitations.accept(id, account), null);
    assert.equal(await users.count(), 1);
  });

  it("creates nobody in the instance of the next owner", async () => {
    const owner = await firstAdmin();
    const { id } = await invite(owner);
    await users.delete(owner);
    await firstAdmin("next@x.test");

    assert.equal(await invitations.accept(id, account), null);
    assert.equal(await users.count(), 1);
  });

  it("keeps the invitation when the account cannot be created", async () => {
    const { id } = await invite(await firstAdmin());
    await users.create({ email: "ada@x.test", name: "Other", passwordHash: "x" });

    await assert.rejects(invitations.accept(id, account));

    assert.equal(await countRows("invitations", "used_at IS NULL"), 1);
  });
});
