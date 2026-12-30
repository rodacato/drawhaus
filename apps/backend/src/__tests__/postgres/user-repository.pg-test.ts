import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ForbiddenError, LastAdminError } from "../../domain/errors";
import { pool } from "../../infrastructure/db";
import { PgIntegrationSecretsRepository } from "../../infrastructure/persistence/pg-integration-secrets-repository";
import { PgWebhookRepository } from "../../infrastructure/persistence/pg-webhook-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
import { countRows, createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const users = new PgUserRepository();
const activeAdmins = () => countRows("users", "role = 'admin' AND disabled = false", []);

async function createAdmin(): Promise<string> {
  const id = await createUser("Admin");
  await users.adminUpdate(id, { role: "admin" });
  return id;
}

function refusals(results: PromiseSettledResult<unknown>[]) {
  return results.filter((r) => r.status === "rejected" && r.reason instanceof LastAdminError);
}

describe("PgUserRepository — the last active admin", () => {
  it("is not deleted, demoted or disabled while other users exist", async () => {
    const admin = await createAdmin();
    const disabledAdmin = await createAdmin();
    await users.adminUpdate(disabledAdmin, { disabled: true });

    await assert.rejects(users.delete(admin), LastAdminError);
    await assert.rejects(users.adminUpdate(admin, { role: "user" }), LastAdminError);
    await assert.rejects(users.adminUpdate(admin, { disabled: true }), LastAdminError);

    assert.equal(await activeAdmins(), 1);
  });

  it("is deleted when they are the only user", async () => {
    const admin = await createAdmin();

    await users.delete(admin);

    assert.equal(await users.count(), 0);
  });

  it("stays when two admins delete their accounts at the same time", async () => {
    const [a, b] = [await createAdmin(), await createAdmin()];
    await createUser();

    const results = await Promise.allSettled([users.delete(a), users.delete(b)]);

    assert.equal(refusals(results).length, 1);
    assert.equal(await activeAdmins(), 1);
  });

  it("stays when two admins demote each other at the same time", async () => {
    const [a, b] = [await createAdmin(), await createAdmin()];

    const results = await Promise.allSettled([
      users.adminUpdate(a, { role: "user" }),
      users.adminUpdate(b, { disabled: true }),
    ]);

    assert.equal(refusals(results).length, 1);
    assert.equal(await activeAdmins(), 1);
  });

  it("does not stop a change to a regular user", async () => {
    await createAdmin();
    const user = await createUser();

    assert.equal((await users.adminUpdate(user, { disabled: true }))?.disabled, true);
    await users.delete(user);

    assert.equal(await users.count(), 1);
  });
});

describe("PgUserRepository — the first user", () => {
  const signUp = (email: string) => users.createFirst({ email, name: "X", passwordHash: "x" });

  it("is only one of many at the same moment, and an admin", async () => {
    const created = await Promise.all(["a", "b", "c", "d"].map((n) => signUp(`${n}@x.test`)));

    assert.equal(created.filter(Boolean).length, 1);
    assert.equal(await users.count(), 1);
    assert.equal(await activeAdmins(), 1);
  });

  it("never leaves an instance with users and without an admin", async () => {
    for (let round = 0; round < 10; round += 1) {
      const admin = await createAdmin();
      const next = users.createNext({ email: `n${round}@x.test`, name: "N", passwordHash: "x" });

      await Promise.allSettled([users.delete(admin), next]);

      if (await users.count()) assert.equal(await activeAdmins(), 1);
      await pool.query("TRUNCATE users CASCADE");
    }
  });

  it("creates nobody who is not the first in an empty instance", async () => {
    assert.equal(await users.createNext({ email: "a@x.test", name: "A", passwordHash: "x" }), null);
    assert.equal(await users.count(), 0);
  });

  it("gets no key or webhook from a request of the last person that arrives late", async () => {
    const secrets = new PgIntegrationSecretsRepository("a".repeat(64));
    const webhooks = new PgWebhookRepository("a".repeat(64));
    const hook = { url: "https://x.test", secret: "s", events: ["diagram.created" as const] };
    const admin = await createAdmin();

    await Promise.allSettled([
      users.delete(admin),
      ...Array.from({ length: 5 }, () => secrets.set("RESEND_API_KEY", "old", admin)),
      ...Array.from({ length: 5 }, () => webhooks.create(hook, admin)),
    ]);

    assert.equal(await users.count(), 0);
    assert.equal(await countRows("integration_secrets", "true", []), 0);
    assert.equal(await countRows("webhooks", "true", []), 0);

    // Somebody new signs up before the late request gets its turn.
    await signUp("new@x.test");
    await assert.rejects(secrets.set("RESEND_API_KEY", "old", admin), ForbiddenError);
    await assert.rejects(webhooks.create(hook, admin), ForbiddenError);
  });

  it("finds no keys or webhooks of the last person who left", async () => {
    const admin = await createAdmin();
    const other = await createUser();
    await pool.query(
      "INSERT INTO integration_secrets (key, encrypted_value, iv, auth_tag) VALUES ('RESEND_API_KEY', 'x', 'x', 'x')",
    );
    await pool.query(
      "INSERT INTO webhooks (url, events, encrypted_secret, secret_iv, secret_auth_tag) VALUES ('https://x.test', '{diagram.created}', 'x', 'x', 'x')",
    );

    assert.equal((await users.delete(other)).emptied, false);
    assert.equal(await countRows("integration_secrets", "true", []), 1);

    assert.equal((await users.delete(admin)).emptied, true);
    assert.equal(await countRows("integration_secrets", "true", []), 0);
    assert.equal(await countRows("webhooks", "true", []), 0);
  });
});
