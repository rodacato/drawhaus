import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ChangePasswordUseCase } from "../../../application/use-cases/auth/change-password";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../../fakes/in-memory-session-repository";
import { FakeRealtimeNotifier } from "../../fakes/fake-realtime-notifier";
import { InMemoryPasswordResetRepository } from "../../fakes/in-memory-password-reset-repository";
import { FakeHasher } from "../../fakes/fake-hasher";
import { ForbiddenError, NotFoundError } from "../../../domain/errors";

function setup() {
  const users = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  const sessions = new InMemorySessionRepository(() => users.store);
  const notifier = new FakeRealtimeNotifier();
  const resetTokens = new InMemoryPasswordResetRepository();
  const useCase = new ChangePasswordUseCase(users, hasher, sessions, notifier, resetTokens);
  return { users, hasher, sessions, notifier, resetTokens, useCase };
}

describe("ChangePasswordUseCase", () => {
  it("verifies current password and stores the new hashed password", async () => {
    const { users, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_oldpw",
    });

    await useCase.execute(user.id, { currentPassword: "oldpw", newPassword: "newpw1234" });

    assert.equal(users.store[0].passwordHash, "hashed_newpw1234");
  });

  it("throws NotFoundError when the user doesn't exist", async () => {
    const { useCase } = setup();

    await assert.rejects(
      () => useCase.execute("missing-id", { currentPassword: "x", newPassword: "newpw1234" }),
      (err: unknown) => err instanceof NotFoundError,
    );
  });

  it("throws ForbiddenError on wrong current password", async () => {
    const { users, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_oldpw",
    });

    await assert.rejects(
      () => useCase.execute(user.id, { currentPassword: "wrong", newPassword: "newpw1234" }),
      (err: unknown) => err instanceof ForbiddenError,
    );
    assert.equal(users.store[0].passwordHash, "hashed_oldpw");
  });

  it("throws ForbiddenError when user has password but currentPassword is missing", async () => {
    const { users, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_oldpw",
    });

    await assert.rejects(
      () => useCase.execute(user.id, { newPassword: "newpw1234" }),
      (err: unknown) => err instanceof ForbiddenError,
    );
  });

  it("allows OAuth-only user (no password) to set one without currentPassword", async () => {
    const { users, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: null,
      googleId: "g-1",
    });

    await useCase.execute(user.id, { newPassword: "firstpw1234" });

    assert.equal(users.store[0].passwordHash, "hashed_firstpw1234");
  });

  it("ends the user's other sessions, keeps the current one and tells the other boards", async () => {
    const { users, sessions, notifier, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_oldpw",
    });
    const current = await sessions.create(user.id);
    const other = await sessions.create(user.id);
    const bystander = await users.create({ email: "b@example.com", name: "B", passwordHash: "x" });
    const bystanderSession = await sessions.create(bystander.id);

    await useCase.execute(
      user.id,
      { currentPassword: "oldpw", newPassword: "newpw1234" },
      current.token,
    );

    assert.deepEqual(
      sessions.sessions.map((s) => s.token),
      [current.token, bystanderSession.token],
    );
    assert.deepEqual(notifier.accessesRevoked, [{ kind: "session", sessionToken: other.token }]);
  });

  it("leaves every session alone when the current password is wrong", async () => {
    const { users, sessions, notifier, useCase } = setup();
    const user = await users.create({
      email: "u@example.com",
      name: "U",
      passwordHash: "hashed_oldpw",
    });
    const current = await sessions.create(user.id);
    await sessions.create(user.id);

    await assert.rejects(
      () =>
        useCase.execute(
          user.id,
          { currentPassword: "wrong", newPassword: "newpw1234" },
          current.token,
        ),
      (err: unknown) => err instanceof ForbiddenError,
    );

    assert.equal(sessions.sessions.length, 2);
    assert.deepEqual(notifier.accessesRevoked, []);
  });

  it("changes nothing when the old reset links cannot be ended", async () => {
    const { users, resetTokens, useCase } = setup();
    const user = await users.create({ email: "u@x.test", name: "U", passwordHash: "hashed_old" });
    resetTokens.endAll = () => Promise.reject(new Error("connection lost"));

    await assert.rejects(useCase.execute(user.id, { currentPassword: "old", newPassword: "new" }));

    assert.equal(users.store[0].passwordHash, "hashed_old");
  });

  it("ends the reset links that were asked for before", async () => {
    const { users, resetTokens, useCase } = setup();
    const user = await users.create({ email: "u@x.test", name: "U", passwordHash: "hashed_old" });
    await resetTokens.create({
      userId: user.id,
      token: "tok",
      expiresAt: new Date(Date.now() + 3600_000),
    });

    await assert.rejects(useCase.execute(user.id, { currentPassword: "no", newPassword: "new" }));
    assert.equal((await resetTokens.findByToken("tok"))?.usedAt, null);

    await useCase.execute(user.id, { currentPassword: "old", newPassword: "new" });
    assert.ok((await resetTokens.findByToken("tok"))?.usedAt);
  });
});
