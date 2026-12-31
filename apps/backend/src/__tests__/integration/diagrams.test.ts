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
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { GetDiagramUseCase } from "../../application/use-cases/diagrams/get-diagram";
import { ListDiagramsUseCase } from "../../application/use-cases/diagrams/list-diagrams";
import { UpdateDiagramUseCase } from "../../application/use-cases/diagrams/update-diagram";
import { SaveSceneUseCase } from "../../application/use-cases/realtime/save-scene";
import { DeleteDiagramUseCase } from "../../application/use-cases/diagrams/delete-diagram";
import { SearchDiagramsUseCase } from "../../application/use-cases/diagrams/search-diagrams";
import { UpdateThumbnailUseCase } from "../../application/use-cases/diagrams/update-thumbnail";
import { ToggleStarUseCase } from "../../application/use-cases/diagrams/toggle-star";
import { DuplicateDiagramUseCase } from "../../application/use-cases/diagrams/duplicate-diagram";
import { MoveDiagramUseCase } from "../../application/use-cases/folders/move-diagram";
import { createAuthRoutes } from "../../infrastructure/http/routes/auth.routes";
import { createDiagramRoutes } from "../../infrastructure/http/routes/diagram.routes";
import { createRequireAuth } from "../../infrastructure/http/middleware/require-auth";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../fakes/in-memory-session-repository";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryBoardFileRepository } from "../fakes/in-memory-board-file-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemoryShareRepository } from "../fakes/in-memory-share-repository";
import { FakeHasher } from "../fakes/fake-hasher";
import { InMemoryInvitationRepository } from "../fakes/in-memory-invitation-repository";
import { InMemoryPasswordResetRepository } from "../fakes/in-memory-password-reset-repository";
import { InMemoryOAuthTokenRepository } from "../fakes/in-memory-oauth-token-repository";
import { NoopEmailService } from "../fakes/noop-email-service";
import { GoogleAuthUseCase } from "../../application/use-cases/auth/google-auth";
import { GitHubAuthUseCase } from "../../application/use-cases/auth/github-auth";
import { UnlinkOAuthUseCase } from "../../application/use-cases/auth/unlink-oauth";
import { TransferDiagramOwnershipUseCase } from "../../application/use-cases/diagrams/transfer-ownership";
import { NoopAuditLogger } from "../fakes/noop-audit-logger";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";
import { InMemoryDriveBackupRepository } from "../fakes/in-memory-drive-backup-repository";
import { InMemorySiteSettingsRepository } from "../fakes/in-memory-site-settings-repository";
import { FakeOAuthProvider } from "../fakes/fake-oauth-provider";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";

let diagrams: InMemoryDiagramRepository;
let boardNotifier: FakeRealtimeNotifier;

function createApp() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(() => users.store);
  diagrams = new InMemoryDiagramRepository();
  boardNotifier = new FakeRealtimeNotifier();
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
          new InMemoryWorkspaceRepository(),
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
  const folders = new InMemoryFolderRepository();
  const workspaces = new InMemoryWorkspaceRepository();
  const create = new CreateDiagramUseCase(diagrams, workspaces, folders);
  app.use(
    "/api/diagrams",
    createDiagramRoutes(
      {
        create,
        get: new GetDiagramUseCase(diagrams, diagrams.scenes),
        list: new ListDiagramsUseCase(diagrams),
        search: new SearchDiagramsUseCase(diagrams),
        update: new UpdateDiagramUseCase(diagrams, diagrams.scenes),
        saveScene: new SaveSceneUseCase(
          diagrams.scenes,
          diagrams,
          new InMemoryShareRepository(),
          undefined,
          boardNotifier,
        ),
        updateThumbnail: new UpdateThumbnailUseCase(diagrams),
        delete: new DeleteDiagramUseCase(diagrams, workspaces, new FakeRealtimeNotifier()),
        toggleStar: new ToggleStarUseCase(diagrams),
        duplicate: new DuplicateDiagramUseCase(
          diagrams,
          diagrams.scenes,
          workspaces,
          folders,
          new InMemoryBoardFileRepository(),
          create,
        ),
        move: new MoveDiagramUseCase(diagrams, folders, workspaces, new FakeRealtimeNotifier()),
        transferOwnership: new TransferDiagramOwnershipUseCase(
          diagrams,
          workspaces,
          users,
          new NoopAuditLogger(),
          new FakeRealtimeNotifier(),
        ),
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
  diagrams = new InMemoryDiagramRepository();
});

test("diagram CRUD works for owner", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "owner@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Roadmap" });
  assert.equal(createRes.status, 201);
  const diagramId = createRes.body.diagram.id as string;

  const listRes = await request(app).get("/api/diagrams").set("Cookie", cookie);
  assert.equal(listRes.status, 200);
  assert.equal(listRes.body.diagrams.length, 1);
  assert.equal(listRes.body.diagrams[0].title, "Roadmap");

  const getRes = await request(app).get(`/api/diagrams/${diagramId}`).set("Cookie", cookie);
  assert.equal(getRes.status, 200);
  assert.equal(getRes.body.diagram.id, diagramId);

  const patchRes = await request(app)
    .patch(`/api/diagrams/${diagramId}`)
    .set("Cookie", cookie)
    .send({ title: "Roadmap v2", elements: [{ id: "el-1" }] });
  assert.equal(patchRes.status, 200);
  assert.equal(patchRes.body.diagram.title, "Roadmap v2");

  const deleteRes = await request(app).delete(`/api/diagrams/${diagramId}`).set("Cookie", cookie);
  assert.equal(deleteRes.status, 200);

  const listAfter = await request(app).get("/api/diagrams").set("Cookie", cookie);
  assert.equal(listAfter.body.diagrams.length, 0);
});

test("membership and permissions are enforced", async () => {
  const app = createApp();
  const ownerCookie = await registerAndGetCookie(app, "owner@example.com");
  const memberCookie = await registerAndGetCookie(app, "member@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", ownerCookie)
    .send({ title: "Shared board" });
  assert.equal(createRes.status, 201);
  const diagramId = createRes.body.diagram.id as string;

  // Add member as viewer
  // memberUserId was unused placeholder — removed
  // We need to find the member's user ID from the session repository
  // For simplicity, add member directly to diagrams repo
  const memberRes = await request(app).get("/api/auth/me").set("Cookie", memberCookie);
  const memberId = memberRes.body.user.id as string;
  diagrams.members.push({ diagramId, userId: memberId, role: "viewer" });

  // Viewer can see but not edit
  const memberGet = await request(app)
    .get(`/api/diagrams/${diagramId}`)
    .set("Cookie", memberCookie);
  assert.equal(memberGet.status, 200);

  const viewerPatch = await request(app)
    .patch(`/api/diagrams/${diagramId}`)
    .set("Cookie", memberCookie)
    .send({ title: "Nope" });
  assert.equal(viewerPatch.status, 403);

  // Upgrade to editor
  diagrams.members[diagrams.members.length - 1].role = "editor";
  const editorPatch = await request(app)
    .patch(`/api/diagrams/${diagramId}`)
    .set("Cookie", memberCookie)
    .send({ title: "Edited by member" });
  assert.equal(editorPatch.status, 200);
  assert.equal(editorPatch.body.diagram.title, "Edited by member");

  // Non-owner cannot delete
  const memberDelete = await request(app)
    .delete(`/api/diagrams/${diagramId}`)
    .set("Cookie", memberCookie);
  assert.equal(memberDelete.status, 403);
});

test("unauthenticated requests are blocked", async () => {
  const app = createApp();
  const res = await request(app).get("/api/diagrams");
  assert.equal(res.status, 401);
});

test("a search needs a query of a sane length, without null bytes", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "search-length@example.com");
  const search = (q: string) =>
    request(app).get("/api/diagrams/search").query({ q }).set("Cookie", cookie);

  assert.equal((await search("a".repeat(200))).status, 200);
  assert.equal((await search("a".repeat(201))).status, 400);
  assert.equal((await search("  ")).status, 400);
  assert.equal((await search("a\0b")).status, 400);
});

test("search diagrams", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "search@example.com");

  await request(app).post("/api/diagrams").set("Cookie", cookie).send({ title: "Alpha Design" });
  await request(app).post("/api/diagrams").set("Cookie", cookie).send({ title: "Beta Plan" });

  const res = await request(app).get("/api/diagrams/search?q=alpha").set("Cookie", cookie);
  assert.equal(res.status, 200);
  assert.equal(res.body.diagrams.length, 1);
  assert.equal(res.body.diagrams[0].title, "Alpha Design");
});

test("search with empty query returns 400", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "search400@example.com");

  const res = await request(app).get("/api/diagrams/search").set("Cookie", cookie);
  assert.equal(res.status, 400);
});

test("update thumbnail", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "thumb@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Thumb" });
  const diagramId = createRes.body.diagram.id as string;

  const res = await request(app)
    .put(`/api/diagrams/${diagramId}/thumbnail`)
    .set("Cookie", cookie)
    .send({ thumbnail: "data:image/png;base64,abc" });
  assert.equal(res.status, 200);
});

test("move diagram to folder", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "move@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Movable" });
  const diagramId = createRes.body.diagram.id as string;

  const res = await request(app)
    .post(`/api/diagrams/${diagramId}/move`)
    .set("Cookie", cookie)
    .send({ folderId: null });
  assert.equal(res.status, 200);
});

test("toggle star", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "star@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Starrable" });
  const diagramId = createRes.body.diagram.id as string;

  const starOn = await request(app)
    .patch(`/api/diagrams/${diagramId}/star`)
    .set("Cookie", cookie)
    .send({ starred: true });
  assert.equal(starOn.status, 200);

  const starOff = await request(app)
    .patch(`/api/diagrams/${diagramId}/star`)
    .set("Cookie", cookie)
    .send({ starred: false });
  assert.equal(starOff.status, 200);
});

test("a star is personal, wherever the diagram shows", async () => {
  const app = createApp();
  const owner = await registerAndGetCookie(app, "star-owner@example.com");
  const viewer = await registerAndGetCookie(app, "star-viewer@example.com");
  const { body: me } = await request(app).get("/api/auth/me").set("Cookie", viewer);
  const { body } = await request(app)
    .post("/api/diagrams")
    .set("Cookie", owner)
    .send({ title: "Roadmap" });
  const id = body.diagram.id as string;
  assert.equal(body.diagram.starred, false);
  diagrams.members.push({ diagramId: id, userId: me.user.id, role: "editor" });
  const star = (cookie: string, starred: boolean) =>
    request(app).patch(`/api/diagrams/${id}/star`).set("Cookie", cookie).send({ starred });
  const shown = async (cookie: string) => {
    const as = (path: string) => request(app).get(`/api/diagrams${path}`).set("Cookie", cookie);
    const rename = request(app)
      .patch(`/api/diagrams/${id}`)
      .set("Cookie", cookie)
      .send({ title: "Roadmap" });
    return [
      (await as("")).body.diagrams[0].starred,
      (await as("/search?q=roadmap")).body.diagrams[0].starred,
      (await as(`/${id}`)).body.diagram.starred,
      (await rename).body.diagram.starred,
    ];
  };

  await star(owner, true);
  await star(viewer, false);

  assert.deepEqual(await shown(owner), [true, true, true, true]);
  assert.deepEqual(await shown(viewer), [false, false, false, false]);
});

test("toggle star without boolean returns 400", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "starbad@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "NoStar" });
  const diagramId = createRes.body.diagram.id as string;

  const res = await request(app)
    .patch(`/api/diagrams/${diagramId}/star`)
    .set("Cookie", cookie)
    .send({});
  assert.equal(res.status, 400);
});

test("duplicate diagram", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "dup@example.com");

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Original" });
  const originalId = createRes.body.diagram.id as string;

  const res = await request(app)
    .post(`/api/diagrams/${originalId}/duplicate`)
    .set("Cookie", cookie);
  assert.equal(res.status, 201);
  assert.notEqual(res.body.diagram.id, originalId);
});

test("duplicate copies the board's content, not the diagram row's stale copy", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "dup-board@example.com");
  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Original", elements: [{ id: "row-1", type: "rectangle" }] });
  const originalId = createRes.body.diagram.id as string;
  const board = [{ id: "board-1", type: "ellipse" }];
  await diagrams.scenes.create({
    diagramId: originalId,
    name: "Scene 1",
    sortOrder: 0,
    elements: board,
  });

  const res = await request(app)
    .post(`/api/diagrams/${originalId}/duplicate`)
    .set("Cookie", cookie);

  assert.equal(res.status, 201);
  assert.deepEqual(res.body.diagram.elements, board);
});

test("a diagram in a personal workspace cannot be transferred to somebody who is not in it", async () => {
  const app = createApp();
  const cookie1 = await registerAndGetCookie(app, "owner1@example.com");
  const cookie2 = await registerAndGetCookie(app, "owner2@example.com");

  const meRes = await request(app).get("/api/auth/me").set("Cookie", cookie2);
  const user2Id = meRes.body.user.id as string;

  const createRes = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie1)
    .send({ title: "Mine" });
  const diagramId = createRes.body.diagram.id as string;

  const res = await request(app)
    .post("/api/diagrams/transfer-ownership")
    .set("Cookie", cookie1)
    .send({ diagramIds: [diagramId], newOwnerId: user2Id });
  assert.equal(res.status, 403);
});

test("validation rejects invalid UUID in params", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "uuid@example.com");

  const res = await request(app).get("/api/diagrams/not-a-uuid").set("Cookie", cookie);
  assert.equal(res.status, 400);
});

test("list diagrams with folderId=null filter", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "folder@example.com");

  await request(app).post("/api/diagrams").set("Cookie", cookie).send({ title: "Root diagram" });

  const res = await request(app).get("/api/diagrams?folderId=null").set("Cookie", cookie);
  assert.equal(res.status, 200);
  assert.ok(res.body.diagrams.length >= 1);
});

test("create diagram with all optional fields", async () => {
  const app = createApp();
  const cookie = await registerAndGetCookie(app, "full@example.com");

  const res = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Full", elements: [{ id: "e1" }], appState: { theme: "dark" } });
  assert.equal(res.status, 201);
});

async function boardOf(app: express.Express, email: string) {
  const cookie = await registerAndGetCookie(app, email);
  const created = await request(app)
    .post("/api/diagrams")
    .set("Cookie", cookie)
    .send({ title: "Board" });
  const diagramId = created.body.diagram.id as string;
  const scene = await diagrams.scenes.create({
    diagramId,
    name: "Scene 1",
    sortOrder: 0,
    elements: [{ id: "teammate", version: 1 }],
  });
  const save = (body: object, as = cookie) =>
    request(app).post(`/api/diagrams/${diagramId}/scene`).set("Cookie", as).send(body);
  return { diagramId, scene, save };
}

const mine = { elements: [{ id: "mine", version: 1 }], appState: {} };

test("a save outside the room keeps what others saved and tells the room as a merge", async () => {
  const { diagramId, scene, save } = await boardOf(createApp(), "merge@example.com");

  const res = await save({ ...mine, sceneId: scene.id, revision: 0 });

  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
  const [stored] = await diagrams.scenes.findByDiagram(diagramId);
  const ids = (stored.elements as { id: string }[]).map(({ id }) => id);
  assert.deepEqual(new Set(ids), new Set(["mine", "teammate"]));
  assert.equal(stored.revision, 0);
  assert.deepEqual(boardNotifier.scenesReplaced, []);
  assert.equal(boardNotifier.scenesMerged.length, 1);
  assert.deepEqual(boardNotifier.scenesMerged[0].elements, mine.elements);
  assert.equal(boardNotifier.scenesMerged[0].revision, 0);
});

test("a save from the page of somebody else, who had this browser before, is refused", async () => {
  const { diagramId, save } = await boardOf(createApp(), "samebrowser@example.com");

  const res = await save(mine).set("X-Page-User", "who-opened-the-page");

  assert.equal(res.status, 409);
  assert.equal(res.body.reason, "other-person");
  assert.match(res.body.error, /Somebody else signed in/);
  const [stored] = await diagrams.scenes.findByDiagram(diagramId);
  assert.deepEqual(stored.elements, [{ id: "teammate", version: 1 }]);
});

test("a save outside the room without a scene id goes to the board's first scene", async () => {
  const { diagramId, save } = await boardOf(createApp(), "firstscene@example.com");

  assert.equal((await save({ ...mine, sceneId: null, revision: null })).status, 200);

  const [stored] = await diagrams.scenes.findByDiagram(diagramId);
  assert.equal(stored.elements.length, 2);
});

test("a save outside the room on a replaced scene is refused and announces nothing", async () => {
  const { diagramId, scene, save } = await boardOf(createApp(), "stale@example.com");
  await diagrams.scenes.updateScene(scene.id, [{ id: "restored", version: 1 }], {});

  const res = await save({ ...mine, revision: 0 });

  assert.equal(res.status, 409);
  assert.deepEqual(res.body, { ok: false, reason: "stale" });
  const [stored] = await diagrams.scenes.findByDiagram(diagramId);
  assert.deepEqual(stored.elements, [{ id: "restored", version: 1 }]);
  assert.deepEqual(boardNotifier.scenesMerged, []);
});

test("a save outside the room needs edit access, a scene of the board and a valid body", async () => {
  const app = createApp();
  const { diagramId, scene, save } = await boardOf(app, "rules@example.com");
  const stranger = await registerAndGetCookie(app, "stranger@example.com");

  const forbidden = await save(mine, stranger);
  assert.equal(forbidden.status, 403);
  assert.deepEqual(forbidden.body, { ok: false, reason: "forbidden" });
  const foreign = await save({ ...mine, sceneId: "11111111-1111-4111-8111-111111111111" });
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign.body, { ok: false, reason: "no-scene" });
  assert.equal((await save({ elements: "all", appState: {} })).status, 400);
  assert.equal((await save({ ...mine, revision: -1 })).status, 400);
  const signedOut = await request(app).post(`/api/diagrams/${diagramId}/scene`).send(mine);
  assert.equal(signedOut.status, 401);
  assert.deepEqual((await diagrams.scenes.findById(scene.id))!.elements, [
    { id: "teammate", version: 1 },
  ]);
});
