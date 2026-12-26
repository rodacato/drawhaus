import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgLibraryRepository } from "../../infrastructure/persistence/pg-library-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
import { countRows, createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const libraries = new PgLibraryRepository();

describe("PgLibraryRepository", () => {
  it("keeps one library for each person, and it goes with them", async () => {
    const [ana, luis] = [await createUser("Ana"), await createUser("Luis")];
    const item = { id: "1", elements: [{ type: "rectangle" }] };

    assert.deepEqual(await libraries.find(ana), []);
    await libraries.replace(ana, [item]);
    await libraries.replace(ana, [item, { ...item, id: "2" }]);

    assert.deepEqual(await libraries.find(ana), [item, { ...item, id: "2" }]);
    assert.deepEqual(await libraries.find(luis), []);

    await new PgUserRepository().delete(ana);
    assert.equal(await countRows("user_libraries"), 0);
  });
});
