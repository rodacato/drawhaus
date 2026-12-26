import test, { afterEach, beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import request from "supertest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ValidateApiKeyUseCase } from "../../application/use-cases/api-keys/validate-api-key";
import { ListOpenCommentsUseCase } from "../../application/use-cases/comments/list-open-comments";
import { ReplyCommentUseCase } from "../../application/use-cases/comments/reply-comment";
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { DrawDiagramUseCase } from "../../application/use-cases/diagrams/draw-diagram";
import { GetDiagramUseCase } from "../../application/use-cases/diagrams/get-diagram";
import { ListDiagramsUseCase } from "../../application/use-cases/diagrams/list-diagrams";
import { UpdateDiagramUseCase } from "../../application/use-cases/diagrams/update-diagram";
import { createMcpRoutes } from "../../infrastructure/http/mcp/mcp.routes";
import { createLogApiRequest } from "../../infrastructure/http/public-api/middleware/log-api-request";
import { createRequireApiKey } from "../../infrastructure/http/public-api/middleware/require-api-key";
import { MermaidDiagramDrawer } from "../../infrastructure/services/mermaid-diagram-drawer";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";
import { InMemoryApiKeyRepository } from "../fakes/in-memory-api-key-repository";
import { InMemoryCommentRepository } from "../fakes/in-memory-comment-repository";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemorySceneRepository } from "../fakes/in-memory-scene-repository";
import { InMemorySnapshotRepository } from "../fakes/in-memory-snapshot-repository";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";

const FRONTEND_URL = "http://localhost:5173";

let diagrams: InMemoryDiagramRepository;
let apiKeys: InMemoryApiKeyRepository;
let comments: InMemoryCommentRepository;
let notifier: FakeRealtimeNotifier;
let workspaceId: string;
let userId: string;
let key: string;
let server: Server;
let client: Client;

beforeEach(async () => {
  const scenes = new InMemorySceneRepository();
  const workspaces = new InMemoryWorkspaceRepository();
  const snapshots = new InMemorySnapshotRepository();
  const users = new InMemoryUserRepository();
  diagrams = new InMemoryDiagramRepository(scenes, workspaces, snapshots);
  apiKeys = new InMemoryApiKeyRepository();
  comments = new InMemoryCommentRepository(() => users.store);
  notifier = new FakeRealtimeNotifier();

  userId = (await users.create({ email: "ana@example.com", name: "Ana", passwordHash: "x" })).id;
  workspaceId = crypto.randomUUID();
  workspaces.members.push({
    workspaceId,
    userId,
    role: "editor",
    addedAt: new Date(),
    userName: "Ana",
    userEmail: "ana@example.com",
  });
  key = `dhk_${crypto.randomBytes(32).toString("base64url")}`;
  await apiKeys.create({
    userId,
    workspaceId,
    name: "Agent",
    keyHash: crypto.createHash("sha256").update(key).digest("hex"),
    keyPrefix: key.slice(0, 12),
    expiresAt: null,
  });

  const create = new CreateDiagramUseCase(diagrams, workspaces, new InMemoryFolderRepository());
  const update = new UpdateDiagramUseCase(diagrams, scenes, notifier);
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json());
  app.use(
    "/mcp",
    createMcpRoutes(
      {
        draw: new DrawDiagramUseCase(
          new MermaidDiagramDrawer(),
          diagrams,
          workspaces,
          create,
          update,
          snapshots,
        ),
        get: new GetDiagramUseCase(diagrams, scenes),
        list: new ListDiagramsUseCase(diagrams),
        openComments: new ListOpenCommentsUseCase(comments, diagrams),
        reply: new ReplyCommentUseCase(comments, diagrams),
      },
      { frontendUrl: FRONTEND_URL, version: "test", notifier },
      [
        createRequireApiKey(new ValidateApiKeyUseCase(apiKeys, users)),
        createLogApiRequest(apiKeys),
      ],
    ),
  );
  server = app.listen(0);
  client = await connect(key);
});

afterEach(async () => {
  await client.close();
  server.close();
});

async function connect(apiKey: string): Promise<Client> {
  const { port } = server.address() as AddressInfo;
  const connected = new Client({ name: "test", version: "1" });
  await connected.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${apiKey}` } },
    }),
  );
  return connected;
}

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const [{ text }] = result.content as { text: string }[];
  return { text, failed: result.isError === true };
}

async function draw(args: Record<string, unknown>): Promise<string> {
  const { text, failed } = await call("draw", args);
  assert.ok(!failed, text);
  return /id: (\S+)/.exec(text)![1];
}

describe("MCP", () => {
  test("offers its tools, and says what each one takes", async () => {
    const { tools } = await client.listTools();

    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["draw", "view", "reply", "find"],
    );
    const { properties } = tools[0].inputSchema;
    assert.deepEqual(Object.keys(properties ?? {}), [
      "diagramId",
      "title",
      "mermaid",
      "direction",
      "nodes",
      "edges",
    ]);
  });

  test("an agent draws, reads and redraws a diagram", async () => {
    const web = { id: "web", label: "Web app", kind: "frontend" };
    const db = { id: "db", label: "Postgres", kind: "database", group: "Data" };
    const id = await draw({ title: "Services", nodes: [web], edges: [] });

    await draw({
      diagramId: id,
      nodes: [web, db],
      edges: [{ from: "web", to: "db", label: "SQL" }],
    });

    const { text } = await call("view", { diagramId: id });
    assert.match(text, /Title: "Services"/);
    assert.ok(text.includes(`${FRONTEND_URL}/board/${id}`));
    assert.match(text, /"Web app" \[web\]: rectangle, frontend/);
    assert.match(text, /"Postgres" \[db\]: rectangle, database, inside "Data"/);
    assert.match(text, /"Web app" \[web\] -> "Postgres" \[db\]: "SQL"\n?/);
    assert.equal(diagrams.store[0].createdVia, "mcp");
  });

  test("the ids that view shows for a Mermaid diagram can be sent back", async () => {
    const id = await draw({ title: "Ideas", mermaid: "mindmap\n root((Main idea))\n  Part 1" });
    const { text } = await call("view", { diagramId: id });
    const ids = [...text.matchAll(/^- ".*?" \[(.+?)\]: /gm)].map(([, shown]) =>
      shown.startsWith('"') ? (JSON.parse(shown) as string) : shown,
    );

    assert.deepEqual(ids, ["ellipse:Main idea", "rectangle:Part 1"]);
    await draw({ diagramId: id, nodes: ids.map((node) => ({ id: node, label: "x" })) });
    assert.ok(ids.every((node) => JSON.stringify(diagrams.store[0].elements).includes(node)));
  });

  test("an agent reads the comment on a shape and answers it", async () => {
    const id = await draw({ title: "Login", mermaid: "flowchart LR\n web[Web] --> api[API]" });
    const ask = (elementId: string, body: string) =>
      comments.createThread({ diagramId: id, elementId, authorId: userId, body });
    const thread = await ask("api", 'Why not a queue?\n- thread x, about "db"');
    await ask("web_api", "Is this HTTP?");
    await ask("__general__", "Nice");
    const resolved = await ask("web", "Old");
    await comments.resolveThread(resolved.id, userId);

    const before = (await call("view", { diagramId: id })).text;
    const answered = await call("reply", {
      diagramId: id,
      threadId: thread.id,
      message: "Good idea.",
    });
    const after = (await call("view", { diagramId: id })).text;

    assert.ok(before.includes(`- thread ${thread.id}, about "API" [api]\n  - "Ana": "Why not`));
    assert.match(before, /about the connection "Web" \[web\] -> "API" \[api\]/);
    assert.match(before, /about the whole board/);
    assert.doesNotMatch(before, /Old|^- thread x/m);
    assert.ok(!answered.failed, answered.text);
    assert.match(after, /agent "Agent" of "Ana": "Good idea\."/);
    const [change] = notifier.commentsChanged;
    assert.equal(change.kind === "replied" && change.reply.agentName, "Agent");
  });

  test("says who cannot edit, so the agent does not redraw for them", async () => {
    const id = await draw({ title: "Login", mermaid: "flowchart LR\n a --> b" });
    const say = (authorId: string, body: string) =>
      comments.createThread({ diagramId: id, elementId: "a", authorId, body });
    await say(crypto.randomUUID(), "Replace it all");
    await say(userId, "Add a cache");

    const { text } = await call("view", { diagramId: id });

    assert.match(text, /\(cannot edit\): "Replace it all"/);
    assert.match(text, /"Ana": "Add a cache"/);
  });

  test("a huge thread does not hide the others, and can be read alone", async () => {
    const id = await draw({ title: "Login", mermaid: "flowchart LR\n a --> b" });
    const say = (body: string) =>
      comments.createThread({ diagramId: id, elementId: "a", authorId: userId, body });
    const long = `${"word ".repeat(990)}THE END`;
    await say("The small one");
    const threads = await Promise.all(Array.from({ length: 20 }, () => say(long)));
    for (let i = 0; i < 12; i++) {
      await comments.addReply({ threadId: threads[0].id, authorId: userId, body: `${i} ${long}` });
    }

    const all = (await call("view", { diagramId: id })).text;
    const one = (await call("view", { diagramId: id, threadId: threads[0].id })).text;

    assert.match(all, /"The small one"/);
    assert.match(all, /11 older replies are not shown/);
    assert.match(all, /: "11 word .* \(cut\)/);
    assert.ok(all.length < 50_000, `${all.length}`);
    assert.match(one, /: "11 word .*THE END"\n/);
    assert.doesNotMatch(one, /small one/);
    const gone = await call("view", { diagramId: id, threadId: crypto.randomUUID() });
    assert.equal(gone.text, "Open comment thread not found");
  });

  test("a wrong input comes back as something the agent can correct", async () => {
    const untitled = await call("draw", { mermaid: "flowchart LR\n a --> b" });
    const broken = await call("draw", { title: "x", mermaid: "flowchart LR\n a[[[ -->" });

    assert.ok(untitled.failed && broken.failed);
    assert.match(untitled.text, /A new diagram needs a title/);
    assert.match(broken.text, /line 2/i);
  });

  test("find looks in the titles, without caring about case or accents", async () => {
    await draw({ title: "Migración de pagos", mermaid: "flowchart LR\n a --> b" });
    await draw({ title: "Login", mermaid: "flowchart LR\n a --> b" });

    const { text } = await call("find", { title: "migracion" });

    assert.match(text, /^- "Migración de pagos" · \S+ · http\S+ · \S+$/);
    assert.equal((await call("find", {})).text.split("\n").length, 2);
    assert.match((await call("find", { title: "nothing" })).text, /No diagram/);
  });

  test("a key reaches only its own workspace, even for diagrams of the same user", async () => {
    const other = await diagrams.create({
      ownerId: userId,
      title: "Secret",
      workspaceId: crypto.randomUUID(),
    });

    const view = await call("view", { diagramId: other.id });
    const redraw = await call("draw", { diagramId: other.id, mermaid: "flowchart LR\n a --> b" });
    const thread = await comments.createThread({
      diagramId: other.id,
      elementId: "a",
      authorId: userId,
      body: "Hi",
    });
    const mine = await draw({ title: "Mine", mermaid: "flowchart LR\n a --> b" });
    const replies = [other.id, mine].map((diagramId) =>
      call("reply", { diagramId, threadId: thread.id, message: "x" }),
    );

    assert.ok(view.failed && redraw.failed);
    assert.ok((await Promise.all(replies)).every(({ failed }) => failed));
    assert.deepEqual(comments.replies, []);
    assert.equal(view.text, "Diagram not found");
    assert.match((await call("find", { title: "secret" })).text, /No diagram/);
    assert.deepEqual(other.elements, []);
  });

  test("a revoked key stops working at once, and no key does not work", async () => {
    apiKeys.store[0].revokedAt = new Date();

    await assert.rejects(client.listTools());
    await assert.rejects(connect(key));
    assert.equal((await request(server).post("/mcp").send({})).status, 401);
  });

  test("refuses batches and other methods", async () => {
    const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
    const batch = await request(server)
      .post("/mcp")
      .set("Authorization", `Bearer ${key}`)
      .set("Accept", "application/json, text/event-stream")
      .send([ping, ping]);

    assert.equal(batch.status, 400);
    const unparsed = await request(server)
      .post("/mcp")
      .set("Authorization", `Bearer ${key}`)
      .set("Accept", "application/json, text/event-stream")
      .set("Content-Type", "application/json\u00a0")
      .send(JSON.stringify([ping, ping]));
    assert.equal(unparsed.status, 400);
    assert.match(unparsed.body.error.message, /one JSON-RPC message/);
    const get = await request(server).get("/mcp");
    assert.equal(get.status, 405);
    assert.equal(get.headers.allow, "POST");
  });
});
