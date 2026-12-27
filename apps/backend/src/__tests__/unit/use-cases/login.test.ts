import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { RegisterUseCase } from "../../../application/use-cases/auth/register";
import { LoginUseCase } from "../../../application/use-cases/auth/login";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../../fakes/in-memory-session-repository";
import { FakeHasher } from "../../fakes/fake-hasher";
import { NoopAuditLogger } from "../../fakes/noop-audit-logger";
import { InMemorySiteSettingsRepository } from "../../fakes/in-memory-site-settings-repository";
import { ForbiddenError, UnauthorizedError } from "../../../domain/errors";

function setup() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(() => users.store);
  const hasher = new FakeHasher();
  const register = new RegisterUseCase(
    users,
    sessions,
    hasher,
    new InMemorySiteSettingsRepository(),
  );
  const login = new LoginUseCase(users, sessions, hasher, new NoopAuditLogger());
  return { users, sessions, hasher, register, login };
}

describe("LoginUseCase", () => {
  it("returns user and session on valid credentials", async () => {
    const { register, login } = setup();
    await register.execute({ email: "a@b.com", name: "A", password: "pass1234" });

    const result = await login.execute({ email: "a@b.com", password: "pass1234" });
    assert.equal(result.user.email, "a@b.com");
    assert.ok(result.sessionToken);
  });

  it("rejects wrong password", async () => {
    const { register, login } = setup();
    await register.execute({ email: "a@b.com", name: "A", password: "pass1234" });

    await assert.rejects(
      () => login.execute({ email: "a@b.com", password: "wrongpass" }),
      (err: unknown) => err instanceof UnauthorizedError,
    );
  });

  it("rejects unknown email", async () => {
    const { login } = setup();
    await assert.rejects(
      () => login.execute({ email: "nobody@b.com", password: "pass1234" }),
      (err: unknown) => err instanceof UnauthorizedError,
    );
  });

  it("says that an account is disabled only to who knows its password", async () => {
    const { users, register, login } = setup();
    await register.execute({ email: "admin@b.com", name: "Admin", password: "pass1234" });
    const { user } = await register.execute({ email: "a@b.com", name: "A", password: "pass1234" });
    await users.adminUpdate(user.id, { disabled: true });

    await assert.rejects(
      () => login.execute({ email: "a@b.com", password: "wrongpass" }),
      (err: unknown) => err instanceof UnauthorizedError,
    );
    await assert.rejects(
      () => login.execute({ email: "a@b.com", password: "pass1234" }),
      (err: unknown) => err instanceof ForbiddenError,
    );
  });

  it("checks one password hash whether or not the account exists or has a password", async (t) => {
    const { users, hasher, register, login } = setup();
    await register.execute({ email: "a@b.com", name: "A", password: "pass1234" });
    await users.create({ email: "oauth@b.com", name: "O", passwordHash: null });
    const verify = t.mock.method(hasher, "verify");

    for (const email of ["a@b.com", "oauth@b.com", "nobody@b.com"]) {
      verify.mock.resetCalls();
      await assert.rejects(
        () => login.execute({ email, password: "wrongpass" }),
        (err: unknown) => err instanceof UnauthorizedError,
      );
      assert.equal(verify.mock.callCount(), 1, email);
    }
  });
});
