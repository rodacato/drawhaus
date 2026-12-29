import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgPasswordResetRepository } from "../../infrastructure/persistence/pg-password-reset-repository";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const resets = new PgPasswordResetRepository();
const create = (userId: string, token: string) =>
  resets.create({ userId, token, expiresAt: new Date(Date.now() + 3600_000) });

describe("PgPasswordResetRepository.endAll", () => {
  it("ends every link of the account, and leaves the ones of others", async () => {
    const ada = await createUser("Ada");
    const bob = await createUser("Bob");
    const first = await create(ada, "first");
    const second = await create(ada, "second");
    await create(bob, "of-bob");

    const ended = await resets.endAll(ada);

    assert.deepEqual(new Set(ended), new Set([first.id, second.id]));

    assert.ok((await resets.findByToken("first"))?.usedAt);
    assert.ok((await resets.findByToken("second"))?.usedAt);
    assert.equal((await resets.findByToken("of-bob"))?.usedAt, null);
  });

  it("gives each link to only one of many at the same moment", async () => {
    const ada = await createUser("Ada");
    const links = await Promise.all(["a", "b", "c"].map((token) => create(ada, token)));

    const answers = await Promise.all(Array.from({ length: 6 }, () => resets.endAll(ada)));

    assert.equal(answers.flat().length, links.length);
    assert.deepEqual(new Set(answers.flat()), new Set(links.map((link) => link.id)));
  });
});
