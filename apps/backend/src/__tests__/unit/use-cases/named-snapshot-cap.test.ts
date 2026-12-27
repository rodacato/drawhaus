import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { CreateSnapshotUseCase } from "../../../application/use-cases/snapshots/create-snapshot";
import { RenameSnapshotUseCase } from "../../../application/use-cases/snapshots/rename-snapshot";
import { RestoreSnapshotUseCase } from "../../../application/use-cases/snapshots/restore-snapshot";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemorySceneRepository } from "../../fakes/in-memory-scene-repository";
import { InMemorySnapshotRepository } from "../../fakes/in-memory-snapshot-repository";
import { ConflictError } from "../../../domain/errors";

async function setupAtCap() {
  const ownerId = randomUUID();
  const diagrams = new InMemoryDiagramRepository();
  const scenes = new InMemorySceneRepository();
  const snapshots = new InMemorySnapshotRepository();
  const diagram = await diagrams.create({ ownerId, title: "D" });
  await scenes.create({ diagramId: diagram.id, name: "S", sortOrder: 0, elements: [] });
  const create = new CreateSnapshotUseCase(snapshots, scenes, diagrams);
  for (let i = 0; i < 20; i++) await create.createManual(diagram.id, ownerId, `v${i}`);
  return {
    ownerId,
    diagram,
    snapshots,
    create,
    restore: new RestoreSnapshotUseCase(snapshots, scenes, diagrams),
    rename: new RenameSnapshotUseCase(snapshots, diagrams),
  };
}

describe("named snapshot cap", () => {
  it("rejects a 21st named snapshot with a conflict error, but still allows unnamed ones", async () => {
    const { ownerId, diagram, snapshots, create } = await setupAtCap();

    await assert.rejects(() => create.createManual(diagram.id, ownerId, "extra"), ConflictError);
    assert.equal(snapshots.store.length, 20);

    await create.createManual(diagram.id, ownerId);
    assert.equal(snapshots.store.length, 21);
  });

  it("does not count the backups that a restore makes", async () => {
    const { ownerId, diagram, snapshots, create, restore } = await setupAtCap();
    const [version, last] = snapshots.store;
    await snapshots.delete(last.id);

    await restore.execute(version.id, ownerId);
    await restore.execute(version.id, ownerId);

    assert.equal(await snapshots.countNamed(diagram.id), 19);
    await create.createManual(diagram.id, ownerId, "one more");
  });

  it("rejects naming the backup that an earlier version made, which has a name but does not count", async () => {
    const { ownerId, diagram, snapshots, rename } = await setupAtCap();
    const backup = await snapshots.create({
      diagramId: diagram.id,
      createdBy: ownerId,
      trigger: "restore",
      name: "Pre-restore backup",
      elements: [],
      appState: {},
    });

    await assert.rejects(() => rename.execute(backup.id, ownerId, "extra"), ConflictError);

    await snapshots.delete(snapshots.store[0].id);
    await rename.execute(backup.id, ownerId, "Pre-restore backup");
    assert.equal(await snapshots.countNamed(diagram.id), 20);
  });

  it("rejects naming another snapshot at the cap with a conflict error, but allows renaming a named one", async () => {
    const { ownerId, diagram, snapshots, create, rename } = await setupAtCap();
    const unnamed = await create.createManual(diagram.id, ownerId);

    await assert.rejects(() => rename.execute(unnamed.id, ownerId, "extra"), ConflictError);

    const named = snapshots.store.find((s) => s.name === "v0")!;
    const renamed = await rename.execute(named.id, ownerId, "renamed");
    assert.equal(renamed.name, "renamed");
  });
});
