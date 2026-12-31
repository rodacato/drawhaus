import { it } from "node:test";
import assert from "node:assert/strict";
import { PgApiKeyRepository } from "../../infrastructure/persistence/pg-api-key-repository";
import { createUser, createWorkspace } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const apiKeys = new PgApiKeyRepository();

it("a key keeps if it is read-only", async () => {
  const userId = await createUser();
  const workspaceId = await createWorkspace(userId);
  const key = { userId, workspaceId, name: "Panel", keyPrefix: "dhk_", expiresAt: null };

  await apiKeys.create({ ...key, keyHash: "reads", readOnly: true });
  await apiKeys.create({ ...key, keyHash: "writes", readOnly: false });

  assert.equal((await apiKeys.findByKeyHash("reads"))?.readOnly, true);
  assert.equal((await apiKeys.findByKeyHash("writes"))?.readOnly, false);
});
