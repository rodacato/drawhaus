import { beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import express, { type RequestHandler } from "express";
import request from "supertest";
import { CheckMaintenanceUseCase } from "../../application/use-cases/admin/check-maintenance";
import { GitHubAuthUseCase } from "../../application/use-cases/auth/github-auth";
import { GoogleAuthUseCase } from "../../application/use-cases/auth/google-auth";
import { config } from "../../infrastructure/config";
import { createMaintenanceGate } from "../../infrastructure/http/middleware/maintenance";
import { createAuthRoutes } from "../../infrastructure/http/routes/auth.routes";
import { FakeOAuthProvider } from "../fakes/fake-oauth-provider";
import { InMemoryDriveBackupRepository } from "../fakes/in-memory-drive-backup-repository";
import { InMemoryOAuthTokenRepository } from "../fakes/in-memory-oauth-token-repository";
import { InMemorySessionRepository } from "../fakes/in-memory-session-repository";
import { InMemorySiteSettingsRepository } from "../fakes/in-memory-site-settings-repository";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";

let users: InMemoryUserRepository;
let sessions: InMemorySessionRepository;
let settings: InMemorySiteSettingsRepository;
let app: express.Express;

beforeEach(() => {
  users = new InMemoryUserRepository();
  sessions = new InMemorySessionRepository(() => users.store);
  settings = new InMemorySiteSettingsRepository();
  settings.current.maintenanceMode = true;
  const gate = createMaintenanceGate(new CheckMaintenanceUseCase(settings, sessions));
  const reached: RequestHandler = (_req, res) => {
    res.json({ reached: true });
  };
  app = express();
  for (const path of ["/api", "/v1", "/mcp"]) app.use(path, gate, reached);
});

async function cookieOf(role: "user" | "admin", disabled = false): Promise<string> {
  const user = await users.create({ email: `${role}@example.com`, name: role, passwordHash: "x" });
  const stored = users.store.find(({ id }) => id === user.id)!;
  Object.assign(stored, { role, disabled });
  return `${config.cookieName}=${(await sessions.create(user.id)).token}`;
}

describe("maintenance mode", () => {
  test("answers 503 with a message and when to come back, to the API, /v1 and MCP", async () => {
    const cookie = await cookieOf("user");

    for (const path of ["/api/diagrams", "/v1/diagrams", "/mcp"]) {
      const res = await request(app).post(path).set("Cookie", cookie);

      assert.equal(res.status, 503, path);
      assert.equal(res.headers["retry-after"], "300");
      assert.match(res.body.error, /under maintenance/);
      assert.equal(res.body.code, "maintenance");
    }
  });

  test("lets anybody sign in, but not sign up or change anything", async () => {
    const status = async (method: "get" | "post" | "patch" | "delete", path: string) =>
      (await request(app)[method](`/api/auth/${path}`)).status;

    assert.equal(await status("post", "login"), 200);
    assert.equal(await status("post", "logout"), 200);
    assert.equal(await status("get", "me"), 200);
    assert.equal(await status("get", "google"), 200);
    assert.equal(await status("get", "reset-password/token"), 200);
    assert.equal(await status("post", "register"), 503);
    assert.equal(await status("patch", "me"), 503);
    assert.equal(await status("delete", "google"), 503);
    assert.equal(await status("post", "login/../register"), 503);
  });

  test("does not stop an admin, who can turn it off for everybody at once", async () => {
    const admin = await cookieOf("admin");
    const user = await cookieOf("user");
    const patch = (cookie: string) =>
      request(app).patch("/api/admin/settings").set("Cookie", cookie);

    assert.equal((await patch(admin)).status, 200);
    assert.equal((await patch(user)).status, 503);

    await settings.update({ maintenanceMode: false });
    assert.equal((await patch(user)).status, 200);
  });

  describe("on the way back from Google or GitHub", () => {
    const callback = (provider: string, flow: string, session = "") => {
      const state = encodeURIComponent(JSON.stringify({ csrf: "s", flow }));
      return request(app)
        .get(`/api/auth/${provider}/callback?code=x&state=s`)
        .set("Cookie", `drawhaus_oauth_state=${state}; ${session}`)
        .redirects(0);
    };

    for (const [provider, flow] of [
      ["google", "link"],
      ["google", "drive"],
      ["github", "link"],
    ]) {
      test(`does not let the ${flow} flow of ${provider} finish, except for an admin`, async () => {
        const user = await callback(provider, flow, await cookieOf("user"));
        assert.equal(user.status, 302);
        assert.equal(user.headers.location, `${config.frontendUrl}/login?error=maintenance`);

        assert.equal((await callback(provider, flow, await cookieOf("admin"))).status, 200);
      });
    }

    test("lets a sign-in finish", async () => {
      assert.equal((await callback("google", "login")).status, 200);
      assert.equal((await callback("github", "login")).status, 200);
    });
  });

  for (const path of ["google/drive", "link/google", "link/github"]) {
    test(`answers ${path} with a page, because the browser opens it as one`, async () => {
      const open = (cookie: string) =>
        request(app).get(`/api/auth/${path}`).set("Cookie", cookie).redirects(0);
      const ended = await cookieOf("user");
      sessions.sessions = [];
      for (const cookie of [ended, await cookieOf("user")]) {
        const res = await open(cookie);
        assert.equal(res.status, 302);
        assert.equal(res.headers.location, `${config.frontendUrl}/login?error=maintenance`);
      }
      assert.equal((await open(await cookieOf("admin"))).status, 200);
    });
  }

  describe("signing in with Google or GitHub", () => {
    for (const provider of ["google", "github"] as const) {
      test(`${provider} lets an existing account in, and creates no new one`, async () => {
        const oauth = new FakeOAuthProvider();
        const repos = [users, sessions, new InMemoryOAuthTokenRepository(), settings] as const;
        const useCases = {
          googleAuth: new GoogleAuthUseCase(...repos, oauth, new InMemoryDriveBackupRepository()),
          githubAuth: new GitHubAuthUseCase(...repos, oauth),
        };
        const auth = express();
        auth.use("/api/auth", createAuthRoutes(useCases as never, (() => {}) as never));
        const comeBackAs = (providerId: string) => {
          oauth.profile = {
            providerId,
            email: `${providerId}@example.com`,
            name: "Ana",
            avatarUrl: null,
          };
          const state = encodeURIComponent(JSON.stringify({ csrf: "s", flow: "login" }));
          return request(auth)
            .get(`/api/auth/${provider}/callback?code=x&state=s`)
            .set("Cookie", `drawhaus_oauth_state=${state}`)
            .redirects(0);
        };
        await users.create({
          email: "known@example.com",
          name: "Ana",
          passwordHash: null,
          [provider === "google" ? "googleId" : "githubId"]: "known",
        });

        assert.match((await comeBackAs("known")).headers.location, /\/dashboard$/);
        assert.match((await comeBackAs("new")).headers.location, /\/login\?error=maintenance$/);
        assert.equal(users.store.length, 1);
      });
    }
  });

  test("sends whoever comes with an ended session to sign in, and keeps public routes closed", async () => {
    const cookie = await cookieOf("admin");
    sessions.sessions = [];
    const answer = async (method: "get" | "post" | "put" | "delete", path: string) =>
      (await request(app)[method](path).set("Cookie", cookie)).status;

    assert.equal(await answer("get", "/api/admin/settings"), 401);
    assert.equal(await answer("get", "/api/workspaces"), 401);
    assert.equal(await answer("delete", "/api/share/link/token"), 401);
    for (const [method, path] of [
      ["get", "/api/share/link/token"],
      ["get", "/api/share/LINK/token/"],
      ["get", "/api/board-files/shared/token/file"],
      ["put", "/api/board-files/shared/token/file"],
      ["get", "/api/workspaces/invite/token"],
      ["get", "/api/auth/invite/token"],
      ["post", "/api/auth/register"],
      ["post", "/api/auth/accept-invite"],
      ["get", "/v1/diagrams"],
      ["post", "/mcp"],
    ] as const) {
      assert.equal(await answer(method, path), 503, path);
    }
    assert.equal((await request(app).get("/api/admin/settings")).status, 503, "without a cookie");
  });

  test("stops an admin whose account is disabled", async () => {
    const res = await request(app)
      .get("/api/diagrams")
      .set("Cookie", await cookieOf("admin", true));

    assert.equal(res.status, 503);
  });
});
