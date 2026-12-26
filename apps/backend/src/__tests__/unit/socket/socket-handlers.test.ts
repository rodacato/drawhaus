import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { EVENT_ERROR, onEvent } from "../../../infrastructure/socket/helpers";
import { registerRoomHandlers } from "../../../infrastructure/socket/handlers/room.handler";
import { registerSceneHandlers } from "../../../infrastructure/socket/handlers/scene.handler";
import { registerLockHandlers } from "../../../infrastructure/socket/handlers/lock.handler";
import { registerCursorHandlers } from "../../../infrastructure/socket/handlers/cursor.handler";
import { registerCommentHandlers } from "../../../infrastructure/socket/handlers/comment.handler";
import { JoinRoomUseCase } from "../../../application/use-cases/realtime/join-room";
import { JoinRoomGuestUseCase } from "../../../application/use-cases/realtime/join-room-guest";
import { SaveSceneUseCase } from "../../../application/use-cases/realtime/save-scene";
import { CreateSnapshotUseCase } from "../../../application/use-cases/snapshots/create-snapshot";
import { CreateCommentUseCase } from "../../../application/use-cases/comments/create-comment";
import { ReplyCommentUseCase } from "../../../application/use-cases/comments/reply-comment";
import { ResolveCommentUseCase } from "../../../application/use-cases/comments/resolve-comment";
import { DeleteCommentUseCase } from "../../../application/use-cases/comments/delete-comment";
import { SyncToDriveUseCase } from "../../../application/use-cases/drive/sync-to-drive";
import { InMemoryUserRepository } from "../../fakes/in-memory-user-repository";
import { InMemorySessionRepository } from "../../fakes/in-memory-session-repository";
import { InMemoryDiagramRepository } from "../../fakes/in-memory-diagram-repository";
import { InMemorySceneRepository } from "../../fakes/in-memory-scene-repository";
import { InMemoryCommentRepository } from "../../fakes/in-memory-comment-repository";
import { InMemoryShareRepository } from "../../fakes/in-memory-share-repository";
import { InMemorySnapshotRepository } from "../../fakes/in-memory-snapshot-repository";
import { InMemoryDriveBackupRepository } from "../../fakes/in-memory-drive-backup-repository";
import { InMemoryFolderRepository } from "../../fakes/in-memory-folder-repository";
import { FakeGoogleDriveService } from "../../fakes/fake-google-drive-service";
import { FakeTokenRefresher } from "../../fakes/fake-token-refresher";
import { FakeIo, FakeSocket } from "../../fakes/fake-socket";

const CLIENT_EVENTS = [
  "join-room",
  "join-room-guest",
  "scene-update",
  "scene-delta",
  "save-scene",
  "request-edit-lock",
  "release-edit-lock",
  "raise-hand",
  "lower-hand",
  "pointer-move",
  "selection-change",
  "viewport-update",
  "request-viewport",
  "comment-create",
  "comment-reply",
  "comment-resolve",
  "comment-delete",
].sort((a, b) => a.localeCompare(b));

const MALFORMED: unknown[] = [undefined, null, 42, "room", [], {}, { roomId: 123 }];

function setup() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository(() => users.store);
  const diagrams = new InMemoryDiagramRepository();
  const scenes = new InMemorySceneRepository();
  const comments = new InMemoryCommentRepository(() => users.store);
  const shares = new InMemoryShareRepository();
  const snapshots = new InMemorySnapshotRepository();
  const createSnapshot = new CreateSnapshotUseCase(snapshots, scenes, diagrams);
  const drive = new FakeGoogleDriveService();
  const driveBackups = new InMemoryDriveBackupRepository();
  const tokens = new FakeTokenRefresher();

  const socket = new FakeSocket();
  const io = new FakeIo([socket]);
  const server = io.asServer();
  const client = socket.asSocket();

  registerRoomHandlers(server, client, {
    joinRoom: new JoinRoomUseCase(sessions, diagrams, scenes),
    joinRoomGuest: new JoinRoomGuestUseCase(shares, diagrams, scenes),
    createSnapshot,
  });
  registerSceneHandlers(server, client, {
    saveScene: new SaveSceneUseCase(scenes, diagrams, shares),
    syncToDrive: new SyncToDriveUseCase(
      drive,
      driveBackups,
      tokens,
      diagrams,
      new InMemoryFolderRepository(),
    ),
    createSnapshot,
  });
  registerLockHandlers(server, client);
  registerCursorHandlers(client, server);
  registerCommentHandlers(server, client, {
    createComment: new CreateCommentUseCase(comments, diagrams, scenes),
    replyComment: new ReplyCommentUseCase(comments, diagrams),
    resolveComment: new ResolveCommentUseCase(comments, diagrams),
    deleteComment: new DeleteCommentUseCase(comments, diagrams),
  });

  return {
    socket,
    io,
    users,
    sessions,
    diagrams,
    scenes,
    comments,
    shares,
    snapshots,
    drive,
    driveBackups,
    tokens,
  };
}

async function joinAsOwner(h: ReturnType<typeof setup>) {
  const user = await h.users.create({ email: "owner@test.com", name: "Owner", passwordHash: "h" });
  const session = await h.sessions.create(user.id);
  const diagram = await h.diagrams.create({ title: "Board", ownerId: user.id });
  h.socket.handshake.headers.cookie = `drawhaus_session=${session.token}`;
  await h.socket.receive("join-room", { roomId: diagram.id });
  const [scene] = await h.scenes.findByDiagram(diagram.id);
  h.socket.emitted = [];
  return { user, diagram, scene };
}

function eventsNamed<T extends { event: string }>(list: T[], name: string): T[] {
  return list.filter((e) => e.event === name);
}

describe("socket handlers — malformed payloads", () => {
  it("registers every client event through the validating wrapper", () => {
    const { socket } = setup();
    const registered = socket
      .events()
      .filter((e) => e !== "disconnecting")
      .sort((a, b) => a.localeCompare(b));
    assert.deepEqual(registered, CLIENT_EVENTS);
  });

  it("never throws and answers with event-error instead of room-error", async () => {
    for (const event of CLIENT_EVENTS) {
      const { socket } = setup();
      for (const payload of MALFORMED) {
        socket.emitted = [];
        await assert.doesNotReject(
          socket.receive(event, payload),
          `${event} <- ${String(payload)}`,
        );
        assert.deepEqual(socket.emitted, [
          { event: EVENT_ERROR, payload: { event, message: "Invalid payload" } },
        ]);
      }
    }
  });

  it("drops a scene-delta whose changed list holds a non-object", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);

    await assert.doesNotReject(
      h.socket.receive("scene-delta", { roomId: diagram.id, changed: [null], removedIds: [] }),
    );

    assert.equal(eventsNamed(h.socket.broadcasts, "scene-delta-received").length, 0);
    assert.equal(eventsNamed(h.socket.emitted, EVENT_ERROR).length, 1);
  });

  it("contains exceptions a handler throws synchronously or asynchronously", async () => {
    const socket = new FakeSocket();
    onEvent(socket.asSocket(), "boom-sync", z.object({}), () => {
      throw new Error("sync");
    });
    onEvent(socket.asSocket(), "boom-async", z.object({}), async () => {
      throw new Error("async");
    });

    await assert.doesNotReject(socket.receive("boom-sync", {}));
    await assert.doesNotReject(socket.receive("boom-async", {}));
  });

  it("survives a presence lookup failure while disconnecting", async () => {
    const h = setup();
    await joinAsOwner(h);
    h.io.failFetch = true;

    await assert.doesNotReject(h.socket.receive("disconnecting", "transport close"));
  });
});

describe("socket handlers — valid payloads keep their behavior", () => {
  it("join-room with a valid session joins the room and its first scene", async () => {
    const h = setup();
    const { diagram, scene } = await joinAsOwner(h);

    assert.ok(h.socket.rooms.has(diagram.id));
    assert.ok(h.socket.rooms.has(`${diagram.id}:${scene.id}`));
    assert.equal(h.socket.data.activeSceneId, scene.id);
  });

  it("join-room with an unknown session still reports room-error", async () => {
    const h = setup();
    const diagram = await h.diagrams.create({ title: "Board", ownerId: "someone" });
    h.socket.handshake.headers.cookie = "drawhaus_session=unknown";

    await h.socket.receive("join-room", { roomId: diagram.id });

    assert.deepEqual(h.socket.emitted, [
      { event: "room-error", payload: { message: "Join failed" } },
    ]);
  });

  it("a pointer is relayed for a joined room and dropped for any other", async () => {
    const h = setup();
    const { user, diagram } = await joinAsOwner(h);

    const move = {
      pointer: { x: 1, y: 2, tool: "laser" },
      button: "down",
      samples: [{ t: 5, x: 1, y: 2 }],
    };

    await h.socket.receive("pointer-move", { roomId: diagram.id, ...move, volatile: false });
    await h.socket.receive("pointer-move", { roomId: diagram.id, ...move, volatile: true });
    await h.socket.receive("pointer-move", { roomId: "not-joined", ...move, volatile: true });

    const relayed = {
      room: diagram.id,
      event: "pointer-moved",
      payload: { userId: user.id, ...move },
    };
    assert.deepEqual(eventsNamed(h.socket.broadcasts, "pointer-moved"), [relayed, relayed]);
  });

  it("a flood of pointers that ask not to be lost ends as plain movement", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);
    const move = { pointer: { x: 1, y: 2, tool: "pointer" }, button: "up", samples: [] };

    for (let i = 0; i < 40; i += 1) {
      await h.socket.receive("pointer-move", { roomId: diagram.id, ...move, volatile: false });
    }

    assert.equal(eventsNamed(h.socket.broadcasts, "pointer-moved").length, 40);
    assert.equal(h.socket.volatileUses, 10);
  });

  it("a selection is relayed for a joined room and dropped for any other", async () => {
    const h = setup();
    const { user, diagram } = await joinAsOwner(h);

    await h.socket.receive("selection-change", { roomId: diagram.id, elementIds: ["a"] });
    await h.socket.receive("selection-change", { roomId: "not-joined", elementIds: ["b"] });

    assert.deepEqual(eventsNamed(h.socket.broadcasts, "selection-changed"), [
      {
        room: diagram.id,
        event: "selection-changed",
        payload: { userId: user.id, elementIds: ["a"] },
      },
    ]);
  });

  it("save-scene without sceneId persists the active scene and confirms", async () => {
    const h = setup();
    const { diagram, scene } = await joinAsOwner(h);

    await h.socket.receive("save-scene", {
      roomId: diagram.id,
      sceneId: null,
      elements: [{ id: "el1", version: 1 }],
      appState: { zoom: 1 },
    });

    const saved = await h.scenes.findById(scene.id);
    assert.deepEqual(
      (saved!.elements as { id: string }[]).map((e) => e.id),
      ["el1"],
    );
    assert.deepEqual(eventsNamed(h.socket.emitted, "scene-saved"), [
      { event: "scene-saved", payload: { roomId: diagram.id, sceneId: scene.id } },
    ]);
  });

  it("comment-create tells the sender when the rate limit drops a post", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);

    for (let i = 0; i < 12; i++) {
      await h.socket.receive("comment-create", {
        roomId: diagram.id,
        elementId: "el1",
        body: `note ${i}`,
      });
    }

    assert.equal(eventsNamed(h.socket.emitted, "comment-created").length, 10);
    assert.deepEqual(eventsNamed(h.socket.emitted, "comment-rejected"), [
      { event: "comment-rejected", payload: { action: "create", reason: "rate-limited" } },
      { event: "comment-rejected", payload: { action: "create", reason: "rate-limited" } },
    ]);
  });

  it("comment-reply tells the sender when the thread cannot take the reply", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);

    await h.socket.receive("comment-reply", {
      roomId: diagram.id,
      threadId: "00000000-0000-4000-8000-000000000000",
      body: "hello",
    });

    assert.deepEqual(eventsNamed(h.socket.emitted, "comment-rejected"), [
      { event: "comment-rejected", payload: { action: "reply", reason: "failed" } },
    ]);
  });
});

describe("socket handlers — scene binding", () => {
  it("save-scene with another diagram's sceneId persists nothing and raises no room-error", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);
    const victim = await h.scenes.create({
      diagramId: "victim-diagram",
      name: "Scene 1",
      sortOrder: 0,
      elements: [{ id: "keep", version: 1 }],
    });

    await h.socket.receive("save-scene", {
      roomId: diagram.id,
      sceneId: victim.id,
      elements: [{ id: "evil", version: 1 }],
      appState: {},
    });

    const untouched = await h.scenes.findById(victim.id);
    assert.deepEqual(untouched!.elements, [{ id: "keep", version: 1 }]);
    assert.equal(eventsNamed(h.socket.emitted, "scene-saved").length, 0);
    assert.deepEqual(eventsNamed(h.socket.emitted, "room-error"), []);
  });
});

describe("socket handlers — scene revisions (ADR-026)", () => {
  it("join-room sends the scene's revision with scene-from-db", async () => {
    const h = setup();
    const { diagram, scene } = await joinAsOwner(h);
    await h.scenes.updateScene(scene.id, [{ id: "restored", version: 1 }], {});

    await h.socket.receive("join-room", { roomId: diagram.id });

    const [fromDb] = eventsNamed(h.socket.emitted, "scene-from-db");
    assert.equal((fromDb.payload as { revision: number }).revision, 1);
  });

  it("a save computed before a replace persists nothing and gets the current scene back", async () => {
    const h = setup();
    const { diagram, scene } = await joinAsOwner(h);
    const seen = scene.revision;
    await h.scenes.updateScene(scene.id, [{ id: "restored", version: 1 }], {});

    await h.socket.receive("save-scene", {
      roomId: diagram.id,
      sceneId: scene.id,
      elements: [{ id: "edited-before-restore", version: 1 }],
      appState: {},
      revision: seen,
    });

    const stored = await h.scenes.findById(scene.id);
    assert.deepEqual(stored!.elements, [{ id: "restored", version: 1 }]);
    assert.deepEqual(eventsNamed(h.socket.emitted, "scene-saved"), []);
    assert.deepEqual(eventsNamed(h.socket.emitted, "scene-from-db"), [
      {
        event: "scene-from-db",
        payload: {
          elements: [{ id: "restored", version: 1 }],
          appState: {},
          activeSceneId: scene.id,
          revision: seen + 1,
          edits: [],
        },
      },
    ]);
  });

  it("a save on the current revision is merged and confirmed", async () => {
    const h = setup();
    const { diagram, scene } = await joinAsOwner(h);

    await h.socket.receive("save-scene", {
      roomId: diagram.id,
      sceneId: scene.id,
      elements: [{ id: "el1", version: 1 }],
      appState: {},
      revision: scene.revision,
    });

    const stored = await h.scenes.findById(scene.id);
    assert.deepEqual(stored!.elements, [{ id: "el1", version: 1 }]);
    assert.equal(eventsNamed(h.socket.emitted, "scene-saved").length, 1);
    assert.equal(eventsNamed(h.socket.emitted, "scene-from-db").length, 0);
  });

  it("deltas and full updates are relayed with the sender's revision", async () => {
    const h = setup();
    const { diagram } = await joinAsOwner(h);

    await h.socket.receive("scene-delta", {
      roomId: diagram.id,
      changed: [{ id: "a", version: 2 }],
      removedIds: [],
      revision: 3,
    });
    await h.socket.receive("scene-update", { roomId: diagram.id, elements: [], revision: 3 });

    const relayed = [
      ...eventsNamed(h.socket.broadcasts, "scene-delta-received"),
      ...eventsNamed(h.socket.broadcasts, "scene-updated"),
    ].map((b) => (b.payload as { revision: number }).revision);
    assert.deepEqual(relayed, [3, 3]);
  });
});

async function joinAsGuestEditor(h: ReturnType<typeof setup>) {
  const owner = await h.users.create({ email: "owner@test.com", name: "Owner", passwordHash: "h" });
  const diagram = await h.diagrams.create({ title: "Board", ownerId: owner.id });
  const link = await h.shares.create({
    diagramId: diagram.id,
    createdBy: owner.id,
    role: "editor",
    expiresAt: null,
  });
  await h.socket.receive("join-room-guest", { shareToken: link.token, guestName: "Gus" });
  h.socket.emitted = [];
  return { diagram };
}

async function joinAsEditor(h: ReturnType<typeof setup>) {
  const owner = await h.users.create({ email: "owner@test.com", name: "Owner", passwordHash: "h" });
  const editor = await h.users.create({ email: "ed@test.com", name: "Editor", passwordHash: "h" });
  const diagram = await h.diagrams.create({ title: "Board", ownerId: owner.id });
  h.diagrams.members.push({ diagramId: diagram.id, userId: editor.id, role: "editor" });
  const session = await h.sessions.create(editor.id);
  h.socket.handshake.headers.cookie = `drawhaus_session=${session.token}`;
  await h.socket.receive("join-room", { roomId: diagram.id });
  h.socket.emitted = [];
  return { editor, diagram };
}

async function saveAndFlushSideEffects(h: ReturnType<typeof setup>, roomId: string) {
  await h.socket.receive("save-scene", {
    roomId,
    sceneId: null,
    elements: [{ id: "el1", version: 1 }],
    appState: {},
  });
  await new Promise((resolve) => setImmediate(resolve));
}

describe("socket handlers — save-scene side effects", () => {
  it("a guest editor's save records the interval snapshot without an author", async () => {
    const h = setup();
    const { diagram } = await joinAsGuestEditor(h);

    await saveAndFlushSideEffects(h, diagram.id);

    assert.deepEqual(
      h.snapshots.store.map((s) => ({ trigger: s.trigger, createdBy: s.createdBy })),
      [{ trigger: "interval", createdBy: null }],
    );
    assert.equal(eventsNamed(h.io.broadcasts, "snapshot-created").length, 1);
  });

  it("a guest editor's save does not run Drive sync", async () => {
    const h = setup();
    const { diagram } = await joinAsGuestEditor(h);

    await saveAndFlushSideEffects(h, diagram.id);

    assert.deepEqual(eventsNamed(h.socket.emitted, "drive-sync-status"), []);
  });

  it("a signed-in editor's save is still attributed to them and synced to their Drive", async () => {
    const h = setup();
    const { editor, diagram } = await joinAsEditor(h);
    await h.driveBackups.upsertSettings(editor.id, { enabled: true });
    h.tokens.setToken(editor.id, "editor-token");

    await saveAndFlushSideEffects(h, diagram.id);

    assert.deepEqual(
      h.snapshots.store.map((s) => s.createdBy),
      [editor.id],
    );
    assert.deepEqual(
      h.driveBackups.mappings.map((m) => ({ userId: m.userId, diagramId: m.diagramId })),
      [{ userId: editor.id, diagramId: diagram.id }],
    );
  });
});

describe("socket handlers — comments", () => {
  it("a guest's comment is answered with a sign-in rejection and stores nothing", async () => {
    const h = setup();
    const { diagram } = await joinAsGuestEditor(h);

    await h.socket.receive("comment-create", { roomId: diagram.id, elementId: "el1", body: "hi" });

    assert.deepEqual(eventsNamed(h.socket.emitted, "comment-rejected"), [
      { event: "comment-rejected", payload: { action: "create", reason: "sign-in-required" } },
    ]);
    assert.deepEqual(await h.comments.findByDiagram(diagram.id), []);
  });

  it("a thread of another diagram cannot be resolved or deleted through a joined room", async () => {
    const h = setup();
    const { editor, diagram } = await joinAsEditor(h);
    const foreign = await h.diagrams.create({ title: "Foreign", ownerId: editor.id });
    const thread = await h.comments.createThread({
      diagramId: foreign.id,
      elementId: "el1",
      authorId: editor.id,
      body: "root",
    });

    await h.socket.receive("comment-resolve", {
      roomId: diagram.id,
      threadId: thread.id,
      resolved: true,
    });
    await h.socket.receive("comment-delete", { roomId: diagram.id, threadId: thread.id });

    assert.equal(eventsNamed(h.socket.emitted, "comment-rejected").length, 2);
    assert.deepEqual(eventsNamed(h.socket.emitted, "comment-resolved"), []);
    assert.deepEqual(eventsNamed(h.socket.emitted, "comment-deleted"), []);
    assert.deepEqual(eventsNamed(h.socket.broadcasts, "comment-deleted"), []);
    const stored = await h.comments.findThreadById(thread.id);
    assert.equal(stored?.resolved, false);
  });
});
