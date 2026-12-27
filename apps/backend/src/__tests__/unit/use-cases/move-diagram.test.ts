import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { MoveDiagramUseCase } from "../../../application/use-cases/folders/move-diagram";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryFolderRepository } from "../../fakes/in-memory-folder-repository";
import { FakeRealtimeNotifier } from "../../fakes/fake-realtime-notifier";
import { ForbiddenError } from "../../../domain/errors";

describe("MoveDiagramUseCase folder placement", () => {
  function setup() {
    const diagrams = new InMemoryDiagramRepository();
    const folders = new InMemoryFolderRepository();
    const { workspaces } = diagrams;
    const notifier = new FakeRealtimeNotifier();
    return {
      diagrams,
      folders,
      workspaces,
      notifier,
      useCase: new MoveDiagramUseCase(diagrams, folders, workspaces, notifier),
    };
  }

  it("closes the diagram for those who cannot open it in its new workspace", async () => {
    const { diagrams, workspaces, notifier, useCase } = setup();
    const team = await workspaces.create({ name: "Team", ownerId: "u1" });
    await workspaces.addMember(team.id, "u2", "editor");
    const own = await workspaces.create({ name: "Personal", ownerId: "u1", isPersonal: true });
    const d = await diagrams.create({ title: "D", ownerId: "u1", workspaceId: team.id });

    await useCase.execute(d.id, "u1", null, own.id);

    assert.deepEqual(notifier.accessesRevoked, [
      { kind: "diagram-access", userId: "u2", diagramIds: [d.id] },
    ]);
  });

  it("moves a workspace diagram into a folder created by another member", async () => {
    const { diagrams, folders, workspaces, useCase } = setup();
    const ws = await workspaces.create({ name: "Team", ownerId: "u1" });
    await workspaces.addMember(ws.id, "u2", "editor");
    const d = await diagrams.create({ title: "D", ownerId: "u1", workspaceId: ws.id });
    const f = await folders.create({ ownerId: "u2", workspaceId: ws.id, name: "F" });

    await useCase.execute(d.id, "u1", f.id);

    assert.equal((await diagrams.findById(d.id))!.folderId, f.id);
  });

  it("rejects a workspace diagram into the owner's personal folder", async () => {
    const { diagrams, folders, workspaces, useCase } = setup();
    const ws = await workspaces.create({ name: "Team", ownerId: "u1" });
    const d = await diagrams.create({ title: "D", ownerId: "u1", workspaceId: ws.id });
    const f = await folders.create({ ownerId: "u1", name: "Personal" });

    await assert.rejects(() => useCase.execute(d.id, "u1", f.id), ForbiddenError);
  });

  it("rejects a workspace diagram into another workspace's folder", async () => {
    const { diagrams, folders, workspaces, useCase } = setup();
    const ws = await workspaces.create({ name: "A", ownerId: "u1" });
    const other = await workspaces.create({ name: "B", ownerId: "u1" });
    const d = await diagrams.create({ title: "D", ownerId: "u1", workspaceId: ws.id });
    const f = await folders.create({ ownerId: "u1", workspaceId: other.id, name: "F" });

    await assert.rejects(() => useCase.execute(d.id, "u1", f.id), ForbiddenError);
  });
});
