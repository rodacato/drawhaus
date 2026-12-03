import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgWorkspaceRepository } from "../../infrastructure/persistence/pg-workspace-repository";
import { addWorkspaceMember, createUser, createWorkspace } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const workspaces = new PgWorkspaceRepository();

describe("PgWorkspaceRepository.findOwnedSharedWorkspaces", () => {
  it("returns owned non-personal workspaces with another member, and nothing else", async () => {
    const ownerId = await createUser("Owner");
    const teammateId = await createUser("Teammate");

    const sharedId = await createWorkspace(ownerId, "Shared");
    await addWorkspaceMember(sharedId, teammateId, "editor");
    await createWorkspace(ownerId, "Solo");
    const personal = await workspaces.create({ name: "Personal", ownerId, isPersonal: true });
    await addWorkspaceMember(personal.id, teammateId, "viewer");
    const foreignId = await createWorkspace(teammateId, "Theirs");
    await addWorkspaceMember(foreignId, ownerId, "editor");

    const result = await workspaces.findOwnedSharedWorkspaces(ownerId);

    assert.deepEqual(
      result.map((w) => ({ id: w.id, name: w.name, ownerId: w.ownerId })),
      [{ id: sharedId, name: "Shared", ownerId }],
    );
  });
});
