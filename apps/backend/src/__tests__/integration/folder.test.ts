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
import { CreateFolderUseCase } from "../../application/use-cases/folders/create-folder";
import { ListFoldersUseCase } from "../../application/use-cases/folders/list-folders";
import { UpdateFolderUseCase } from "../../application/use-cases/folders/update-folder";
import { DeleteFolderUseCase } from "../../application/use-cases/folders/delete-folder";
import { createAuthRoutes } from "../../infrastructure/http/routes/auth.routes";
import { createFolderRoutes } from "../../infrastructure/http/routes/folder.routes";
import { createRequireAuth } from "../../infrastructure/http/middleware/require-auth";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../fakes/in-memory-session-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemoryInvitationRepository } from "../fakes/in-memory-invitation-repository";
import { InMemoryPasswordResetRepository } from "../fakes/in-memory-password-reset-repository";
import { InMemoryOAuthTokenRepository } from "../fakes/in-memory-oauth-token-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";
import { NoopEmailService } from "../fakes/noop-email-service";
import { FakeHasher } from "../fakes/fake-hasher";
import { NoopAuditLogger } from "../fakes/noop-audit-logger";
import { InMemoryDriveBackupRepository } from "../fakes/in-memory-drive-backup-repository";
import { InMemorySiteSettingsRepository } from "../fakes/in-memory-site-settings-repository";
import { FakeOAuthProvider } from "../fakes/fake-oauth-provider";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";

let folders: InMemoryFolderRepository;
let workspaces: InMemoryWorkspaceRepository;

function createApp() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(() => users.store);
  folders = new InMemoryFolderRepository();
  workspaces = new InMemoryWorkspaceRepository();
  const hasher = new FakeHasher();

  const getCurrentUser = new GetCurrentUserUseCase(sessions);
  const requireAuth = createRequireAuth(getCurrentUser);

  const app = express();
  app.use(express.json());

  const invitations = new InMemoryInvitationRepository(users);
  const passwordResets = new InMemoryPasswordResetRepository();
  const emailService = new NoopEmailService();
  app.use(
    "/api/auth",
    createAuthRoutes(
      {
        register: new RegisterUseCase(
          users,
          sessions,
          hasher,
          new InMemorySiteSettingsRepository(),
        ),
        login: new LoginUseCase(users, sessions, hasher, new NoopAuditLogger()),
        logout: new LogoutUseCase(sessions, new FakeRealtimeNotifier()),
        getCurrentUser,
        updateProfile: new UpdateProfileUseCase(users, passwordResets),
        changePassword: new ChangePasswordUseCase(
          users,
          hasher,
          sessions,
          new FakeRealtimeNotifier(),
          passwordResets,
        ),
        acceptInvite: new AcceptInviteUseCase(users, sessions, invitations, hasher),
        forgotPassword: new ForgotPasswordUseCase(users, passwordResets, emailService),
        resetPassword: new ResetPasswordUseCase(
          users,
          sessions,
          passwordResets,
          hasher,
          new FakeRealtimeNotifier(),
        ),
        deleteAccount: new DeleteAccountUseCase(
          users,
          hasher,
          new NoopAuditLogger(),
          workspaces,
          new FakeRealtimeNotifier(),
          () => {},
        ),
        googleAuth: new GoogleAuthUseCase(
          users,
          sessions,
          new InMemoryOAuthTokenRepository(),
          new InMemorySiteSettingsRepository(),
          new FakeOAuthProvider(),
          new InMemoryDriveBackupRepository(),
        ),
        githubAuth: new GitHubAuthUseCase(
          users,
          sessions,
          new InMemoryOAuthTokenRepository(),
          new InMemorySiteSettingsRepository(),
          new FakeOAuthProvider(),
        ),
        unlinkOAuth: new UnlinkOAuthUseCase(
          users,
          new InMemoryOAuthTokenRepository(),
          new InMemoryDriveBackupRepository(),
        ),
      },
      requireAuth,
    ),
  );

  app.use(
    "/api/folders",
    createFolderRoutes(
      {
        create: new CreateFolderUseCase(folders, workspaces),
        list: new ListFoldersUseCase(folders, workspaces),
        update: new UpdateFolderUseCase(folders, workspaces),
        delete: new DeleteFolderUseCase(folders, workspaces),
      },
      requireAuth,
    ),
  );

  return app;
}

async function registerAndGetCookie(app: express.Express, email: string) {
  const res = await request(app)
    .post("/api/auth/register")
    .send({
      email,
      name: email.split("@")[0],
      password: "password123",
    });
  return res.headers["set-cookie"][0].split(";")[0];
}

beforeEach(() => {
  folders = new InMemoryFolderRepository();
  workspaces = new InMemoryWorkspaceRepository();
});

test("POST /api/folders without a workspace creates it in the personal one", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fcreate@example.com");

  const res = await request(app)
    .post("/api/folders")
    .set("Cookie", cookie)
    .send({ name: "Sketches" });

  assert.equal(res.status, 201);
  assert.equal(res.body.folder.name, "Sketches");
  const [personal] = workspaces.store;
  assert.ok(personal.isPersonal);
  assert.equal(res.body.folder.workspaceId, personal.id);
  assert.ok(res.body.folder.id);
});

test("GET /api/folders lists user folders", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "flist@example.com");

  await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "A" });
  await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "B" });

  const res = await request(app).get("/api/folders").set("Cookie", cookie);
  assert.equal(res.status, 200);
  assert.equal(res.body.folders.length, 2);
  const names = res.body.folders.map((f: { name: string }) => f.name).sort();
  assert.deepEqual(names, ["A", "B"]);
});

test("GET /api/folders lists the folders of every workspace of the person, and no other", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fall@example.com");
  const own = await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "Own" });
  const { ownerId } = own.body.folder;
  const team = await workspaces.create({ name: "Team", ownerId: "team-owner" });
  await workspaces.addMember(team.id, ownerId, "viewer");
  const other = await workspaces.create({ name: "Other", ownerId: "team-owner" });
  await folders.create({ ownerId: "team-owner", workspaceId: team.id, name: "Of the team" });
  await folders.create({ ownerId: "team-owner", workspaceId: other.id, name: "Of others" });

  const names = async () => {
    const res = await request(app).get("/api/folders").set("Cookie", cookie);
    return res.body.folders.map((f: { name: string }) => f.name).sort();
  };

  assert.deepEqual(await names(), ["Of the team", "Own"]);
  await workspaces.removeMember(team.id, "team-owner", ownerId);
  assert.deepEqual(await names(), ["Own"]);
});

test("PATCH /api/folders/:id changes the mark, keeps the rest and takes it back", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fmark@example.com");
  const { folder } = (
    await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "Mine" })
  ).body;
  assert.deepEqual([folder.color, folder.letters, folder.icon], [null, null, null]);
  const patch = (body: object) =>
    request(app).patch(`/api/folders/${folder.id}`).set("Cookie", cookie).send(body);

  const marked = await patch({ color: "#8b5cf6", letters: "Ñ2", icon: "terminal" });
  assert.equal(marked.status, 200);
  const { name, color, letters, icon } = marked.body.folder;
  assert.deepEqual([name, color, letters, icon], ["Mine", "#8b5cf6", "Ñ2", "terminal"]);

  const cleared = (await patch({ icon: null })).body.folder;
  assert.deepEqual([cleared.color, cleared.letters, cleared.icon], ["#8b5cf6", "Ñ2", null]);
});

test("PATCH /api/folders/:id rejects a mark that the app could not draw", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fbadmark@example.com");
  const { folder } = (
    await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "Mine" })
  ).body;

  for (const body of [
    {},
    { color: "red;position:fixed" },
    { color: "#fff" },
    { letters: "ABCD" },
    { letters: "" },
    { letters: "🎡" },
    { icon: "../x" },
  ]) {
    const res = await request(app)
      .patch(`/api/folders/${folder.id}`)
      .set("Cookie", cookie)
      .send(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
});

test("PATCH /api/folders/:id renames a folder owned by the user", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "frename@example.com");

  const createRes = await request(app)
    .post("/api/folders")
    .set("Cookie", cookie)
    .send({ name: "Old" });
  const folderId = createRes.body.folder.id as string;

  const res = await request(app)
    .patch(`/api/folders/${folderId}`)
    .set("Cookie", cookie)
    .send({ name: "New" });

  assert.equal(res.status, 200);
  assert.equal(res.body.folder.name, "New");
});

test("PATCH /api/folders/:id returns 404 for unknown folder", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "f404@example.com");

  const res = await request(app)
    .patch("/api/folders/00000000-0000-0000-0000-000000000000")
    .set("Cookie", cookie)
    .send({ name: "X" });

  assert.equal(res.status, 404);
});

test("PATCH /api/folders/:id returns 404 when the folder is deleted during the save", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fgone@example.com");
  const { folder } = (
    await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "Mine" })
  ).body;
  const update = folders.update.bind(folders);
  folders.update = async (id, changes) => {
    await folders.delete(id);
    return update(id, changes);
  };

  const res = await request(app)
    .patch(`/api/folders/${folder.id}`)
    .set("Cookie", cookie)
    .send({ name: "New" });

  assert.equal(res.status, 404);
});

test("PATCH /api/folders/:id returns 403 when not owner", async () => {
  const app = createApp();
  const ownerCookie = await registerAndGetCookie(app, "fowner@example.com");
  const intruderCookie = await registerAndGetCookie(app, "fintruder@example.com");

  const createRes = await request(app)
    .post("/api/folders")
    .set("Cookie", ownerCookie)
    .send({ name: "Mine" });
  const folderId = createRes.body.folder.id as string;

  const res = await request(app)
    .patch(`/api/folders/${folderId}`)
    .set("Cookie", intruderCookie)
    .send({ name: "Hacked" });

  assert.equal(res.status, 403);
});

test("DELETE /api/folders/:id deletes folder owned by user", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fdel@example.com");

  const createRes = await request(app)
    .post("/api/folders")
    .set("Cookie", cookie)
    .send({ name: "Trash" });
  const folderId = createRes.body.folder.id as string;

  const res = await request(app).delete(`/api/folders/${folderId}`).set("Cookie", cookie);
  assert.equal(res.status, 200);
  assert.equal(res.body.success, true);

  const list = await request(app).get("/api/folders").set("Cookie", cookie);
  assert.equal(list.body.folders.length, 0);
});

test("DELETE /api/folders/:id returns 403 when not owner", async () => {
  const app = createApp();
  const ownerCookie = await registerAndGetCookie(app, "fdelo@example.com");
  const intruderCookie = await registerAndGetCookie(app, "fdeli@example.com");

  const createRes = await request(app)
    .post("/api/folders")
    .set("Cookie", ownerCookie)
    .send({ name: "Keep" });
  const folderId = createRes.body.folder.id as string;

  const res = await request(app).delete(`/api/folders/${folderId}`).set("Cookie", intruderCookie);
  assert.equal(res.status, 403);
});

test("a folder in a workspace is changed by who made it, and only while they are in it", async () => {
  const app = createApp();
  const makerCookie = await registerAndGetCookie(app, "fmaker@example.com");
  const { ownerId } = (
    await request(app).post("/api/folders").set("Cookie", makerCookie).send({ name: "Own" })
  ).body.folder;
  const ws = await workspaces.create({ name: "Team", ownerId: "team-owner" });
  await workspaces.addMember(ws.id, ownerId, "editor");
  const folder = await folders.create({ ownerId, workspaceId: ws.id, name: "Team's" });
  const rename = () =>
    request(app)
      .patch(`/api/folders/${folder.id}`)
      .set("Cookie", makerCookie)
      .send({ name: "New" });

  assert.equal((await rename()).status, 200);

  await workspaces.removeMember(ws.id, ownerId, ownerId);

  assert.equal((await rename()).status, 403);
  const deletion = await request(app)
    .delete(`/api/folders/${folder.id}`)
    .set("Cookie", makerCookie);
  assert.equal(deletion.status, 403);
  assert.ok(await folders.findById(folder.id));
});

test("POST /api/folders rejects empty name with 400", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fempty@example.com");

  const res = await request(app).post("/api/folders").set("Cookie", cookie).send({ name: "" });

  assert.equal(res.status, 400);
});

test("POST /api/folders rejects non-uuid workspaceId with 400", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fbadws@example.com");

  const res = await request(app)
    .post("/api/folders")
    .set("Cookie", cookie)
    .send({ name: "X", workspaceId: "not-a-uuid" });

  assert.equal(res.status, 400);
});

test("POST /api/folders returns 403 when user is not member of workspace", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "fwsforbid@example.com");

  const ws = await workspaces.create({ name: "Other", ownerId: "other-user-id" });

  const res = await request(app)
    .post("/api/folders")
    .set("Cookie", cookie)
    .send({ name: "X", workspaceId: ws.id });

  assert.equal(res.status, 403);
});

test("GET /api/folders without auth returns 401", async () => {
  const app = createApp();
  const res = await request(app).get("/api/folders");
  assert.equal(res.status, 401);
});

test("POST /api/folders without auth returns 401", async () => {
  const app = createApp();
  const res = await request(app).post("/api/folders").send({ name: "X" });
  assert.equal(res.status, 401);
});
