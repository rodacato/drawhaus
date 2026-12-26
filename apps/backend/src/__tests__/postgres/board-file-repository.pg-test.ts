import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MAX_BOARD_FILES_BYTES, MAX_OWNER_FILES_BYTES } from "../../domain/entities/board-file";
import { pool } from "../../infrastructure/db";
import { PgBoardFileRepository } from "../../infrastructure/persistence/pg-board-file-repository";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { PgSceneRepository } from "../../infrastructure/persistence/pg-scene-repository";
import { PgSnapshotRepository } from "../../infrastructure/persistence/pg-snapshot-repository";
import { countRows, createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const files = new PgBoardFileRepository();
const diagrams = new PgDiagramRepository();
const scenes = new PgSceneRepository();
const snapshots = new PgSnapshotRepository();

const file = (id: string, ...bytes: number[]) => ({
  id,
  mimeType: "image/png",
  data: Buffer.from(bytes),
});
const shown = (fileId: string, more = {}) => ({ id: fileId, type: "image", fileId, ...more });

async function newDiagram(elements: unknown[] = [], ownerId?: string) {
  return (await diagrams.create({ title: "D", ownerId: ownerId ?? (await createUser()), elements }))
    .id;
}

/** Counts as this many bytes, without writing them. */
async function takeUp(diagramId: string, size: number) {
  await pool.query(
    "INSERT INTO diagram_files (diagram_id, file_id, mime_type, data, size) VALUES ($1, 'x', 'image/png', '', $2)",
    [diagramId, size],
  );
}
const makeOld = (diagramId: string) =>
  pool.query(
    "UPDATE diagram_files SET created_at = NOW() - INTERVAL '2 hours' WHERE diagram_id = $1",
    [diagramId],
  );

describe("PgBoardFileRepository", () => {
  it("gives back the same bytes, and never changes a file", async () => {
    const id = await newDiagram();

    assert.equal(await files.add(id, file("f1", 0, 255, 10)), true);
    assert.equal(await files.add(id, file("f1", 9)), true);

    assert.deepEqual(await files.find(id, "f1"), file("f1", 0, 255, 10));
    assert.equal(await files.find(await newDiagram(), "f1"), null);
  });

  it("has a limit for a board, also when files arrive together", async () => {
    const id = await newDiagram();
    await takeUp(id, MAX_BOARD_FILES_BYTES - 5);

    const added = await Promise.all(
      Array.from({ length: 8 }, (_, i) => files.add(id, file(`f${i}`, 1, 2))),
    );

    assert.equal(added.filter(Boolean).length, 2);
    assert.equal(await files.add(id, file("x", 1, 2, 3, 4, 5, 6)), true);
  });

  it("has a limit for all the boards of one owner", async () => {
    const owner = await createUser();
    const from = await newDiagram([shown("f1")], owner);
    await files.add(from, file("f1", 1, 2));
    await takeUp(await newDiagram([], owner), MAX_OWNER_FILES_BYTES - 3);

    assert.equal(await files.add(from, file("f2", 1, 2)), false);
    assert.equal(await files.copyUsed(from, await newDiagram([], owner)), false);
    assert.equal(await files.copyUsed(from, await newDiagram()), true);
  });

  it("knows what the board shows, from its scene once it has one", async () => {
    const id = await newDiagram([shown("first"), shown("gone", { isDeleted: true })]);
    assert.equal(await files.isOnBoard(id, "first"), true);
    assert.equal(await files.isOnBoard(id, "gone"), false);

    await scenes.create({ diagramId: id, name: "S", sortOrder: 0, elements: [shown("now")] });
    assert.equal(await files.isOnBoard(id, "now"), true);
    assert.equal(await files.isOnBoard(id, "first"), false);
  });

  it("removes old files that neither the board nor a version uses", async () => {
    const id = await newDiagram([
      shown("used"),
      { id: "t", type: "text" },
      { id: "n", fileId: null },
    ]);
    await snapshots.create({
      diagramId: id,
      createdBy: null,
      trigger: "manual",
      elements: [shown("version")],
      appState: {},
    });
    for (const name of ["used", "version", "unused"]) await files.add(id, file(name, 1));
    await makeOld(id);
    await files.add(id, file("just-sent", 1));

    await files.removeUnused(id);

    const { rows } = await pool.query<{ file_id: string }>(
      "SELECT file_id FROM diagram_files WHERE diagram_id = $1 ORDER BY file_id",
      [id],
    );
    assert.deepEqual(
      rows.map((row) => row.file_id),
      ["just-sent", "used", "version"],
    );
  });

  it("copies what the board shows, and deletes the files with their board", async () => {
    const [from, to] = [await newDiagram([shown("f1")]), await newDiagram()];
    await files.add(from, file("f1", 1));
    await files.add(from, file("unused", 1));

    assert.equal(await files.copyUsed(from, to), true);
    await diagrams.delete(from);

    assert.deepEqual(await files.find(to, "f1"), file("f1", 1));
    assert.equal(await files.find(to, "unused"), null);
    assert.equal(await countRows("diagram_files", "diagram_id = $1", [from]), 0);
  });
});
