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
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemorySceneRepository } from "../fakes/in-memory-scene-repository";
import { InMemorySnapshotRepository } from "../fakes/in-memory-snapshot-repository";
import { InMemoryUserRepository } from "../fakes/in-memory-user-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";

const FRONTEND_URL = "http://localhost:5173";

let diagrams: InMemoryDiagramRepository;
let apiKeys: InMemoryApiKeyRepository;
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
  const update = new UpdateDiagramUseCase(diagrams, scenes, new FakeRealtimeNotifier());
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
      },
      { frontendUrl: FRONTEND_URL, version: "test" },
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
  test("offers draw, view and find, and says what each one takes", async () => {
    const { tools } = await client.listTools();

    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["draw", "view", "find"],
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

    assert.ok(view.failed && redraw.failed);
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
