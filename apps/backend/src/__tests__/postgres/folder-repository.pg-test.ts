import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { PgFolderRepository } from "../../infrastructure/persistence/pg-folder-repository";
import { createUser, createWorkspace } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const folders = new PgFolderRepository();

async function folderIn(name: string) {
  const ownerId = await createUser();
  const workspaceId = await createWorkspace(ownerId);
  return folders.create({ ownerId, workspaceId, name });
}

describe("the mark of a folder", () => {
  it("starts empty, and a change leaves what it does not name", async () => {
    const { id, color, letters, icon } = await folderIn("Mine");
    assert.deepEqual([color, letters, icon], [null, null, null]);

    await folders.update(id, { color: "#8b5cf6", letters: "MI", icon: "star" });
    await folders.update(id, { name: "Yours", icon: null });

    const saved = await folders.findById(id);
    assert.deepEqual(
      [saved?.name, saved?.color, saved?.letters, saved?.icon],
      ["Yours", "#8b5cf6", "MI", null],
    );
  });
});

describe("listing folders", () => {
  it("gives those of the workspaces that were asked for", async () => {
    const [a, b] = [await folderIn("B"), await folderIn("A")];
    await folderIn("Other");

    const listed = await folders.findByWorkspaces([a.workspaceId!, b.workspaceId!]);

    assert.deepEqual(
      listed.map((f) => f.name),
      ["A", "B"],
    );
    assert.deepEqual(await folders.findByWorkspaces([]), []);
  });
});
