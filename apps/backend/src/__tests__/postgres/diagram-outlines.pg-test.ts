import { it } from "node:test";
import assert from "node:assert/strict";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { createUser, createWorkspace } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const diagrams = new PgDiagramRepository();

it("the outlines of a workspace leave out the trash and other workspaces, the newest first", async () => {
  const ownerId = await createUser();
  const workspaceId = await createWorkspace(ownerId);
  const other = await createWorkspace(ownerId);
  const add = (title: string, workspace = workspaceId) =>
    diagrams.create({ title, ownerId, workspaceId: workspace });
  const first = await add("First");
  await add("Second");
  await add("Elsewhere", other);
  await diagrams.trash((await add("Deleted")).id);
  await diagrams.update(first.id, { title: "First again" });

  const outlines = await diagrams.listOutlines(workspaceId);

  assert.deepEqual(
    outlines.map(({ title, folderId }) => [title, folderId]),
    [
      ["First again", null],
      ["Second", null],
    ],
  );
});
