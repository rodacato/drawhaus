import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { DeleteAccountUseCase } from "../../../application/use-cases/auth/delete-account";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemoryWorkspaceRepository } from "../../fakes/in-memory-workspace-repository";
import { FakeHasher } from "../../fakes/fake-hasher";
import { ConflictError, ForbiddenError, NotFoundError } from "../../../domain/errors";
import type { AuditEvent, AuditLogger } from "../../../domain/ports/audit-logger";
import { FakeRealtimeNotifier } from "../../fakes/fake-realtime-notifier";

class RecordingAuditLogger implements AuditLogger {
  events: AuditEvent[] = [];
  log(event: AuditEvent): void {
    this.events.push(event);
  }
}

function setup() {
  const users = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  const audit = new RecordingAuditLogger();
  const workspaces = new InMemoryWorkspaceRepository();
  const forgetKeys = mock.fn();
  const useCase = new DeleteAccountUseCase(
    users,
    hasher,
    audit,
    workspaces,
    new FakeRealtimeNotifier(),
    forgetKeys,
  );
  return { users, hasher, audit, workspaces, forgetKeys, useCase };
}

describe("DeleteAccountUseCase", () => {
  it("verifies password and deletes the user (happy path with password)", async () => {
    const { users, audit, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_secret",
    });

    await useCase.execute(user.id, "secret");

    assert.equal(users.store.length, 0);
    assert.equal(audit.events.length, 1);
    assert.equal(audit.events[0].action, "user.delete_account");
    assert.equal(audit.events[0].actor, user.id);
  });

  it("deletes OAuth-only user (no password) without password verification", async () => {
    const { users, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: null,
      googleId: "g-1",
    });

    await useCase.execute(user.id, null);

    assert.equal(users.store.length, 0);
  });

  it("throws NotFoundError when the user doesn't exist", async () => {
    const { useCase } = setup();

    await assert.rejects(
      () => useCase.execute("missing-id", "any"),
      (err: unknown) => err instanceof NotFoundError,
    );
  });

  it("throws ForbiddenError and audits the denial when user has password but null was passed", async () => {
    const { users, audit, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_secret",
    });

    await assert.rejects(
      () => useCase.execute(user.id, null),
      (err: unknown) => err instanceof ForbiddenError,
    );
    assert.equal(users.store.length, 1);
    assert.equal(audit.events.length, 1);
    assert.equal(audit.events[0].action, "user.delete_account.denied");
    assert.equal(audit.events[0].actor, user.id);
    assert.deepEqual(audit.events[0].meta, { reason: "missing_password" });
  });

  it("throws ForbiddenError and audits the denial on wrong password", async () => {
    const { users, audit, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_secret",
    });

    await assert.rejects(
      () => useCase.execute(user.id, "wrong"),
      (err: unknown) => err instanceof ForbiddenError,
    );
    assert.equal(users.store.length, 1);
    assert.equal(audit.events.length, 1);
    assert.equal(audit.events[0].action, "user.delete_account.denied");
    assert.deepEqual(audit.events[0].meta, { reason: "wrong_password" });
  });

  it("throws ConflictError and audits the denial when user owns shared workspaces", async () => {
    const { users, workspaces, audit, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_secret",
    });
    const workspace = await workspaces.create({ name: "Team", ownerId: user.id });
    await workspaces.addMember(workspace.id, "other-user", "editor");

    await assert.rejects(
      () => useCase.execute(user.id, "secret"),
      (err: unknown) => err instanceof ConflictError,
    );
    assert.equal(users.store.length, 1);
    assert.equal(audit.events.length, 1);
    assert.equal(audit.events[0].action, "user.delete_account.denied");
    assert.equal(audit.events[0].meta?.reason, "owns_shared_workspaces");
    assert.equal(audit.events[0].meta?.count, 1);
  });

  async function createAdmin(users: InMemoryUserRepository, email: string) {
    const admin = await users.create({ email, name: "Admin", passwordHash: null });
    await users.adminUpdate(admin.id, { role: "admin" });
    return admin;
  }

  it("keeps the only active admin while other users exist, and audits the denial", async () => {
    const { users, audit, useCase } = setup();
    const admin = await createAdmin(users, "admin@example.com");
    const disabled = await createAdmin(users, "disabled@example.com");
    await users.adminUpdate(disabled.id, { disabled: true });

    await assert.rejects(
      () => useCase.execute(admin.id, null),
      (err: unknown) => err instanceof ConflictError && /an admin first/.test(err.message),
    );

    assert.equal(users.store.length, 2);
    assert.equal(audit.events.at(-1)?.action, "user.delete_account.denied");
    assert.deepEqual(audit.events.at(-1)?.meta, { reason: "last_admin" });
  });

  it("lets an admin go when another active admin stays", async () => {
    const { users, useCase } = setup();
    const admin = await createAdmin(users, "admin@example.com");
    const other = await createAdmin(users, "other@example.com");

    await useCase.execute(admin.id, null);

    assert.deepEqual(
      users.store.map((u) => u.id),
      [other.id],
    );
  });

  it("lets the only admin go when they are the only user", async () => {
    const { users, useCase } = setup();
    const admin = await createAdmin(users, "admin@example.com");

    await useCase.execute(admin.id, null);

    assert.equal(users.store.length, 0);
  });

  it("records the audit log BEFORE deleting the user", async () => {
    const { users, audit, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_secret",
    });

    const originalDelete = users.delete.bind(users);
    let auditCountAtDelete = -1;
    users.delete = async (id: string) => {
      auditCountAtDelete = audit.events.length;
      return originalDelete(id);
    };

    await useCase.execute(user.id, "secret");

    assert.equal(auditCountAtDelete, 1);
  });

  it("forgets the integration keys only when nobody is left", async () => {
    const { users, forgetKeys, useCase } = setup();
    const create = (name: string) =>
      users.create({ email: `${name}@example.com`, name, passwordHash: null });
    const [first, last] = [await create("a"), await create("b")];

    await useCase.execute(first.id, null);
    assert.equal(forgetKeys.mock.callCount(), 0);

    await useCase.execute(last.id, null);
    assert.equal(forgetKeys.mock.callCount(), 1);
  });
});
