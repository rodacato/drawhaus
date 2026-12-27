import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { LastAdminError } from "../../domain/errors";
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
