import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RegisterUseCase } from "../../../application/use-cases/auth/register";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../../fakes/in-memory-session-repository";
import { FakeHasher } from "../../fakes/fake-hasher";
import { InMemorySiteSettingsRepository } from "../../fakes/in-memory-site-settings-repository";
import { ConflictError, ForbiddenError } from "../../../domain/errors";

function setup() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(() => users.store);
  const hasher = new FakeHasher();
  const siteSettings = new InMemorySiteSettingsRepository();
  const useCase = new RegisterUseCase(users, sessions, hasher, siteSettings);
  return { users, sessions, siteSettings, useCase };
}

describe("RegisterUseCase", () => {
  it("creates user and session", async () => {
    const { users, sessions, useCase } = setup();

    const result = await useCase.execute({
      email: "Test@Example.com",
      name: "Test",
      password: "password123",
    });

    assert.equal(result.user.email, "test@example.com");
    assert.equal(result.user.name, "Test");
    assert.ok(result.sessionToken);
    assert.equal(users.store.length, 1);
    assert.equal(sessions.sessions.length, 1);
  });

  it("rejects duplicate email", async () => {
    const { useCase } = setup();

    await useCase.execute({ email: "a@b.com", name: "A", password: "password123" });

    await assert.rejects(
      () => useCase.execute({ email: "a@b.com", name: "B", password: "password456" }),
      (err: unknown) => err instanceof ConflictError,
    );
  });

  it("answers the same for a taken and a free email while registration is closed", async () => {
    const { siteSettings, useCase } = setup();
    await useCase.execute({ email: "a@b.com", name: "A", password: "password123" });
    await siteSettings.update({ registrationOpen: false });

    for (const email of ["a@b.com", "free@b.com"]) {
      await assert.rejects(
        () => useCase.execute({ email, name: "B", password: "password456" }),
        (err: unknown) => err instanceof ForbiddenError,
        email,
      );
    }
  });

  it("makes only the first user an admin, and completes the setup with them", async () => {
    const { siteSettings, useCase } = setup();

    const first = await useCase.execute({ email: "a@b.com", name: "A", password: "password123" });
    const second = await useCase.execute({ email: "c@d.com", name: "C", password: "password123" });

    assert.equal(first.user.role, "admin");
    assert.equal(second.user.role, "user");
    assert.equal((await siteSettings.get()).setupCompleted, true);
  });

  it("lowercases email", async () => {
    const { users, useCase } = setup();
    await useCase.execute({ email: "UPPER@CASE.COM", name: "U", password: "password123" });
    assert.equal(users.store[0].email, "upper@case.com");
  });

  it("makes only one admin of two first sign-ups at the same moment", async () => {
    const { users, siteSettings, useCase } = setup();
    await siteSettings.update({ registrationOpen: true });

    await Promise.all(
      ["a@b.com", "c@d.com"].map((email) =>
        useCase.execute({ email, name: "X", password: "password123" }),
      ),
    );

    assert.equal(users.store.length, 2);
    assert.equal(users.store.filter((u) => u.role === "admin").length, 1);
  });

  it("refuses the second of two first sign-ups when the registration is closed", async () => {
    const { users, siteSettings, useCase } = setup();
    await siteSettings.update({ registrationOpen: false });

    const results = await Promise.allSettled(
      ["a@b.com", "c@d.com"].map((email) =>
        useCase.execute({ email, name: "X", password: "password123" }),
      ),
    );

    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.deepEqual(
      users.store.map((u) => u.role),
      ["admin"],
    );
  });
});
