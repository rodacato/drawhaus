import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { DeleteDiagramUseCase } from "../../../application/use-cases/diagrams/delete-diagram";
import { DeleteForeverUseCase } from "../../../application/use-cases/trash/delete-forever";
import { PurgeTrashUseCase } from "../../../application/use-cases/trash/purge-trash";
import { RestoreDiagramUseCase } from "../../../application/use-cases/trash/restore-diagram";
import type { WorkspaceRole } from "../../../domain/entities/workspace";
import { ForbiddenError, NotFoundError } from "../../../domain/errors";
import { FakeRealtimeNotifier } from "../../fakes/fake-realtime-notifier";
import { FakeWebhookDispatcher } from "../../fakes/fake-webhook-dispatcher";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";

const DAY = 86_400_000;

let diagrams: InMemoryDiagramRepository;
let workspaces: InMemoryWorkspaceRepository;
let webhooks: FakeWebhookDispatcher;
let notifier: FakeRealtimeNotifier;
let trash: DeleteDiagramUseCase;
let restore: RestoreDiagramUseCase;
let deleteForever: DeleteForeverUseCase;

beforeEach(() => {
  workspaces = new InMemoryWorkspaceRepository();
  diagrams = new InMemoryDiagramRepository(undefined, workspaces);
  webhooks = new FakeWebhookDispatcher();
  notifier = new FakeRealtimeNotifier();
  trash = new DeleteDiagramUseCase(diagrams, workspaces, notifier, webhooks);
  restore = new RestoreDiagramUseCase(diagrams, workspaces, webhooks);
  deleteForever = new DeleteForeverUseCase(diagrams, workspaces);
});

const join = (userId: string, role: WorkspaceRole) =>
  workspaces.members.push({
    workspaceId: "ws",
    userId,
    role,
    addedAt: new Date(),
    userName: userId,
    userEmail: `${userId}@test.local`,
  });

describe("the trash", () => {
  it("takes a diagram, closes its boards, and gives it back", async () => {
    const { id } = await diagrams.create({ title: "Board", ownerId: "owner" });

    await trash.execute(id, "owner");
    assert.equal(await diagrams.findById(id), null);
    assert.deepEqual(notifier.accessesRevoked, [{ kind: "diagram", diagramId: id }]);
    await assert.rejects(trash.execute(id, "owner"), NotFoundError);

    await restore.execute(id, "owner");
    assert.equal((await diagrams.findById(id))?.title, "Board");
    assert.deepEqual(webhooks.events(), ["diagram.deleted", "diagram.updated"]);
  });

  it("is only for the owner and the admins of the workspace, in every step", async () => {
    const { id } = await diagrams.create({ title: "B", ownerId: "owner", workspaceId: "ws" });
    join("editor", "editor");
    join("admin", "admin");
    for (const userId of ["editor", "stranger"]) {
      await assert.rejects(trash.execute(id, userId), ForbiddenError);
    }
    await trash.execute(id, "admin");

    for (const userId of ["editor", "stranger"]) {
      await assert.rejects(restore.execute(id, userId), ForbiddenError);
      await assert.rejects(deleteForever.execute(id, userId), ForbiddenError);
    }
    await restore.execute(id, "admin");
    assert.ok(await diagrams.findById(id));
  });

  it("is the only place from where a diagram can be deleted for good", async () => {
    const { id } = await diagrams.create({ title: "Board", ownerId: "owner" });
    await assert.rejects(deleteForever.execute(id, "owner"), NotFoundError);

    await trash.execute(id, "owner");
    await deleteForever.execute(id, "owner");

    assert.equal(await diagrams.findTrashed(id), null);
  });

  it("keeps a diagram for 30 days", async () => {
    const { id } = await diagrams.create({ title: "Board", ownerId: "owner" });
    await trash.execute(id, "owner");
    const purge = new PurgeTrashUseCase(diagrams);

    assert.equal(await purge.execute(new Date(Date.now() + 29 * DAY)), 0);
    assert.equal(await purge.execute(new Date(Date.now() + 31 * DAY)), 1);
    assert.equal(await diagrams.findTrashed(id), null);
  });
});
