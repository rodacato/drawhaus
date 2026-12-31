import { it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NotFoundError } from "../../domain/errors";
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

it("a move to a folder that was just deleted saves nothing of the update", async () => {
  const ownerId = await createUser();
  const workspaceId = await createWorkspace(ownerId);
  const { id } = await diagrams.create({
    title: "D",
    ownerId,
    workspaceId,
    elements: [{ id: "a" }],
  });
  const gone = crypto.randomUUID();

  for (const change of [{ elements: [{ id: "b" }] }, { title: "Other" }]) {
    await assert.rejects(diagrams.update(id, { ...change, folderId: gone }), NotFoundError);
  }

  const kept = await diagrams.findById(id);
  assert.deepEqual([kept?.title, kept?.elements], ["D", [{ id: "a" }]]);
});
