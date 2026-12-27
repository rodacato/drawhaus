import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import { Server, type Socket } from "socket.io";
import { io as connect, type Socket as ClientSocket } from "socket.io-client";
import msgpackParser from "socket.io-msgpack-parser";
import { MaintenanceMode } from "../../../application/helpers/maintenance-mode";
import { AdminUpdateUserUseCase } from "../../../application/use-cases/admin/update-user";
import { AuthenticateSocketUseCase } from "../../../application/use-cases/realtime/authenticate-socket";
import { SaveSceneUseCase } from "../../../application/use-cases/realtime/save-scene";
import { CreateSnapshotUseCase } from "../../../application/use-cases/snapshots/create-snapshot";
import { config } from "../../../infrastructure/config";
import { registerSceneHandlers } from "../../../infrastructure/socket/handlers/scene.handler";
import { handshakeAuth } from "../../../infrastructure/socket/handshake-auth";
import { maintenanceGuard } from "../../../infrastructure/socket/maintenance-guard";
import { SocketIoRealtimeNotifier } from "../../../infrastructure/socket/realtime-notifier";
import { NoopAuditLogger } from "../../fakes/noop-audit-logger";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemorySceneRepository } from "../../fakes/in-memory-scene-repository";
import { InMemorySessionRepository } from "../../fakes/in-memory-session-repository";
import { InMemoryShareRepository } from "../../fakes/in-memory-share-repository";
import { InMemorySiteSettingsRepository } from "../../fakes/in-memory-site-settings-repository";
import { InMemorySnapshotRepository } from "../../fakes/in-memory-snapshot-repository";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";

const users = new InMemoryUserRepository();
const sessions = new InMemorySessionRepository(() => users.store);
const maintenance = new MaintenanceMode(new InMemorySiteSettingsRepository());
const shares = new InMemoryShareRepository();
const scenes = new InMemorySceneRepository();
const diagrams = new InMemoryDiagramRepository(scenes);
const clients: ClientSocket[] = [];
let httpServer: HttpServer;
let io: Server;
let url: string;

before(async () => {
  httpServer = createServer();
  io = new Server(httpServer, { parser: msgpackParser });
  io.use(handshakeAuth(new AuthenticateSocketUseCase(sessions, shares)));
  io.on("connection", (socket) => {
    const { userId, roomId } = socket.handshake.auth;
    Object.assign(socket.data, { userId, isGuest: false, roomRoles: { [roomId]: "owner" } });
    socket.join(roomId);
    socket.use(maintenanceGuard(socket, maintenance));
    registerSceneHandlers(io, socket, {
      saveScene: new SaveSceneUseCase(scenes, diagrams, shares),
      createSnapshot: new CreateSnapshotUseCase(new InMemorySnapshotRepository(), scenes, diagrams),
    });
  });
  await new Promise<void>((resolve) => httpServer.listen(0, resolve));
  url = `http://127.0.0.1:${(httpServer.address() as AddressInfo).port}`;
});

after(async () => {
  clients.forEach((socket) => socket.close());
  await io.close();
});

beforeEach(() => {
  maintenance.isOn = false;
});

async function openBoard(role: "user" | "admin") {
  const user = await users.create({
    email: `${crypto.randomUUID()}@example.com`,
    name: role,
    passwordHash: "x",
  });
  users.store.find(({ id }) => id === user.id)!.role = role;
  const { token } = await sessions.create(user.id);
  const diagram = await diagrams.create({ title: "Board", ownerId: user.id });
  const scene = await scenes.create({ diagramId: diagram.id, name: "Scene 1", sortOrder: 0 });
  const socket = connect(url, {
    parser: msgpackParser,
    transports: ["websocket"],
    forceNew: true,
    extraHeaders: { cookie: `${config.cookieName}=${token}` },
    auth: { userId: user.id, roomId: diagram.id },
  });
  clients.push(socket);
  await new Promise<void>((resolve) => socket.once("connect", () => resolve()));
  const payload = (id: string) => ({
    roomId: diagram.id,
    sceneId: scene.id,
    elements: [{ id, version: 1, versionNonce: 1 }],
    appState: {},
  });
  const save = (id: string) => socket.timeout(2000).emitWithAck("save-scene", payload(id));
  const saved = () => (scene.elements as { id: string }[]).map(({ id }) => id);
  return { userId: user.id, socket, payload, save, saved };
}

describe("an open board during maintenance", () => {
  it("is told why a save is refused, and saves once maintenance ends", async () => {
    const { socket, save, saved } = await openBoard("user");
    maintenance.isOn = true;
    const told = new Promise<void>((resolve) => socket.once("maintenance", () => resolve()));

    assert.deepEqual(await save("a"), { ok: false, reason: "maintenance" });
    assert.deepEqual(saved(), []);
    await told;

    maintenance.isOn = false;
    assert.equal((await save("a")).ok, true);
    assert.deepEqual(saved(), ["a"]);
  });

  it("saves for an admin", async () => {
    const { save, saved } = await openBoard("admin");
    maintenance.isOn = true;

    assert.equal((await save("a")).ok, true);
    assert.deepEqual(saved(), ["a"]);
  });

  it("follows a change of role without a new connection", async () => {
    const { userId, save } = await openBoard("user");
    const other = await openBoard("user");
    const admin = await users.create({ email: "admin@example.com", name: "A", passwordHash: "x" });
    await users.adminUpdate(admin.id, { role: "admin" });
    const notifier = new SocketIoRealtimeNotifier();
    notifier.attach(io);
    const updateUser = new AdminUpdateUserUseCase(users, sessions, new NoopAuditLogger(), notifier);
    maintenance.isOn = true;

    await updateUser.execute(userId, admin.id, { role: "admin" });
    assert.equal((await save("a")).ok, true);
    assert.equal((await other.save("a")).ok, false);

    await updateUser.execute(userId, admin.id, { role: "user" });
    assert.deepEqual(await save("b"), { ok: false, reason: "maintenance" });
  });

  it("is told that a comment was not saved", async () => {
    const { socket } = await openBoard("user");
    maintenance.isOn = true;
    const rejected = new Promise((resolve) => socket.once("comment-rejected", resolve));

    socket.emit("comment-reply", { roomId: "r", threadId: crypto.randomUUID(), body: "Hi" });

    assert.deepEqual(await rejected, { action: "reply", reason: "failed" });
  });

  it("cannot get around it with an event whose name is not a string", async () => {
    const { socket, payload, saved } = await openBoard("user");
    maintenance.isOn = true;
    const disguised = ["save-scene"] as unknown as string;

    const answer = await socket.timeout(2000).emitWithAck(disguised, payload("a"));

    assert.deepEqual(answer, { ok: false, reason: "invalid-payload" });
    assert.deepEqual(saved(), []);
  });
});

describe("the maintenance guard", () => {
  it("lets an event go on before it returns, so a socket that closes right after does not lose it", () => {
    const socket = { rooms: new Set(), emit: () => true } as unknown as Socket;
    let dispatched = false;

    maintenanceGuard(socket, maintenance)(["save-scene", {}], () => {
      dispatched = true;
    });

    assert.equal(dispatched, true);
  });
});
