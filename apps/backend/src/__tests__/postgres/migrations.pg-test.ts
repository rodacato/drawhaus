import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import path from "node:path";
import { config } from "../../infrastructure/config";
import { pool, runMigrations } from "../../infrastructure/db";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { PgSnapshotRepository } from "../../infrastructure/persistence/pg-snapshot-repository";
import { addWorkspaceMember, createUser, createWorkspace } from "./fixtures";
import { prepareTestDatabase, useTestDatabase } from "./test-database";

useTestDatabase();

const migrationFiles = readdirSync(path.resolve(__dirname, "../../migrations"))
  .filter((file) => file.endsWith(".sql"))
  .sort((a, b) => a.localeCompare(b))
  .map((file) => file.replace(/\.sql$/, ""));

async function appliedMigrations(): Promise<string[]> {
  const { rows } = await pool.query<{ name: string }>(
    "SELECT name FROM schema_migrations ORDER BY id",
  );
  return rows.map((r) => r.name);
}

/** The runner checks the order, so every migration from that one on runs again. */
async function rerunFromStars(): Promise<void> {
  await pool.query("DELETE FROM schema_migrations WHERE name >= '1798588800000_diagram-stars'");
  await runMigrations(config.databaseUrl);
}

describe("migrations", () => {
  it("apply every file, in order, to an empty database", async () => {
    await prepareTestDatabase(config.databaseUrl);

    assert.ok(migrationFiles.length > 0);
    assert.deepEqual(await appliedMigrations(), migrationFiles);
  });

  it("apply nothing when run again", async () => {
    await runMigrations(config.databaseUrl);

    assert.deepEqual(await appliedMigrations(), migrationFiles);
  });

  it("stop counting the backups that a restore named, and leave alone what a person named", async () => {
    const diagrams = new PgDiagramRepository();
    const snapshots = new PgSnapshotRepository();
    const { id: diagramId } = await diagrams.create({ title: "D", ownerId: await createUser() });
    const old = {
      diagramId,
      createdBy: null,
      trigger: "manual" as const,
      elements: [],
      appState: {},
    };
    const backup = await snapshots.create({ ...old, name: "Pre-restore backup" });
    await snapshots.create({ ...old, name: "Pre-restore backup", contentHash: "by hand" });
    await snapshots.create({ ...old, name: "Release" });
    await rerunFromStars();

    assert.equal(await snapshots.countNamed(diagramId), 2);
    await snapshots.purgeAuto(diagramId, 0, 0);
    assert.equal((await snapshots.findById(backup.id))?.name, "Pre-restore backup");
  });

  it("tell what an agent replaced from what a person saved", async () => {
    const snapshots = new PgSnapshotRepository();
    const { id: diagramId } = await new PgDiagramRepository().create({
      title: "D",
      ownerId: await createUser(),
    });
    const old = { diagramId, createdBy: null, elements: [], appState: {} };
    const triggerAfter = async (data: Partial<Parameters<typeof snapshots.create>[0]>) => {
      const { id } = await snapshots.create({ ...old, trigger: "manual", ...data });
      return async () => (await snapshots.findById(id))?.trigger;
    };
    const replaced = await triggerAfter({});
    const byHand = await triggerAfter({ contentHash: "by hand" });
    const named = await triggerAfter({ name: "Release" });
    const restored = await triggerAfter({ trigger: "restore" });

    await rerunFromStars();

    assert.equal(await replaced(), "agent");
    assert.equal(await byHand(), "manual");
    assert.equal(await named(), "manual");
    assert.equal(await restored(), "restore");
  });

  it("give each star that everybody shared to the owner of the diagram", async () => {
    const owner = await createUser();
    const viewer = await createUser();
    const workspaceId = await createWorkspace(owner);
    await addWorkspaceMember(workspaceId, viewer, "viewer");
    const diagrams = new PgDiagramRepository();
    const starred = await diagrams.create({ title: "Starred", ownerId: owner, workspaceId });
    await diagrams.create({ title: "Plain", ownerId: owner, workspaceId });
    await pool.query("UPDATE diagrams SET starred = true WHERE id = $1", [starred.id]);
    await pool.query("DROP TABLE diagram_stars");

    await rerunFromStars();

    const starsOf = async (userId: string) =>
      (await diagrams.findByUser(userId)).filter((d) => d.starred).map((d) => d.title);
    assert.deepEqual(await starsOf(owner), ["Starred"]);
    assert.deepEqual(await starsOf(viewer), []);
  });
});
