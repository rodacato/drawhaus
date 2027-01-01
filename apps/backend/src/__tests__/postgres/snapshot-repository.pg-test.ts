import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../../infrastructure/db";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import type { SnapshotTrigger } from "../../domain/entities/diagram-snapshot";
import { PgSnapshotRepository } from "../../infrastructure/persistence/pg-snapshot-repository";
import { createUser } from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const diagrams = new PgDiagramRepository();
const snapshots = new PgSnapshotRepository();

const byId = (a: string, b: string) => a.localeCompare(b);

async function newDiagram(): Promise<string> {
  return (await diagrams.create({ title: "D", ownerId: await createUser() })).id;
}

/** Without a name it is automatic, the only kind purgeAuto may delete, unless `trigger` says otherwise. */
async function snapshotAged(
  diagramId: string,
  daysAgo: number,
  name: string | null = null,
  trigger: SnapshotTrigger = name ? "manual" : "interval",
): Promise<string> {
  const { id } = await snapshots.create({
    diagramId,
    createdBy: null,
    trigger,
    name,
    elements: [],
    appState: {},
  });
  await pool.query(
    "UPDATE diagram_snapshots SET created_at = now() - make_interval(days => $2) WHERE id = $1",
    [id, daysAgo],
  );
  return id;
}

async function remainingIds(diagramId: string): Promise<string[]> {
  const { rows } = await pool.query<{ id: string }>(
    "SELECT id FROM diagram_snapshots WHERE diagram_id = $1",
    [diagramId],
  );
  return rows.map((r) => r.id).sort(byId);
}

describe("PgSnapshotRepository", () => {
  it("findLatestForDiagram returns the diagram's newest snapshot, whatever other diagrams hold", async () => {
    const diagramId = await newDiagram();
    const otherId = await newDiagram();
    await snapshotAged(diagramId, 3);
    const newest = await snapshotAged(diagramId, 1);
    await snapshotAged(otherId, 0);

    assert.equal((await snapshots.findLatestForDiagram(diagramId))?.id, newest);
  });

  it("findLatestForDiagram returns null for a diagram without snapshots", async () => {
    assert.equal(await snapshots.findLatestForDiagram(await newDiagram()), null);
  });

  it("counts only named snapshots, per diagram, leaving empty diagrams out of the batch", async () => {
    const diagramId = await newDiagram();
    const otherId = await newDiagram();
    const emptyId = await newDiagram();
    await snapshotAged(diagramId, 1, "v1");
    await snapshotAged(diagramId, 2, "v2");
    await snapshotAged(diagramId, 3);
    await snapshotAged(otherId, 1, "v1");

    assert.equal(await snapshots.countNamed(diagramId), 2);
    assert.deepEqual(
      await snapshots.countNamedBatch([diagramId, otherId, emptyId]),
      new Map([
        [diagramId, 2],
        [otherId, 1],
      ]),
    );
  });

  it("does not count the backup of a restore until a person names it", async () => {
    const diagramId = await newDiagram();
    await snapshotAged(diagramId, 1, "Mine");
    const backup = { diagramId, createdBy: null, elements: [], appState: {} };
    const { id } = await snapshots.create({ ...backup, trigger: "restore" });

    assert.equal(await snapshots.countNamed(diagramId), 1);
    assert.deepEqual(await snapshots.countNamedBatch([diagramId]), new Map([[diagramId, 1]]));

    await snapshots.rename(id, "Worth keeping");
    assert.equal(await snapshots.countNamed(diagramId), 2);

    await snapshotAged(diagramId, 1, "Pre-restore backup");
    assert.equal(await snapshots.countNamed(diagramId), 3, "a person can choose that name too");
  });

  it("purgeAuto keeps those younger than keepDays, and the newest keepCount of the older ones", async () => {
    const diagramId = await newDiagram();
    const otherId = await newDiagram();
    const kept = [
      await snapshotAged(diagramId, 1),
      await snapshotAged(diagramId, 2),
      await snapshotAged(diagramId, 3),
      await snapshotAged(diagramId, 60, "Release"),
    ];
    kept.push(await snapshotAged(diagramId, 10), await snapshotAged(diagramId, 20));
    await snapshotAged(diagramId, 30);
    await snapshotAged(diagramId, 40);
    const otherDiagrams = await snapshotAged(otherId, 40);

    kept.sort(byId);

    const deleted = await snapshots.purgeAuto(diagramId, 2, 7);

    assert.equal(deleted, 2);
    assert.deepEqual(await remainingIds(diagramId), kept);
    assert.deepEqual(await remainingIds(otherId), [otherDiagrams]);
  });

  it("leaves the backup of a restore as it is when the name is empty", async () => {
    const id = await snapshotAged(await newDiagram(), 1, null, "restore");

    await snapshots.rename(id, null);

    assert.equal((await snapshots.findById(id))?.trigger, "restore");
  });

  it("purgeAuto never deletes what a person saved without a name, nor counts it", async () => {
    const diagramId = await newDiagram();
    const byHand = await snapshotAged(diagramId, 20, null, "manual");
    const newest = await snapshotAged(diagramId, 30, null, "agent");
    await snapshotAged(diagramId, 40, null, "agent");
    await snapshotAged(diagramId, 50, null, "restore");

    assert.equal(await snapshots.purgeAuto(diagramId, 1, 3), 2);
    assert.deepEqual(await remainingIds(diagramId), [byHand, newest].sort(byId));
  });

  it("purgeAuto never deletes a named snapshot, however old", async () => {
    const diagramId = await newDiagram();
    const named = await snapshotAged(diagramId, 365, "v1");
    await snapshotAged(diagramId, 30);
    await snapshotAged(diagramId, 40);

    const deleted = await snapshots.purgeAuto(diagramId, 0, 0);

    assert.equal(deleted, 2);
    assert.deepEqual(await remainingIds(diagramId), [named]);
  });
});
