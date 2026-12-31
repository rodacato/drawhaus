import { it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { NotFoundError } from "../../domain/errors";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { PgFolderRepository } from "../../infrastructure/persistence/pg-folder-repository";
import { PgSceneRepository } from "../../infrastructure/persistence/pg-scene-repository";
import { pool } from "../../infrastructure/db";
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

it("a move to a folder that was just deleted, or of another workspace, saves nothing of the update", async () => {
  const ownerId = await createUser();
  const workspaceId = await createWorkspace(ownerId);
  const { id } = await diagrams.create({
    title: "D",
    ownerId,
    workspaceId,
    elements: [{ id: "a" }],
  });
  const gone = crypto.randomUUID();
  const other = await createWorkspace(ownerId);
  const foreign = await new PgFolderRepository().create({ ownerId, workspaceId: other, name: "F" });

  for (const folderId of [gone, foreign.id]) {
    for (const change of [{ elements: [{ id: "b" }] }, { title: "Other" }, {}]) {
      await assert.rejects(diagrams.update(id, { ...change, folderId }), NotFoundError);
    }
  }

  const kept = await diagrams.findById(id);
  assert.deepEqual([kept?.title, kept?.folderId, kept?.elements], ["D", null, [{ id: "a" }]]);
});

it("a board that a person drew on counts as changed, and one that was only opened, or left without a change, does not", async () => {
  const ownerId = await createUser();
  const workspaceId = await createWorkspace(ownerId);
  const scenes = new PgSceneRepository();
  const old = async (title: string, days: number) => {
    const { id: diagramId } = await diagrams.create({ title, ownerId, workspaceId });
    const { id } = await scenes.create({
      diagramId,
      name: "Scene 1",
      sortOrder: 0,
      elements: [],
      appState: {},
    });
    await pool.query(
      "UPDATE diagrams SET updated_at = now() - make_interval(days => $2) WHERE id = $1",
      [diagramId, days],
    );
    return { diagramId, sceneId: id };
  };
  await old("Opened board", 10);
  const left = await old("Left board", 15);
  await scenes.updateSceneMerged(left.sceneId, left.diagramId, [], { scrollX: 10 });
  await old("Renamed board", 5);
  const drawn = await old("Drawn board", 20);
  await scenes.updateSceneMerged(drawn.sceneId, drawn.diagramId, [{ id: "a" }], {});

  const daysAgo = (date: Date) => Math.round((Date.now() - date.getTime()) / 86_400_000);
  const lists = {
    outlines: await diagrams.listOutlines(workspaceId),
    workspace: await diagrams.findByUser(ownerId, undefined, workspaceId),
    unfiled: await diagrams.findByUser(ownerId, null),
    everything: await diagrams.findByUser(ownerId),
    search: await diagrams.search(ownerId, "board"),
  };
  for (const [name, list] of Object.entries(lists)) {
    assert.deepEqual(
      list.map(({ title, updatedAt }) => [title, daysAgo(updatedAt)]),
      [
        ["Drawn board", 0],
        ["Renamed board", 5],
        ["Opened board", 10],
        ["Left board", 15],
      ],
      name,
    );
  }
  assert.equal(daysAgo((await diagrams.findById(drawn.diagramId))!.updatedAt), 0);
  await diagrams.trash(drawn.diagramId);
  assert.equal(daysAgo((await diagrams.findTrashed(drawn.diagramId))!.updatedAt), 0);
});
