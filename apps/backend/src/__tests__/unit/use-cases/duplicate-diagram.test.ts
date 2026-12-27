import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { CreateDiagramUseCase } from "../../../application/use-cases/diagrams/create-diagram";
import { DuplicateDiagramUseCase } from "../../../application/use-cases/diagrams/duplicate-diagram";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryBoardFileRepository } from "../../fakes/in-memory-board-file-repository";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";
import { InMemoryFolderRepository } from "../../fakes/in-memory-folder-repository";
import { FakeWebhookDispatcher } from "../../fakes/fake-webhook-dispatcher";
import { NotFoundError } from "../../../domain/errors";

function setup() {
  const workspaces = new InMemoryWorkspaceRepository();
  const folders = new InMemoryFolderRepository();
  const files = new InMemoryBoardFileRepository();
  const diagrams = new InMemoryDiagramRepository(undefined, workspaces);
  const webhooks = new FakeWebhookDispatcher();
  return {
    workspaces,
    folders,
    diagrams,
    files,
    webhooks,
    useCase: new DuplicateDiagramUseCase(
      diagrams,
      diagrams.scenes,
      workspaces,
      folders,
      files,
      new CreateDiagramUseCase(diagrams, workspaces, folders, webhooks),
    ),
  };
}

describe("DuplicateDiagramUseCase", () => {
  it("reports a missing diagram as not found", async () => {
    const { useCase } = setup();
    await assert.rejects(() => useCase.execute(randomUUID(), randomUUID()), NotFoundError);
  });

  it("copies the images too", async () => {
    const { useCase, diagrams, files } = setup();
    const ownerId = randomUUID();
    const { id } = await diagrams.create({ ownerId, title: "D" });
    const image = { id: "f1", mimeType: "image/png", data: Buffer.from("png") };
    const old = { ...image, id: "old" };
    await files.add(id, image);
    await files.add(id, old);
    files.unused.add("old");

    const copy = await useCase.execute(id, ownerId);

    assert.deepEqual(await files.find(copy.id, "f1"), image);
    assert.equal(await files.find(copy.id, "old"), null);
  });

  it("keeps the content and the thumbnail, and tells the webhooks", async () => {
    const { useCase, diagrams, webhooks } = setup();
    const ownerId = randomUUID();
    const original = await diagrams.create({
      ownerId,
      title: "D",
      elements: [{ id: "a" }],
      appState: { gridSize: 20 },
      thumbnail: "thumb",
    });

    const copy = await useCase.execute(original.id, ownerId);

    assert.equal(copy.title, "D (copy)");
    assert.deepEqual(copy.elements, [{ id: "a" }]);
    assert.deepEqual(copy.appState, { gridSize: 20 });
    assert.equal(copy.thumbnail, "thumb");
    assert.deepEqual(webhooks.events(), ["diagram.created"]);
    assert.equal(webhooks.emissions[0].data.id, copy.id);
  });

  it("leaves no copy behind, and tells nobody, when its images do not fit", async () => {
    const { useCase, diagrams, files, webhooks } = setup();
    const ownerId = randomUUID();
    const { id } = await diagrams.create({ ownerId, title: "D" });
    files.ownerIsFull = true;

    await assert.rejects(() => useCase.execute(id, ownerId), /no room/);

    assert.equal(diagrams.store.length, 1);
    assert.deepEqual(webhooks.events(), []);
  });

  it("keeps the workspace and folder for a member of that workspace", async () => {
    const { useCase, workspaces, folders, diagrams } = setup();
    const ownerId = randomUUID();
    const ws = await workspaces.create({ name: "W", ownerId });
    const folder = await folders.create({ ownerId, workspaceId: ws.id, name: "F" });
    const original = await diagrams.create({
      ownerId,
      title: "D",
      workspaceId: ws.id,
      folderId: folder.id,
    });

    const copy = await useCase.execute(original.id, ownerId);

    assert.equal(copy.workspaceId, ws.id);
    assert.equal(copy.folderId, folder.id);
  });

  it("places the copy in the personal workspace when the user is only a direct collaborator", async () => {
    const { useCase, workspaces, folders, diagrams } = setup();
    const ownerId = randomUUID();
    const guestId = randomUUID();
    const ws = await workspaces.create({ name: "W", ownerId });
    const folder = await folders.create({ ownerId, workspaceId: ws.id, name: "F" });
    const original = await diagrams.create({
      ownerId,
      title: "D",
      workspaceId: ws.id,
      folderId: folder.id,
    });
    diagrams.members.push({ diagramId: original.id, userId: guestId, role: "viewer" });

    const copy = await useCase.execute(original.id, guestId);

    assert.equal(copy.ownerId, guestId);
    assert.equal(copy.workspaceId, (await workspaces.findPersonal(guestId))!.id);
    assert.equal(copy.folderId, null);
  });

  it("drops a folder the user may not use but keeps the workspace", async () => {
    const { useCase, workspaces, diagrams } = setup();
    const ownerId = randomUUID();
    const ws = await workspaces.create({ name: "W", ownerId });
    const original = await diagrams.create({
      ownerId,
      title: "D",
      workspaceId: ws.id,
      folderId: randomUUID(),
    });

    const copy = await useCase.execute(original.id, ownerId);

    assert.equal(copy.workspaceId, ws.id);
    assert.equal(copy.folderId, null);
  });

  it("still refuses a user with no access to the diagram", async () => {
    const { useCase, diagrams } = setup();
    const original = await diagrams.create({ ownerId: randomUUID(), title: "D" });
    await assert.rejects(() => useCase.execute(original.id, randomUUID()), NotFoundError);
  });
});
