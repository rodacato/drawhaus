import test, { describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { GetDiagramUseCase } from "../../application/use-cases/diagrams/get-diagram";
import { GetDiagramImageUseCase } from "../../application/use-cases/diagrams/get-diagram-image";
import { ListDiagramsUseCase } from "../../application/use-cases/diagrams/list-diagrams";
import { SearchDiagramsUseCase } from "../../application/use-cases/diagrams/search-diagrams";
import { ListDiagramTagsUseCase } from "../../application/use-cases/tags/list-diagram-tags";
import { UpdateDiagramUseCase } from "../../application/use-cases/diagrams/update-diagram";
import { DeleteDiagramUseCase } from "../../application/use-cases/diagrams/delete-diagram";
import { MoveDiagramUseCase } from "../../application/use-cases/folders/move-diagram";
import { CountWaitingCommentsUseCase } from "../../application/use-cases/comments/count-waiting-comments";
import { GetWorkspaceOverviewUseCase } from "../../application/use-cases/workspaces/get-workspace-overview";
import { ValidateApiKeyUseCase } from "../../application/use-cases/api-keys/validate-api-key";
import { requireSdkHeader } from "../../infrastructure/http/public-api/middleware/require-sdk-header";
import { createRequireApiKey } from "../../infrastructure/http/public-api/middleware/require-api-key";
import { createLogApiRequest } from "../../infrastructure/http/public-api/middleware/log-api-request";
import { ExcalidrawBoardPainter } from "../../infrastructure/services/excalidraw-board-painter";
import { createV1DiagramRoutes } from "../../infrastructure/http/public-api/v1-diagram.routes";
import { createV1WorkspaceRoutes } from "../../infrastructure/http/public-api/v1-workspace.routes";
import { refuseReadOnlyKey } from "../../infrastructure/http/public-api/middleware/refuse-read-only-key";
import { createV1HealthRoutes } from "../../infrastructure/http/public-api/v1-health.routes";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";
import { FakeWebhookDispatcher } from "../fakes/fake-webhook-dispatcher";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryCommentRepository } from "../fakes/in-memory-comment-repository";
import { InMemoryApiKeyRepository } from "../fakes/in-memory-api-key-repository";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemorySceneRepository } from "../fakes/in-memory-scene-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";

const FRONTEND_URL = "http://localhost:5173";
const WORKSPACE_ID = crypto.randomUUID();
const OTHER_WORKSPACE_ID = crypto.randomUUID();

let diagrams: InMemoryDiagramRepository;
let scenes: InMemorySceneRepository;
let apiKeys: InMemoryApiKeyRepository;
let folders: InMemoryFolderRepository;
let comments: InMemoryCommentRepository;
let webhooks: FakeWebhookDispatcher;
let workspaces: InMemoryWorkspaceRepository;
let users: InMemoryUserRepository;
let rawKey: string;
let userId: string;

function createApp() {
  scenes = new InMemorySceneRepository();
  diagrams = new InMemoryDiagramRepository(scenes);
  apiKeys = new InMemoryApiKeyRepository();
  folders = new InMemoryFolderRepository();
  webhooks = new FakeWebhookDispatcher();
  users = new InMemoryUserRepository();
  comments = new InMemoryCommentRepository(() => users.store);

  // Create a test user
  userId = crypto.randomUUID();
  users.store.push({
    id: userId,
    email: "api@example.com",
    name: "API User",
    passwordHash: "hashed",
    role: "user",
    disabled: false,
    googleId: null,
    githubId: null,
    githubUsername: null,
    avatarUrl: null,
    createdAt: new Date(),
  });

  // Create an API key for that user
  rawKey = "dhk_" + crypto.randomBytes(32).toString("base64url");
  const keyHash = crypto.createHash("sha256").update(rawKey).digest("hex");
  apiKeys.store.push({
    id: crypto.randomUUID(),
    userId,
    workspaceId: WORKSPACE_ID,
    name: "Test Key",
    keyPrefix: rawKey.slice(0, 10),
    keyHash,
    readOnly: false,
    expiresAt: null,
    revokedAt: null,
    lastUsedAt: null,
    createdAt: new Date(),
  });

  workspaces = new InMemoryWorkspaceRepository();
  workspaces.store.push({
    id: WORKSPACE_ID,
    name: "Personal",
    description: "",
    ownerId: userId,
    isPersonal: true,
    color: "#6366f1",
    icon: "",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  workspaces.members.push({
    workspaceId: WORKSPACE_ID,
    userId,
    role: "editor",
    addedAt: new Date(),
    userName: "API User",
    userEmail: "api@example.com",
  });

  const validateApiKey = new ValidateApiKeyUseCase(apiKeys, users);
  const requireApiKey = createRequireApiKey(validateApiKey);
  const logApiRequest = createLogApiRequest(apiKeys);

  const app = express();
  app.use(express.json());

  // Health — no auth (fake pool so test doesn't need a real DB)
  const fakePool = { query: async () => ({ rows: [] }) };
  app.use("/v1/health", createV1HealthRoutes(fakePool));

  // Middleware chain for /v1/
  app.use("/v1", requireSdkHeader, requireApiKey, logApiRequest, refuseReadOnlyKey);
  app.use(
    "/v1/workspace",
    createV1WorkspaceRoutes(
      { overview: new GetWorkspaceOverviewUseCase(workspaces, folders, diagrams, comments) },
      FRONTEND_URL,
    ),
  );

  // Diagram routes
  const get = new GetDiagramUseCase(diagrams, scenes);
  app.use(
    "/v1/diagrams",
    createV1DiagramRoutes(
      {
        create: new CreateDiagramUseCase(diagrams, workspaces, folders),
        get,
        image: new GetDiagramImageUseCase(get, new ExcalidrawBoardPainter()),
        list: new ListDiagramsUseCase(diagrams),
        search: new SearchDiagramsUseCase(diagrams),
        tags: new ListDiagramTagsUseCase(diagrams.tags),
        update: new UpdateDiagramUseCase(diagrams, scenes, undefined, webhooks),
        move: new MoveDiagramUseCase(diagrams, folders, workspaces, new FakeRealtimeNotifier()),
        waiting: new CountWaitingCommentsUseCase(comments),
        delete: new DeleteDiagramUseCase(
          diagrams,
          new InMemoryWorkspaceRepository(),
          new FakeRealtimeNotifier(),
        ),
      },
      FRONTEND_URL,
    ),
  );

  return app;
}

function _authHeaders(app: ReturnType<typeof express>) {
  return request(app)
    .get("/") // placeholder, overridden by caller
    .set("Authorization", `Bearer ${rawKey}`)
    .set("X-Drawhaus-Client", "test-suite");
}

// Helper to make authed requests
function api(app: ReturnType<typeof express>) {
  return {
    get: (url: string) =>
      request(app)
        .get(url)
        .set("Authorization", `Bearer ${rawKey}`)
        .set("X-Drawhaus-Client", "test-suite"),
    post: (url: string) =>
      request(app)
        .post(url)
        .set("Authorization", `Bearer ${rawKey}`)
        .set("X-Drawhaus-Client", "test-suite"),
    patch: (url: string) =>
      request(app)
        .patch(url)
        .set("Authorization", `Bearer ${rawKey}`)
        .set("X-Drawhaus-Client", "test-suite"),
    delete: (url: string) =>
      request(app)
        .delete(url)
        .set("Authorization", `Bearer ${rawKey}`)
        .set("X-Drawhaus-Client", "test-suite"),
  };
}

describe("/v1/health", () => {
  test("returns ok without auth", async () => {
    const app = createApp();
    const res = await request(app).get("/v1/health");

    assert.equal(res.status, 200);
    assert.equal(res.body.status, "ok");
    assert.ok(res.body.version);
    assert.equal(res.body.database, "ok");
  });
});

describe("GET /v1/workspace", () => {
  test("gives a panel each folder with its mark, its numbers and what waits", async () => {
    const app = createApp();
    const folder = await folders.create({
      ownerId: userId,
      workspaceId: WORKSPACE_ID,
      name: "Control Rod",
    });
    await folders.create({ ownerId: userId, workspaceId: OTHER_WORKSPACE_ID, name: "Secret" });
    const chosen = await folders.create({
      ownerId: userId,
      workspaceId: WORKSPACE_ID,
      name: "Stockerly",
    });
    await folders.update(chosen.id, { color: "#fde047", letters: "ST", icon: "chart" });
    const { body: inside } = await api(app)
      .post("/v1/diagrams")
      .send({ title: "Inside", folderId: folder.id });
    await api(app).post("/v1/diagrams").send({ title: "Loose" });
    await comments.createThread({
      diagramId: inside.data.id,
      elementId: "a",
      authorId: "somebody-else",
      body: "Why?",
    });

    const res = await api(app).get("/v1/workspace");

    assert.equal(res.status, 200);
    const { data } = res.body;
    assert.equal(data.name, "Personal");
    assert.equal(data.diagrams, 2);
    assert.deepEqual(data.waiting, { person: 1, agent: 0 });
    assert.deepEqual(
      data.folders.map((f: { name: string }) => f.name),
      ["Control Rod", "Stockerly"],
    );
    const [automatic, picked] = data.folders;
    assert.equal(automatic.mark.letters, "CR");
    assert.match(automatic.mark.color, /^#[0-9a-f]{6}$/);
    assert.equal(automatic.mark.icon, null);
    assert.equal(automatic.changedLast7Days, 1);
    assert.equal(automatic.latest.title, "Inside");
    assert.equal(automatic.latest.url, `${FRONTEND_URL}/board/${inside.data.id}`);
    assert.deepEqual(picked.mark, {
      color: "#fde047",
      textColor: "#102633",
      letters: "ST",
      icon: "chart",
    });
    assert.equal(picked.latest, null);
    assert.equal(data.unfiled.diagrams, 1);
    assert.equal(data.unfiled.latest.title, "Loose");
  });

  test("refuses who is no longer in the workspace", async () => {
    const app = createApp();
    workspaces.members = [];

    assert.equal((await api(app).get("/v1/workspace")).status, 403);
  });
});

describe("a read-only key", () => {
  test("reads, and changes nothing", async () => {
    const app = createApp();
    const { body } = await api(app).post("/v1/diagrams").send({ title: "Mine" });
    const url = `/v1/diagrams/${body.data.id}`;
    apiKeys.store[0].readOnly = true;

    for (const read of ["/v1/diagrams", url, "/v1/workspace"]) {
      assert.equal((await api(app).get(read)).status, 200, read);
    }
    for (const write of [
      api(app).post("/v1/diagrams").send({ title: "Other" }),
      api(app).patch(url).send({ title: "Other" }),
      api(app).delete(url),
    ]) {
      const res = await write;
      assert.equal(res.status, 403);
      assert.equal(res.body.error, "This API key is read-only");
    }
    assert.deepEqual(
      diagrams.store.map((d) => d.title),
      ["Mine"],
    );
  });
});

describe("the folder of a diagram", () => {
  test("changes with PATCH, and the list can show those in none", async () => {
    const app = createApp();
    const folder = await folders.create({ ownerId: userId, workspaceId: WORKSPACE_ID, name: "F" });
    const other = await folders.create({
      ownerId: userId,
      workspaceId: OTHER_WORKSPACE_ID,
      name: "O",
    });
    const { body } = await api(app).post("/v1/diagrams").send({ title: "Mine" });
    const url = `/v1/diagrams/${body.data.id}`;
    const loose = async () => (await api(app).get("/v1/diagrams?folderId=none")).body;
    assert.equal((await loose()).total, 1);
    assert.deepEqual((await loose()).data[0].waiting, { person: 0, agent: 0 });

    const moved = await api(app).patch(url).send({ folderId: folder.id });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.folderId, folder.id);
    assert.equal((await loose()).total, 0);

    const refused = await api(app).patch(url).send({ folderId: other.id, title: "Changed" });
    assert.equal(refused.status, 403);
    assert.equal(diagrams.store[0].title, "Mine");

    const out = await api(app).patch(url).send({ folderId: null, title: "Out" });
    assert.equal(out.body.data.folderId, null);
    assert.equal(out.body.data.title, "Out");
    assert.deepEqual(
      webhooks.emissions.map(({ event, data }) => [event, data.folderId]),
      [
        ["diagram.updated", folder.id],
        ["diagram.updated", null],
      ],
    );
  });
});

describe("searching /v1/diagrams", () => {
  test("a read-only key finds boards by text, folder and tag, and gets the tags of each one", async () => {
    const app = createApp();
    const folder = await folders.create({ ownerId: userId, workspaceId: WORKSPACE_ID, name: "F" });
    const make = async (title: string, folderId: string | null, text: string) => {
      const elements = [{ id: "t", type: "text", x: 0, y: 0, text }];
      const res = await api(app).post("/v1/diagrams").send({ title, folderId, elements });
      assert.equal(res.status, 201);
      return res.body.data.id as string;
    };
    const drawn = await make("Drawn", folder.id, "Conciliación bancaria");
    await make("Conciliación", folder.id, "Nothing");
    await make("Loose", null, "Conciliación bancaria");
    const tag = await diagrams.tags.create(userId, "Diseño", "#ff0000");
    await diagrams.tags.assignToDiagram(drawn, tag.id);
    apiKeys.store[0].readOnly = true;
    const find = async (query: Record<string, string | number>) => {
      const res = await api(app).get("/v1/diagrams").query(query);
      assert.equal(res.status, 200);
      return res.body as { data: { id: string; title: string; tags: unknown[] }[]; total: number };
    };
    const titles = async (query: Record<string, string | number>) =>
      (await find(query)).data.map(({ title }) => title);

    assert.deepEqual(await titles({ q: "conciliacion", folderId: folder.id }), [
      "Conciliación",
      "Drawn",
    ]);
    assert.deepEqual(await titles({ q: "conciliacion", folderId: "none" }), ["Loose"]);
    const page = await find({ q: "conciliacion", limit: 1, offset: 1 });
    assert.deepEqual([page.data.length, page.total], [1, 3]);
    assert.deepEqual(await titles({ q: "conciliacion", tag: "diseño" }), ["Drawn"]);
    assert.deepEqual(await titles({ tag: "Diseño", folderId: "none" }), []);
    assert.equal((await find({ q: "", tag: "" })).total, 3);
    for (const query of ["q=%00", "tag=a%00b", `q=${"a".repeat(201)}`]) {
      assert.equal((await api(app).get(`/v1/diagrams?${query}`)).status, 400, query);
    }

    const [tagged] = (await find({ tag: "Diseño" })).data;
    assert.deepEqual(tagged.tags, [{ name: "Diseño", color: "#ff0000" }]);
    assert.deepEqual((await find({ q: "loose" })).data[0].tags, []);
  });
});

describe("GET /v1/diagrams/:id/image", () => {
  test("returns the board as a PNG, and a 400 when it is empty", async () => {
    const app = createApp();
    const elements = [{ id: "a", type: "rectangle", x: 0, y: 0, width: 200, height: 100 }];
    const drawn = await api(app).post("/v1/diagrams").send({ title: "Box", elements });
    const empty = await api(app).post("/v1/diagrams").send({ title: "Empty" });

    const image = await api(app).get(`/v1/diagrams/${drawn.body.data.id}/image`);
    const none = await api(app).get(`/v1/diagrams/${empty.body.data.id}/image`);

    assert.equal(image.status, 200);
    assert.equal(image.type, "image/png");
    assert.equal(image.body.toString("latin1", 1, 4), "PNG");
    assert.equal(none.status, 400);
    assert.match(none.body.error, /empty/);
  });
});

describe("/v1/ auth middleware", () => {
  test("rejects request without Authorization header", async () => {
    const app = createApp();
    const res = await request(app).get("/v1/diagrams").set("X-Drawhaus-Client", "test");

    assert.equal(res.status, 401);
  });

  test("rejects request without X-Drawhaus-Client header", async () => {
    const app = createApp();
    const res = await request(app).get("/v1/diagrams").set("Authorization", `Bearer ${rawKey}`);

    assert.equal(res.status, 400);
    assert.match(res.body.error, /X-Drawhaus-Client/);
  });

  test("rejects invalid API key", async () => {
    const app = createApp();
    const res = await request(app)
      .get("/v1/diagrams")
      .set("Authorization", "Bearer dhk_invalid_key")
      .set("X-Drawhaus-Client", "test");

    assert.equal(res.status, 401);
  });

  test("rejects non-dhk token format", async () => {
    const app = createApp();
    const res = await request(app)
      .get("/v1/diagrams")
      .set("Authorization", "Bearer some_other_token")
      .set("X-Drawhaus-Client", "test");

    assert.equal(res.status, 401);
  });
});

describe("/v1/diagrams CRUD", () => {
  test("full lifecycle: create → list → get → update → delete", async () => {
    const app = createApp();
    const { post, get, patch, delete: del } = api(app);

    // Create
    const createRes = await post("/v1/diagrams").send({ title: "API Diagram" });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.data.title, "API Diagram");
    assert.equal(createRes.body.data.createdVia, "api");
    assert.ok(createRes.body.data.url.includes("/board/"));
    assert.ok(createRes.body.data.id);
    assert.ok(createRes.body.data.createdAt);
    assert.ok(createRes.body.data.updatedAt);
    // Scene data included in create response
    assert.ok("elements" in createRes.body.data);
    assert.ok("appState" in createRes.body.data);

    const diagramId = createRes.body.data.id as string;

    // List
    const listRes = await get("/v1/diagrams");
    assert.equal(listRes.status, 200);
    assert.equal(listRes.body.data.length, 1);
    assert.equal(listRes.body.total, 1);
    assert.equal(listRes.body.limit, 50);
    assert.equal(listRes.body.offset, 0);
    assert.equal(listRes.body.data[0].title, "API Diagram");
    // List does NOT include scene data
    assert.equal(listRes.body.data[0].elements, undefined);
    assert.equal(listRes.body.data[0].appState, undefined);

    // Get single
    const getRes = await get(`/v1/diagrams/${diagramId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.body.data.id, diagramId);
    // Get includes scene data
    assert.ok("elements" in getRes.body.data);
    assert.ok("appState" in getRes.body.data);

    // Update
    const patchRes = await patch(`/v1/diagrams/${diagramId}`).send({ title: "Updated Title" });
    assert.equal(patchRes.status, 200);
    assert.equal(patchRes.body.data.title, "Updated Title");

    // Delete
    const deleteRes = await del(`/v1/diagrams/${diagramId}`);
    assert.equal(deleteRes.status, 204);

    // Verify deleted
    const listAfter = await get("/v1/diagrams");
    assert.equal(listAfter.body.data.length, 0);
  });

  test("create defaults title to Untitled", async () => {
    const app = createApp();
    const res = await api(app).post("/v1/diagrams").send({});
    assert.equal(res.status, 201);
    assert.equal(res.body.data.title, "Untitled");
  });

  test("create with elements and appState", async () => {
    const app = createApp();
    const res = await api(app)
      .post("/v1/diagrams")
      .send({
        title: "With Scene",
        elements: [
          { id: "el-1", type: "rectangle", x: 0, y: 0, width: 100, height: 50, text: "Hello" },
        ],
        appState: { viewBackgroundColor: "#fff" },
      });
    assert.equal(res.status, 201);
    assert.deepEqual(res.body.data.elements, [
      { id: "el-1", type: "rectangle", x: 0, y: 0, width: 100, height: 50, text: "Hello" },
    ]);
    assert.deepEqual(res.body.data.appState, { viewBackgroundColor: "#fff" });
  });

  test("url field points to frontend board", async () => {
    const app = createApp();
    const res = await api(app).post("/v1/diagrams").send({ title: "URL test" });
    assert.equal(res.body.data.url, `${FRONTEND_URL}/board/${res.body.data.id}`);
  });

  test("patch requires at least one field", async () => {
    const app = createApp();
    const createRes = await api(app).post("/v1/diagrams").send({ title: "Test" });
    const id = createRes.body.data.id;

    const res = await api(app).patch(`/v1/diagrams/${id}`).send({});
    assert.equal(res.status, 400);
  });

  test("rejects invalid UUID in path", async () => {
    const app = createApp();
    const res = await api(app).get("/v1/diagrams/not-a-uuid");
    assert.equal(res.status, 400);
  });
});

describe("/v1/diagrams workspace scoping", () => {
  test("cannot access diagram from another workspace", async () => {
    const app = createApp();

    // Create a diagram directly in another workspace
    const otherDiagram = await diagrams.create({
      title: "Other WS Diagram",
      ownerId: userId,
      workspaceId: OTHER_WORKSPACE_ID,
    });

    // Try to get it via API (scoped to WORKSPACE_ID)
    const res = await api(app).get(`/v1/diagrams/${otherDiagram.id}`);
    assert.equal(res.status, 403);
  });

  test("cannot update diagram from another workspace", async () => {
    const app = createApp();

    const otherDiagram = await diagrams.create({
      title: "Other WS Diagram",
      ownerId: userId,
      workspaceId: OTHER_WORKSPACE_ID,
    });

    const res = await api(app).patch(`/v1/diagrams/${otherDiagram.id}`).send({ title: "Nope" });
    assert.equal(res.status, 403);
  });

  test("cannot delete diagram from another workspace", async () => {
    const app = createApp();

    const otherDiagram = await diagrams.create({
      title: "Other WS Diagram",
      ownerId: userId,
      workspaceId: OTHER_WORKSPACE_ID,
    });

    const res = await api(app).delete(`/v1/diagrams/${otherDiagram.id}`);
    assert.equal(res.status, 403);
  });

  test("list only returns diagrams from API key workspace", async () => {
    const app = createApp();

    // Create diagram in correct workspace
    await api(app).post("/v1/diagrams").send({ title: "My WS" });

    // Create diagram in another workspace directly
    await diagrams.create({
      title: "Other WS",
      ownerId: userId,
      workspaceId: OTHER_WORKSPACE_ID,
    });

    const res = await api(app).get("/v1/diagrams");
    assert.equal(res.body.data.length, 1);
    assert.equal(res.body.data[0].title, "My WS");
  });
});

describe("/v1/diagrams element text", () => {
  test("keeps angle brackets in element text on create", async () => {
    const app = createApp();

    const res = await api(app)
      .post("/v1/diagrams")
      .send({
        title: "Text",
        elements: [
          { id: "el-1", type: "text", x: 0, y: 0, text: "List<String> items" },
          { id: "el-2", type: "text", x: 0, y: 0, text: "x < 5 and y > 3" },
          { id: "el-3", type: "rectangle", x: 0, y: 0, width: 100, height: 50 },
        ],
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.elements[0].text, "List<String> items");
    assert.equal(res.body.data.elements[1].text, "x < 5 and y > 3");
    assert.equal(res.body.data.elements[2].type, "rectangle");
  });

  test("keeps angle brackets in element text on update", async () => {
    const app = createApp();
    const createRes = await api(app).post("/v1/diagrams").send({ title: "Test" });
    const id = createRes.body.data.id;

    const res = await api(app)
      .patch(`/v1/diagrams/${id}`)
      .send({
        elements: [{ id: "el-1", type: "text", x: 0, y: 0, text: "Map<K, V> & <b>bold</b>" }],
      });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.elements[0].text, "Map<K, V> & <b>bold</b>");
  });
});

describe("/v1/diagrams element labels", () => {
  const box = { id: "box", type: "rectangle", x: 0, y: 0, width: 200, height: 80 };

  test("turns a label into bound text once, also when the diagram is written back", async () => {
    const app = createApp();

    const created = await api(app)
      .post("/v1/diagrams")
      .send({ elements: [{ ...box, label: { text: "API" } }] });
    assert.equal(created.status, 201);
    const { id, elements } = created.body.data;
    assert.deepEqual(
      elements.map((el: Record<string, unknown>) => [el.type, el.text, el.containerId]),
      [
        ["rectangle", undefined, undefined],
        ["text", "API", "box"],
      ],
    );

    const written = await api(app).patch(`/v1/diagrams/${id}`).send({ elements });
    assert.equal(written.status, 200);
    assert.deepEqual(written.body.data.elements, elements);
  });

  test("turns a label into bound text on update", async () => {
    const app = createApp();
    const { body } = await api(app).post("/v1/diagrams").send({ title: "Test" });

    const res = await api(app)
      .patch(`/v1/diagrams/${body.data.id}`)
      .send({ elements: [{ ...box, label: { text: "Queue" } }] });

    assert.equal(res.body.data.elements[1].text, "Queue");
  });

  test("rejects a label that has no text", async () => {
    const res = await api(createApp())
      .post("/v1/diagrams")
      .send({ elements: [{ ...box, label: "API" }] });

    assert.equal(res.status, 400);
    assert.equal(res.body.details[0].field, "label");
  });
});

describe("/v1/diagrams element types", () => {
  test("keeps frames and embeds unchanged when a diagram is read and written back", async () => {
    const app = createApp();
    const size = { x: 0, y: 0, width: 300, height: 200 };
    const elements = [
      { id: "f", type: "frame", name: "Backend", ...size },
      { id: "m", type: "magicframe", name: null, ...size },
      { id: "e", type: "embeddable", link: "https://example.com", ...size },
      { id: "r", type: "rectangle", frameId: "f", ...size },
    ];

    const created = await api(app).post("/v1/diagrams").send({ elements });
    assert.equal(created.status, 201);
    const { id } = created.body.data;
    const read = await api(app).get(`/v1/diagrams/${id}`);
    const written = await api(app)
      .patch(`/v1/diagrams/${id}`)
      .send({ elements: read.body.data.elements });

    assert.equal(written.status, 200);
    assert.deepEqual(written.body.data.elements, elements);
  });
});

describe("/v1/diagrams pagination", () => {
  test("supports limit and offset", async () => {
    const app = createApp();

    // Create 5 diagrams
    for (let i = 1; i <= 5; i++) {
      await api(app)
        .post("/v1/diagrams")
        .send({ title: `Diagram ${i}` });
    }

    const res = await api(app).get("/v1/diagrams?limit=2&offset=1");
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 2);
    assert.equal(res.body.total, 5);
    assert.equal(res.body.limit, 2);
    assert.equal(res.body.offset, 1);
  });
});

describe("/v1/ request logging", () => {
  test("logs the route of each request, without ids or what a wrong address has in it", async () => {
    const app = createApp();
    const { body } = await api(app).post("/v1/diagrams").send({ title: "D" });

    await api(app).get("/v1/diagrams");
    await api(app).get(`/v1/diagrams/${body.data.id}`);
    await api(app).get(`/v1/diagrams/${crypto.randomUUID()}/image`);
    await api(app).get("/v1/diagrams/secret/secret/secret");
    await api(app).get("/v1/secret");

    // Give the finish event a tick to fire
    await new Promise((r) => setTimeout(r, 10));

    assert.deepEqual(
      apiKeys.logs.map(({ method, path, statusCode }) => `${method} ${path} ${statusCode}`),
      [
        "POST /v1/diagrams 201",
        "GET /v1/diagrams 200",
        "GET /v1/diagrams/:id 200",
        "GET /v1/diagrams/:id/image 404",
        "GET unmatched 404",
        "GET unmatched 404",
      ],
    );
  });
});

describe("/v1/diagrams content once the board has been opened", () => {
  const BOARD = [{ id: "board-1", type: "rectangle", x: 0, y: 0, width: 100, height: 50 }];
  const API = [{ id: "api-1", type: "rectangle", x: 10, y: 10, width: 80, height: 40 }];

  async function openedOnBoard(app: ReturnType<typeof express>) {
    const res = await api(app).post("/v1/diagrams").send({ title: "Board" });
    const id = res.body.data.id as string;
    await scenes.create({ diagramId: id, name: "Scene 1", sortOrder: 0, elements: BOARD });
    return id;
  }

  test("PATCH elements is what a later GET returns", async () => {
    const app = createApp();
    const id = await openedOnBoard(app);

    const patch = await api(app).patch(`/v1/diagrams/${id}`).send({ elements: API });
    const res = await api(app).get(`/v1/diagrams/${id}`);

    assert.equal(patch.status, 200);
    assert.deepEqual(res.body.data.elements, API);
  });

  test("PATCH title alone leaves the board's content in place", async () => {
    const app = createApp();
    const id = await openedOnBoard(app);
    const touchedAt = scenes.store[0].updatedAt;

    const patch = await api(app).patch(`/v1/diagrams/${id}`).send({ title: "Renamed" });
    const res = await api(app).get(`/v1/diagrams/${id}`);

    assert.equal(patch.body.data.title, "Renamed");
    assert.deepEqual(patch.body.data.elements, BOARD);
    assert.deepEqual(res.body.data.elements, BOARD);
    assert.equal(scenes.store[0].updatedAt, touchedAt);
  });
});
