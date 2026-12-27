import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ConflictError } from "../../domain/errors";
import { PgTagRepository } from "../../infrastructure/persistence/pg-tag-repository";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const tags = new PgTagRepository();

describe("PgTagRepository", () => {
  it("refuses a second tag with the same name, for the same person only", async () => {
    const [ana, luis] = [await createUser("Ana"), await createUser("Luis")];
    await tags.create(ana, "urgent", "#000000");

    await assert.rejects(tags.create(ana, "urgent", "#ffffff"), ConflictError);
    await tags.create(luis, "urgent", "#000000");

    assert.equal((await tags.list(ana)).length, 1);
  });

  it("refuses to rename a tag to a name in use, and lets it keep its own", async () => {
    const ana = await createUser("Ana");
    await tags.create(ana, "urgent", "#000000");
    const later = await tags.create(ana, "later", "#000000");

    await assert.rejects(tags.update(later.id, ana, { name: "urgent" }), ConflictError);
    const kept = await tags.update(later.id, ana, { name: "later", color: "#ffffff" });

    assert.deepEqual([kept.name, kept.color], ["later", "#ffffff"]);
  });
});
