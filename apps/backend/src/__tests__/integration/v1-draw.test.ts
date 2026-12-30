import test, { beforeEach, describe } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import express from "express";
import request from "supertest";
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { DrawDiagramUseCase } from "../../application/use-cases/diagrams/draw-diagram";
import { UpdateDiagramUseCase } from "../../application/use-cases/diagrams/update-diagram";
import { createV1DrawRoutes } from "../../infrastructure/http/public-api/v1-draw.routes";
import { MermaidDiagramDrawer } from "../../infrastructure/services/mermaid-diagram-drawer";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";
import { InMemoryDiagramRepository } from "../fakes/in-memory-diagram-repository";
import { InMemoryFolderRepository } from "../fakes/in-memory-folder-repository";
import { InMemorySceneRepository } from "../fakes/in-memory-scene-repository";
import { InMemorySnapshotRepository } from "../fakes/in-memory-snapshot-repository";
import { InMemoryWorkspaceRepository } from "../fakes/in-memory-workspace-repository";

type El = { id: string; type: string; text?: string };

const userId = crypto.randomUUID();
const workspaceId = crypto.randomUUID();

let diagrams: InMemoryDiagramRepository;
let folders: InMemoryFolderRepository;
let scenes: InMemorySceneRepository;
let snapshots: InMemorySnapshotRepository;
let app: express.Express;

beforeEach(() => {
  scenes = new InMemorySceneRepository();
  snapshots = new InMemorySnapshotRepository();
  folders = new InMemoryFolderRepository();
  const workspaces = new InMemoryWorkspaceRepository();
  diagrams = new InMemoryDiagramRepository(scenes, workspaces, snapshots);
  workspaces.members.push({
    workspaceId,
    userId,
    role: "editor",
    addedAt: new Date(),
    userName: "Ana",
    userEmail: "ana@example.com",
  });

  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    Object.assign(req, { authUser: { id: userId }, apiKeyWorkspaceId: workspaceId });
    next();
  });
  const draw = new DrawDiagramUseCase(
    new MermaidDiagramDrawer(),
    diagrams,
    workspaces,
    folders,
    new CreateDiagramUseCase(diagrams, workspaces, folders),
    new UpdateDiagramUseCase(diagrams, scenes, new FakeRealtimeNotifier()),
    snapshots,
  );
  app.use("/v1/draw", createV1DrawRoutes({ draw }, "http://localhost:5173"));
});

const draw = (body: object) => request(app).post("/v1/draw").send(body);
const drawn = (id: string) => diagrams.store.find((d) => d.id === id)!.elements as El[];

describe("POST /v1/draw", () => {
  test("draws Mermaid in a new diagram and answers with its URL", async () => {
    const res = await draw({ title: "Flow", mermaid: "flowchart LR\n api --> db" });

    assert.equal(res.status, 201);
    assert.equal(res.body.data.title, "Flow");
    assert.equal(res.body.data.url, `http://localhost:5173/board/${res.body.data.id}`);
    assert.equal(res.body.data.elements, undefined);
    assert.ok(drawn(res.body.data.id).some((el) => el.id === "api"));
  });

  test("draws a list of nodes and edges", async () => {
    const res = await draw({
      title: "Services",
      nodes: [
        { id: "web", label: "Web", kind: "frontend" },
        { id: "db", label: "Postgres", kind: "database", group: "Data" },
      ],
      edges: [{ from: "web", to: "db", label: "reads" }],
    });

    assert.equal(res.status, 201);
    const elements = drawn(res.body.data.id);
    assert.ok(elements.some((el) => el.id === "web->db" && el.type === "arrow"));
    assert.ok(elements.some((el) => el.text === "Postgres"));
  });

  test("a redraw keeps the ids, and saves first what was on the board", async () => {
    const { body } = await draw({ title: "Flow", mermaid: "flowchart LR\n api --> db" });
    const { id } = body.data;
    const byHand = [{ id: "note", type: "text", text: "by hand" }];
    scenes.store.push({
      id: crypto.randomUUID(),
      diagramId: id,
      name: "Scene 1",
      elements: byHand,
      appState: {},
      sortOrder: 0,
      revision: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const res = await draw({ diagramId: id, mermaid: "flowchart LR\n api --> cache --> db" });

    assert.equal(res.status, 200);
    assert.equal(res.body.data.title, "Flow");
    assert.deepEqual(
      snapshots.store.map((s) => s.elements),
      [byHand],
    );
    const ids = drawn(id).map((el) => el.id);
    for (const node of ["api", "cache", "db"]) assert.ok(ids.includes(node));
  });

  test("a redraw also saves the content of a diagram that nobody has opened", async () => {
    const byHand = [{ id: "note", type: "text", text: "by hand" }];
    const { id } = await diagrams.create({
      ownerId: userId,
      workspaceId,
      title: "Sent",
      elements: byHand,
    });

    const res = await draw({ diagramId: id, mermaid: "flowchart LR\n a --> b" });

    assert.equal(res.status, 200);
    assert.deepEqual(
      snapshots.store.map((s) => s.elements),
      [byHand],
    );
  });

  test("one user cannot have more than three diagrams waiting", async () => {
    const all = await Promise.all(
      Array.from({ length: 5 }, () => draw({ title: "Flow", mermaid: "flowchart LR\n a --> b" })),
    );

    const withStatus = (status: number) => all.filter((res) => res.status === status).length;
    assert.deepEqual([withStatus(201), withStatus(429)], [3, 2]);
    assert.equal((await draw({ title: "Flow", mermaid: "flowchart LR\n a --> b" })).status, 201);
  });

  test("a diagram that cannot be drawn is refused, and nothing is saved", async () => {
    const res = await draw({ title: "Pets", mermaid: 'pie\n "Dogs": 3' });

    assert.equal(res.status, 400);
    assert.match(res.body.error, /editable/);
    assert.equal(diagrams.store.length, 0);
  });

  test("a diagram of another workspace is refused", async () => {
    const other = await diagrams.create({
      ownerId: userId,
      title: "Other",
      workspaceId: crypto.randomUUID(),
    });

    const res = await draw({ diagramId: other.id, mermaid: "flowchart LR\n a --> b" });

    assert.equal(res.status, 403);
    assert.deepEqual(drawn(other.id), []);
  });

  test("puts a new diagram in a folder, and refuses one that does not exist", async () => {
    const { id } = await folders.create({ ownerId: userId, workspaceId, name: "Drawhaus" });
    const flow = { title: "Flow", mermaid: "flowchart LR\n a --> b" };

    const res = await draw({ ...flow, folder: "Drawhaus" });
    const typo = await draw({ ...flow, folder: "Drawhuas" });

    assert.equal(res.status, 201);
    assert.equal(typo.status, 400);
    assert.match(typo.body.error, /Its folders: "Drawhaus"/);
    assert.deepEqual(
      diagrams.store.map((d) => d.folderId),
      [id],
    );
  });

  const node = { id: "a", label: "a" };
  for (const [name, body, message] of [
    ["no title for a new diagram", { mermaid: "flowchart LR\n a --> b" }, /title/],
    ["Mermaid and nodes together", { title: "x", mermaid: "a", nodes: [node] }, /either/],
    ["neither Mermaid nor nodes", { title: "x" }, /either/],
    ["an unknown kind", { title: "x", nodes: [{ ...node, kind: "robot" }] }, /nodes\.0\.kind/],
    [
      "an edge to a node that is not there",
      { title: "x", nodes: [node], edges: [{ from: "a", to: "b" }] },
      /not a node/,
    ],
  ] as const) {
    test(`refuses ${name}, and says why`, async () => {
      const res = await draw(body);

      assert.equal(res.status, 400);
      assert.match(JSON.stringify(res.body), message);
    });
  }
});
