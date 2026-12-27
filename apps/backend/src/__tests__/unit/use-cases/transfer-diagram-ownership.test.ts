import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { TransferDiagramOwnershipUseCase } from "../../../application/use-cases/diagrams/transfer-ownership";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { FakeRealtimeNotifier } from "../../fakes/fake-realtime-notifier";
import { NoopAuditLogger } from "../../fakes/noop-audit-logger";
import { ForbiddenError, NotFoundError } from "../../../domain/errors";

describe("TransferDiagramOwnershipUseCase", () => {
  function setup() {
    const diagrams = new InMemoryDiagramRepository();
    const { workspaces } = diagrams;
    const users = new InMemoryUserRepository();
    const audit = new NoopAuditLogger();
    const notifier = new FakeRealtimeNotifier();
    const useCase = new TransferDiagramOwnershipUseCase(
      diagrams,
      workspaces,
      users,
      audit,
      notifier,
    );
    for (const id of ["owner-1", "member-2", "anyone", "new-owner", "outsider"]) {
      users.store.push({
        id,
        email: `${id}@example.com`,
        name: id,
        passwordHash: null,
        role: "user",
        disabled: false,
        googleId: null,
        githubId: null,
        githubUsername: null,
        avatarUrl: null,
        createdAt: new Date(),
      });
    }
    return { diagrams, workspaces, users, notifier, useCase };
  }

  it("closes the diagram for a former owner who can only read it now, and not for an editor", async () => {
    const { diagrams, workspaces, notifier, useCase } = setup();
    const ws = await workspaces.create({ name: "Team", ownerId: "member-2" });
    const transfer = async (role: "viewer" | "editor") => {
      await workspaces.addMember(ws.id, "owner-1", role);
      const d = await diagrams.create({ title: "D", ownerId: "owner-1", workspaceId: ws.id });
      await useCase.execute([d.id], "owner-1", "member-2");
      return d.id;
    };

    await transfer("editor");
    assert.deepEqual(notifier.accessesRevoked, []);

    const id = await transfer("viewer");
    assert.deepEqual(notifier.accessesRevoked, [
      { kind: "diagram-access", userId: "owner-1", diagramIds: [id] },
    ]);
  });

  it("owner can transfer diagram ownership", async () => {
    const { diagrams, workspaces, useCase } = setup();
    const ws = await workspaces.create({ name: "Team", ownerId: "owner-1" });
    await workspaces.addMember(ws.id, "member-2", "editor");
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1", workspaceId: ws.id });

    await useCase.execute([d.id], "owner-1", "member-2");

    assert.equal((await diagrams.findById(d.id))!.ownerId, "member-2");
  });

  it("non-owner cannot transfer", async () => {
    const { diagrams, useCase } = setup();
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1" });

    await assert.rejects(
      () => useCase.execute([d.id], "other-user", "member-2"),
      (err: unknown) => err instanceof ForbiddenError,
    );
  });

  it("cannot transfer to self", async () => {
    const { diagrams, useCase } = setup();
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1" });

    await assert.rejects(
      () => useCase.execute([d.id], "owner-1", "owner-1"),
      (err: unknown) => err instanceof ForbiddenError,
    );
  });

  it("throws not found for missing diagram", async () => {
    const { useCase } = setup();

    await assert.rejects(
      () => useCase.execute(["missing-id"], "owner-1", "member-2"),
      (err: unknown) => err instanceof NotFoundError,
    );
  });

  it("new owner must be workspace member if diagram has workspace", async () => {
    const { diagrams, workspaces, useCase } = setup();
    const ws = await workspaces.create({ name: "Team", ownerId: "owner-1" });
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1", workspaceId: ws.id });

    await assert.rejects(
      () => useCase.execute([d.id], "owner-1", "outsider"),
      (err: unknown) => err instanceof ForbiddenError,
    );
  });

  it("can transfer diagram without workspace to anyone", async () => {
    const { diagrams, useCase } = setup();
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1" });

    await useCase.execute([d.id], "owner-1", "anyone");

    assert.equal((await diagrams.findById(d.id))!.ownerId, "anyone");
  });

  it("bulk transfer works for multiple diagrams", async () => {
    const { diagrams, useCase } = setup();
    const d1 = await diagrams.create({ title: "D1", ownerId: "owner-1" });
    const d2 = await diagrams.create({ title: "D2", ownerId: "owner-1" });

    await useCase.execute([d1.id, d2.id], "owner-1", "new-owner");

    assert.equal((await diagrams.findById(d1.id))!.ownerId, "new-owner");
    assert.equal((await diagrams.findById(d2.id))!.ownerId, "new-owner");
  });

  it("rejects a personal diagram transfer to a nonexistent user", async () => {
    const { diagrams, useCase } = setup();
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1" });

    await assert.rejects(
      () => useCase.execute([d.id], "owner-1", "ghost"),
      (err: unknown) => err instanceof NotFoundError,
    );
    assert.equal((await diagrams.findById(d.id))!.ownerId, "owner-1");
  });

  it("rejects a transfer to a disabled user", async () => {
    const { diagrams, users, useCase } = setup();
    users.store.find((u) => u.id === "anyone")!.disabled = true;
    const d = await diagrams.create({ title: "D1", ownerId: "owner-1" });

    await assert.rejects(
      () => useCase.execute([d.id], "owner-1", "anyone"),
      (err: unknown) => err instanceof NotFoundError,
    );
    assert.equal((await diagrams.findById(d.id))!.ownerId, "owner-1");
  });
});
