import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import request from "supertest";
import { RegisterUseCase } from "../../application/use-cases/auth/register";
import { LoginUseCase } from "../../application/use-cases/auth/login";
import { LogoutUseCase } from "../../application/use-cases/auth/logout";
import { GetCurrentUserUseCase } from "../../application/use-cases/auth/get-current-user";
import { UpdateProfileUseCase } from "../../application/use-cases/auth/update-profile";
import { ChangePasswordUseCase } from "../../application/use-cases/auth/change-password";
import { AcceptInviteUseCase } from "../../application/use-cases/auth/accept-invite";
import { ForgotPasswordUseCase } from "../../application/use-cases/auth/forgot-password";
import { ResetPasswordUseCase } from "../../application/use-cases/auth/reset-password";
import { DeleteAccountUseCase } from "../../application/use-cases/auth/delete-account";
import { GoogleAuthUseCase } from "../../application/use-cases/auth/google-auth";
import { GitHubAuthUseCase } from "../../application/use-cases/auth/github-auth";
import { UnlinkOAuthUseCase } from "../../application/use-cases/auth/unlink-oauth";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";
import { createAuthRoutes } from "../../infrastructure/http/routes/auth.routes";
import { createRequireAuth } from "../../infrastructure/http/middleware/require-auth";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../fakes/in-memory-session-repository";
import { InMemoryInvitationRepository } from "../fakes/in-memory-invitation-repository";
import { InMemoryPasswordResetRepository } from "../fakes/in-memory-password-reset-repository";
import { InMemoryOAuthTokenRepository } from "../fakes/in-memory-oauth-token-repository";
import type { EmailService } from "../../domain/ports/email-service";
import { NoopEmailService } from "../fakes/noop-email-service";
import { FakeHasher } from "../fakes/fake-hasher";
import { NoopAuditLogger } from "../fakes/noop-audit-logger";
import { InMemoryDriveBackupRepository } from "../fakes/in-memory-drive-backup-repository";
import { InMemorySiteSettingsRepository } from "../fakes/in-memory-site-settings-repository";
import { FakeOAuthProvider } from "../fakes/fake-oauth-provider";
import { GOOGLE_DRIVE_SCOPE } from "../../domain/entities/oauth-token";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";

let users: InMemoryUserRepository;
let sessions: InMemorySessionRepository;
let oauthTokens: InMemoryOAuthTokenRepository;
let googleProvider: FakeOAuthProvider;

function createApp(emailService: EmailService = new NoopEmailService()) {
  users = new InMemoryUserRepository();
  sessions = new InMemorySessionRepository(() => users.store);
  const hasher = new FakeHasher();

  const register = new RegisterUseCase(
    users,
    sessions,
    hasher,
    new InMemorySiteSettingsRepository(),
  );
  const audit = new NoopAuditLogger();
  const login = new LoginUseCase(users, sessions, hasher, audit);
  const logout = new LogoutUseCase(sessions, new FakeRealtimeNotifier());
  const getCurrentUser = new GetCurrentUserUseCase(sessions);
  const passwordResets = new InMemoryPasswordResetRepository();
  const updateProfile = new UpdateProfileUseCase(users, passwordResets);
  const changePassword = new ChangePasswordUseCase(
    users,
    hasher,
    sessions,
    new FakeRealtimeNotifier(),
    passwordResets,
  );
  const invitations = new InMemoryInvitationRepository(users);
  const acceptInvite = new AcceptInviteUseCase(users, sessions, invitations, hasher);
  const forgotPassword = new ForgotPasswordUseCase(users, passwordResets, emailService);
  const resetPassword = new ResetPasswordUseCase(
    users,
    sessions,
    passwordResets,
    hasher,
    new FakeRealtimeNotifier(),
  );
  const deleteAccount = new DeleteAccountUseCase(
    users,
    hasher,
    audit,
    new InMemoryWorkspaceRepository(),
    new FakeRealtimeNotifier(),
    () => {},
  );
  googleProvider = new FakeOAuthProvider();
  googleProvider.tokens = { ...googleProvider.tokens, scopes: GOOGLE_DRIVE_SCOPE };
  const googleAuth = new GoogleAuthUseCase(
    users,
    sessions,
    oauthTokens,
    new InMemorySiteSettingsRepository(),
    googleProvider,
    new InMemoryDriveBackupRepository(),
  );
  const githubAuth = new GitHubAuthUseCase(
    users,
    sessions,
    oauthTokens,
    new InMemorySiteSettingsRepository(),
    new FakeOAuthProvider(),
  );
  const unlinkOAuth = new UnlinkOAuthUseCase(
    users,
    oauthTokens,
    new InMemoryDriveBackupRepository(),
  );
  const requireAuth = createRequireAuth(getCurrentUser);

  const app = express();
  app.use(express.json());
  app.use(
    "/api/auth",
    createAuthRoutes(
      {
        register,
        login,
        logout,
        getCurrentUser,
        updateProfile,
        changePassword,
        acceptInvite,
        forgotPassword,
        resetPassword,
        deleteAccount,
        googleAuth,
        githubAuth,
        unlinkOAuth,
      },
      requireAuth,
    ),
  );
  return app;
}

beforeEach(() => {
  oauthTokens = new InMemoryOAuthTokenRepository();
  users = new InMemoryUserRepository();
  sessions = new InMemorySessionRepository(() => users.store);
});

test("register creates session cookie and returns user", async () => {
  const app = createApp();
  const res = await request(app).post("/api/auth/register").send({
    email: "user@example.com",
    name: "User",
    password: "password123",
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, "user@example.com");
  assert.ok(res.headers["set-cookie"]);
  assert.match(res.headers["set-cookie"][0], /drawhaus_session=/);
});

test("login with invalid credentials returns 401", async () => {
  const app = createApp();
  // Register first
  await request(app).post("/api/auth/register").send({
    email: "user@example.com",
    name: "User",
    password: "password123",
  });

  const res = await request(app).post("/api/auth/login").send({
    email: "user@example.com",
    password: "wrong-password",
  });

  assert.equal(res.status, 401);
});

test("me returns user when authenticated", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "auth@example.com",
    name: "Auth User",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const meRes = await request(app).get("/api/auth/me").set("Cookie", cookie);

  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.email, "auth@example.com");
});

test("logout clears session so me becomes unauthorized", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "logout@example.com",
    name: "Logout User",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const logoutRes = await request(app).post("/api/auth/logout").set("Cookie", cookie);
  assert.equal(logoutRes.status, 200);

  const meAfter = await request(app).get("/api/auth/me").set("Cookie", cookie);
  assert.equal(meAfter.status, 401);
});

// --- New integration tests ---

test("setup-status returns needsSetup true on fresh app, false after register", async () => {
  const app = createApp();

  const before = await request(app).get("/api/auth/setup-status");
  assert.equal(before.status, 200);
  assert.equal(before.body.needsSetup, true);

  await request(app).post("/api/auth/register").send({
    email: "setup@example.com",
    name: "Setup User",
    password: "password123",
  });

  const after = await request(app).get("/api/auth/setup-status");
  assert.equal(after.status, 200);
  assert.equal(after.body.needsSetup, false);
});

test("login success sets session cookie", async () => {
  const app = createApp();
  await request(app).post("/api/auth/register").send({
    email: "login@example.com",
    name: "Login User",
    password: "password123",
  });

  const res = await request(app).post("/api/auth/login").send({
    email: "login@example.com",
    password: "password123",
  });

  assert.equal(res.status, 200);
  assert.equal(res.body.user.email, "login@example.com");
  assert.ok(res.headers["set-cookie"]);
  assert.match(res.headers["set-cookie"][0], /drawhaus_session=/);
});

test("update profile changes name", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "profile@example.com",
    name: "Original",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app)
    .patch("/api/auth/me")
    .set("Cookie", cookie)
    .send({ name: "Updated" });

  assert.equal(res.status, 200);
  assert.equal(res.body.user.name, "Updated");
});

test("update profile rejects empty body", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "empty@example.com",
    name: "Empty",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app).patch("/api/auth/me").set("Cookie", cookie).send({});

  assert.equal(res.status, 400);
});

test("change password succeeds with correct current password", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "chpass@example.com",
    name: "ChPass User",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app)
    .post("/api/auth/change-password")
    .set("Cookie", cookie)
    .send({ currentPassword: "password123", newPassword: "newpass1234" });

  assert.equal(res.status, 200);
});

test("change password with a wrong current password says so and does not answer 401", async () => {
  const app = createApp();
  const { cookie } = await registerUser(app, "chwrong@example.com");

  const res = await request(app)
    .post("/api/auth/change-password")
    .set("Cookie", cookie)
    .send({ currentPassword: "wrong", newPassword: "newpass1234" });

  assert.equal(res.status, 403);
  assert.equal(res.body.error, "Current password is incorrect");
});

test("forgot password always returns 200 for nonexistent email", async () => {
  const app = createApp();
  const res = await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: "nonexistent@example.com" });

  assert.equal(res.status, 200);
});

test("forgot password with existing user returns 200", async () => {
  const app = createApp();
  await request(app).post("/api/auth/register").send({
    email: "forgot@example.com",
    name: "Forgot User",
    password: "password123",
  });

  const res = await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: "forgot@example.com" });

  assert.equal(res.status, 200);
});

for (const [problem, send] of [
  ["takes forever", () => new Promise<void>(() => {})],
  ["fails", () => Promise.reject(new Error("provider down"))],
] as const) {
  test(`forgot password answers an existing user the same when the email ${problem}`, async (t) => {
    const emailService = new NoopEmailService();
    const sent = t.mock.method(emailService, "sendPasswordResetEmail", send);
    const app = createApp(emailService);
    await registerUser(app, "forgot@example.com");

    const known = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "forgot@example.com" })
      .timeout(2_000);
    const unknown = await request(app)
      .post("/api/auth/forgot-password")
      .send({ email: "nonexistent@example.com" });

    assert.equal(known.status, 200);
    assert.deepEqual(known.body, unknown.body);
    assert.equal(sent.mock.callCount(), 1);
  });
}

test("forgot password says that it failed when no account can be looked up", async (t) => {
  const app = createApp();
  t.mock.method(users, "findByEmail", () => Promise.reject(new Error("database down")));

  const res = await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: "nonexistent@example.com" });

  assert.equal(res.status, 500);
});

test("invite resolve with invalid token returns 404", async () => {
  const app = createApp();
  const res = await request(app).get("/api/auth/invite/invalid-token");
  assert.equal(res.status, 404);
});

test("accept invite with invalid token returns 404", async () => {
  const app = createApp();
  const res = await request(app)
    .post("/api/auth/accept-invite")
    .send({ token: "invalid", name: "Test", password: "password123" });

  assert.equal(res.status, 404);
});

test("delete account with correct password", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "delete@example.com",
    name: "Delete User",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const deleteRes = await request(app)
    .delete("/api/auth/account")
    .set("Cookie", cookie)
    .send({ password: "password123" });

  assert.equal(deleteRes.status, 200);

  const meRes = await request(app).get("/api/auth/me").set("Cookie", cookie);
  assert.equal(meRes.status, 401);
});

test("delete account of the only admin returns 409 while other users exist", async () => {
  const app = createApp();
  const admin = await registerUser(app, "admin@example.com");
  await registerUser(app, "member@example.com");

  const res = await request(app)
    .delete("/api/auth/account")
    .set("Cookie", admin.cookie)
    .send({ password: "password123" });

  assert.equal(res.status, 409);
  assert.match(res.body.error, /an admin first/);
  const me = await request(app).get("/api/auth/me").set("Cookie", admin.cookie);
  assert.equal(me.status, 200);
});

test("delete account with a wrong password says so and does not answer 401", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "delwrong@example.com",
    name: "Del Wrong",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app)
    .delete("/api/auth/account")
    .set("Cookie", cookie)
    .send({ password: "wrong" });

  assert.equal(res.status, 403);
  assert.equal(res.body.error, "Password is incorrect");
});

test("Google OAuth returns 404 when not configured", async () => {
  const app = createApp();
  const res = await request(app).get("/api/auth/google").redirects(0);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "Google OAuth is not configured");
});

test("GitHub OAuth returns 404 when not configured", async () => {
  const app = createApp();
  const res = await request(app).get("/api/auth/github").redirects(0);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "GitHub OAuth is not configured");
});

test("Google callback redirects to error on invalid state", async () => {
  const app = createApp();
  const res = await request(app).get("/api/auth/google/callback?code=test&state=bad").redirects(0);

  assert.equal(res.status, 302);
  assert.ok(res.headers.location.includes("login?error=oauth_failed"));
});

test("GitHub callback redirects to error on invalid state", async () => {
  const app = createApp();
  const res = await request(app).get("/api/auth/github/callback?code=test&state=bad").redirects(0);

  assert.equal(res.status, 302);
  assert.ok(res.headers.location.includes("login?error=oauth_failed"));
});

async function registerUser(app: ReturnType<typeof createApp>, email: string) {
  const res = await request(app)
    .post("/api/auth/register")
    .send({ email, name: "User", password: "password123" });
  return {
    id: res.body.user.id as string,
    cookie: res.headers["set-cookie"][0].split(";")[0] as string,
  };
}

function oauthStateCookie(payload: Record<string, string>) {
  return `drawhaus_oauth_state=${encodeURIComponent(JSON.stringify({ csrf: "s", ...payload }))}`;
}

const userBoundFlows = [
  { provider: "github", flow: "link" },
  { provider: "google", flow: "link" },
  { provider: "google", flow: "drive" },
] as const;

for (const { provider, flow } of userBoundFlows) {
  const callback = `/api/auth/${provider}/callback?code=test&state=s`;

  test(`${provider} ${flow} callback ignores a user id in the state cookie`, async () => {
    const app = createApp();
    const victim = await registerUser(app, "victim@example.com");
    const attacker = await registerUser(app, "attacker@example.com");
    const forged = oauthStateCookie({ flow, userId: victim.id });

    await request(app).get(callback).set("Cookie", forged).redirects(0);
    await request(app).get(callback).set("Cookie", `${forged}; ${attacker.cookie}`).redirects(0);

    const stored = users.store.find((u) => u.id === victim.id);
    assert.equal(stored?.githubId ?? null, null);
    assert.equal(stored?.googleId ?? null, null);
    assert.equal(await oauthTokens.findByUserAndProvider(victim.id, provider), null);
  });

  test(`${provider} ${flow} callback rejects a request without a session`, async () => {
    const app = createApp();
    const res = await request(app)
      .get(callback)
      .set("Cookie", oauthStateCookie({ flow }))
      .redirects(0);

    assert.equal(res.status, 302);
    assert.match(res.headers.location, /link_error=|drive=error/);
  });

  test(`${provider} ${flow} callback rejects a disabled user`, async () => {
    const app = createApp();
    await registerUser(app, "admin@example.com");
    const user = await registerUser(app, "disabled@example.com");
    await users.adminUpdate(user.id, { disabled: true });

    const res = await request(app)
      .get(callback)
      .set("Cookie", `${oauthStateCookie({ flow })}; ${user.cookie}`)
      .redirects(0);

    assert.match(res.headers.location, /link_error=|drive=error/);
    assert.equal(await oauthTokens.findByUserAndProvider(user.id, provider), null);
  });

  test(`${provider} ${flow} callback applies to the signed-in user`, async () => {
    const app = createApp();
    const user = await registerUser(app, "owner@example.com");

    const res = await request(app)
      .get(callback)
      .set("Cookie", `${oauthStateCookie({ flow })}; ${user.cookie}`)
      .redirects(0);

    assert.match(res.headers.location, /linked=|drive=connected/);
    assert.ok(await oauthTokens.findByUserAndProvider(user.id, provider));
  });
}

for (const { reason, query, scopes } of [
  { reason: "Drive was unticked", query: "code=test", scopes: "openid email profile" },
  { reason: "the person cancelled", query: "error=access_denied", scopes: GOOGLE_DRIVE_SCOPE },
]) {
  test(`google drive callback says that access was denied when ${reason}`, async () => {
    const app = createApp();
    const user = await registerUser(app, "owner@example.com");
    googleProvider.tokens = { accessToken: "a", scopes };

    const res = await request(app)
      .get(`/api/auth/google/callback?${query}&state=s`)
      .set("Cookie", `${oauthStateCookie({ flow: "drive" })}; ${user.cookie}`)
      .redirects(0);

    assert.match(res.headers.location, /\/settings\?tab=integrations&drive=denied$/);
    assert.equal(await oauthTokens.findByUserAndProvider(user.id, "google"), null);
  });
}

test("link GitHub returns 404 when not configured", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "linkgh@example.com",
    name: "Link GH",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app).get("/api/auth/link/github").set("Cookie", cookie).redirects(0);

  assert.equal(res.status, 404);
});

test("link Google returns 404 when not configured", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "linkgoog@example.com",
    name: "Link Google",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app).get("/api/auth/link/google").set("Cookie", cookie).redirects(0);

  assert.equal(res.status, 404);
});

test("unlink invalid provider returns 400", async () => {
  const app = createApp();
  const registerRes = await request(app).post("/api/auth/register").send({
    email: "unlink@example.com",
    name: "Unlink User",
    password: "password123",
  });

  const cookie = registerRes.headers["set-cookie"][0].split(";")[0];
  const res = await request(app).delete("/api/auth/link/invalid").set("Cookie", cookie);

  assert.equal(res.status, 400);
});

test("protected routes reject unauthenticated requests", async () => {
  const app = createApp();

  const patchMe = await request(app).patch("/api/auth/me").send({ name: "Nope" });
  assert.equal(patchMe.status, 401);

  const changePass = await request(app)
    .post("/api/auth/change-password")
    .send({ currentPassword: "x", newPassword: "newpass1234" });
  assert.equal(changePass.status, 401);

  const deleteAcc = await request(app).delete("/api/auth/account").send({ password: "x" });
  assert.equal(deleteAcc.status, 401);
});
