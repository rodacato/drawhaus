import { beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { ensurePersonalWorkspace } from "../../application/helpers/personal-workspace";
import { AdminDeleteUserUseCase } from "../../application/use-cases/admin/delete-user";
import { DeleteAccountUseCase } from "../../application/use-cases/auth/delete-account";
import { DeleteWorkspaceUseCase } from "../../application/use-cases/workspaces/delete-workspace";
import { pool, withTransaction } from "../../infrastructure/db";
import { PgApiKeyRepository } from "../../infrastructure/persistence/pg-api-key-repository";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { PgFolderRepository } from "../../infrastructure/persistence/pg-folder-repository";
import { PgSessionRepository } from "../../infrastructure/persistence/pg-session-repository";
import { PgTagRepository } from "../../infrastructure/persistence/pg-tag-repository";
import { PgTemplateRepository } from "../../infrastructure/persistence/pg-template-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
import { PgWorkspaceInvitationRepository } from "../../infrastructure/persistence/pg-workspace-invitation-repository";
import { PgWorkspaceRepository } from "../../infrastructure/persistence/pg-workspace-repository";
import { FakeHasher } from "../fakes/fake-hasher";
import { FakeRealtimeNotifier } from "../fakes/fake-realtime-notifier";
import { NoopAuditLogger } from "../fakes/noop-audit-logger";
import {
  addDiagramMember,
  addWorkspaceMember,
  countRows,
  createUser,
  createWorkspace,
  waitForLockWaiter,
} from "./fixtures";
import { useTestDatabase } from "./test-database";

useTestDatabase();

const users = new PgUserRepository();
const workspaces = new PgWorkspaceRepository();
const diagrams = new PgDiagramRepository();
const folders = new PgFolderRepository();
const templates = new PgTemplateRepository();
const apiKeys = new PgApiKeyRepository();
const tags = new PgTagRepository();

const personalOf = async (userId: string) => (await workspaces.findPersonal(userId))!.id;

async function placeOf(diagramId: string) {
  const { rows } = await pool.query<{ workspace_id: string | null; folder_id: string | null }>(
    "SELECT workspace_id, folder_id FROM diagrams WHERE id = $1",
    [diagramId],
  );
  return [rows[0].workspace_id, rows[0].folder_id];
}

describe("the migration to personal workspaces", () => {
  const file = "../../migrations/1798502400000_personal-workspaces.sql";
  const sql = readFileSync(path.resolve(__dirname, file), "utf8");
  const migrate = () => withTransaction((client) => client.query(sql));

  beforeEach(() => pool.query("DROP INDEX workspaces_personal_owner_idx"));

  async function oldPersonal(ownerId: string, createdAt: string) {
    const { id } = await workspaces.create({ name: "Personal", ownerId, isPersonal: true });
    await pool.query("UPDATE workspaces SET created_at = $1 WHERE id = $2", [createdAt, id]);
    return id;
  }

  it("puts loose diagrams and folders in the personal workspace of their owner", async () => {
    const [ana, bob] = [await createUser(), await createUser()];
    const anas = await oldPersonal(ana, "2026-01-01");
    const folder = await folders.create({ ownerId: ana, name: "Loose" });
    const filed = await diagrams.create({ ownerId: ana, title: "Filed", folderId: folder.id });
    const trashed = await diagrams.create({ ownerId: ana, title: "Trashed" });
    await diagrams.trash(trashed.id);
    // Bob never had a personal workspace, and his diagram is in a folder of Ana.
    const bobs = await diagrams.create({ ownerId: bob, title: "Bob", folderId: folder.id });

    await migrate();

    assert.equal((await folders.findById(folder.id))!.workspaceId, anas);
    assert.deepEqual(await placeOf(filed.id), [anas, folder.id]);
    assert.deepEqual(await placeOf(trashed.id), [anas, null]);
    assert.ok(await diagrams.findTrashed(trashed.id));
    const created = (await workspaces.findPersonal(bob))!;
    assert.deepEqual(await placeOf(bobs.id), [created.id, null]);
    assert.equal(await workspaces.findMemberRole(created.id, bob), "admin");
    const { name, description, color, icon } = await ensurePersonalWorkspace(
      workspaces,
      await createUser(),
    );
    assert.partialDeepStrictEqual(created, { name, description, color, icon });
  });

  it("leaves alone what is in a workspace, and who has nothing loose", async () => {
    const owner = await createUser();
    const workspaceId = await createWorkspace(owner);
    const folder = await folders.create({ ownerId: owner, workspaceId, name: "F" });
    const placed = await diagrams.create({
      ownerId: owner,
      title: "D",
      workspaceId,
      folderId: folder.id,
    });

    await migrate();

    assert.deepEqual(await placeOf(placed.id), [workspaceId, folder.id]);
    assert.equal(await workspaces.findPersonal(owner), null);
  });

  it("merges the duplicates in the oldest one, with all that was in them", async () => {
    const owner = await createUser();
    const newer = await oldPersonal(owner, "2026-02-01");
    const oldest = await oldPersonal(owner, "2026-01-01");
    const folder = await folders.create({ ownerId: owner, workspaceId: newer, name: "F" });
    const board = await diagrams.create({
      ownerId: owner,
      title: "D",
      workspaceId: newer,
      folderId: folder.id,
    });
    const trashed = await diagrams.create({ ownerId: owner, title: "T", workspaceId: newer });
    await diagrams.trash(trashed.id);
    const tag = await tags.create(owner, "Red", "#ff0000");
    await tags.assignToDiagram(board.id, tag.id);
    const template = await templates.create({
      creatorId: owner,
      workspaceId: newer,
      title: "T",
      description: "",
      category: "general",
      elements: [],
      appState: {},
    });
    const key = await apiKeys.create({
      userId: owner,
      workspaceId: newer,
      name: "Agent",
      keyPrefix: "dhk_",
      keyHash: "hash",
      readOnly: false,
      expiresAt: null,
    });

    await migrate();

    assert.equal(await countRows("workspaces", "owner_id = $1", [owner]), 1);
    assert.equal(await personalOf(owner), oldest);
    assert.deepEqual(await placeOf(board.id), [oldest, folder.id]);
    assert.deepEqual(await placeOf(trashed.id), [oldest, null]);
    assert.equal((await folders.findById(folder.id))!.workspaceId, oldest);
    assert.equal((await templates.findById(template.id))!.workspaceId, oldest);
    assert.equal(await countRows("diagram_tags", "diagram_id = $1", [board.id]), 1);
    assert.equal(await countRows("api_keys", "id = $1 AND workspace_id = $2", [key.id, oldest]), 1);
  });

  it("keeps apart a duplicate with other people in it, as a shared workspace", async () => {
    const [owner, guest] = [await createUser(), await createUser()];
    const shared = await oldPersonal(owner, "2026-01-01");
    const own = await oldPersonal(owner, "2026-02-01");
    await addWorkspaceMember(shared, guest, "viewer");
    const secret = await diagrams.create({ ownerId: owner, title: "Secret", workspaceId: own });

    await migrate();

    assert.equal(await personalOf(owner), own);
    assert.equal((await workspaces.findById(shared))!.isPersonal, false);
    assert.equal(await workspaces.findMemberRole(shared, guest), "viewer");
    assert.equal(await diagrams.findAccessRole(secret.id, guest), null);
  });

  it("makes a new personal one when the only one has other people in it", async () => {
    const [owner, guest] = [await createUser(), await createUser()];
    const shared = await oldPersonal(owner, "2026-01-01");
    await addWorkspaceMember(shared, guest, "editor");
    const secret = await diagrams.create({ ownerId: owner, title: "Secret" });
    const known = await diagrams.create({ ownerId: owner, title: "Known", workspaceId: shared });

    await migrate();

    const personal = await personalOf(owner);
    assert.notEqual(personal, shared);
    assert.deepEqual(await placeOf(secret.id), [personal, null]);
    assert.equal(await diagrams.findAccessRole(secret.id, guest), null);
    assert.deepEqual(await placeOf(known.id), [shared, null]);
    assert.equal(await diagrams.findAccessRole(known.id, guest), "editor");
  });

  it("stops being personal with an open invitation, and not with an old one", async () => {
    const [invited, quiet] = [await createUser(), await createUser()];
    const open = await oldPersonal(invited, "2026-01-01");
    const closed = await oldPersonal(quiet, "2026-01-01");
    const day = 86_400_000;
    for (const [workspaceId, invitedBy, expires] of [
      [open, invited, day],
      [closed, quiet, -day],
    ] as const) {
      await new PgWorkspaceInvitationRepository().create({
        workspaceId,
        email: "guest@test.local",
        role: "editor",
        token: workspaceId,
        invitedBy,
        expiresAt: new Date(Date.now() + expires),
      });
    }

    await migrate();

    assert.equal(await workspaces.findPersonal(invited), null);
    assert.equal(await personalOf(quiet), closed);
  });

  it("waits for a diagram and a key that are being created in a duplicate, and keeps them", async () => {
    const owner = await createUser();
    const oldest = await oldPersonal(owner, "2026-01-01");
    const newer = await oldPersonal(owner, "2026-02-01");
    const client = await pool.connect();
    let migration: Promise<unknown>;
    try {
      await client.query("BEGIN");
      await client.query(
        "INSERT INTO diagrams (owner_id, workspace_id, title) VALUES ($1, $2, 'Late')",
        [owner, newer],
      );
      await client.query(
        `INSERT INTO api_keys (user_id, workspace_id, name, key_prefix, key_hash)
         VALUES ($1, $2, 'Late', 'dhk_', 'hash')`,
        [owner, newer],
      );
      migration = migrate();
      await waitForLockWaiter();
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await migration;

    const [late] = await diagrams.findByUser(owner);
    assert.deepEqual(await placeOf(late.id), [oldest, null]);
    assert.equal(await countRows("api_keys", "workspace_id = $1", [oldest]), 1);
  });

  it("changes nothing when run again", async () => {
    const owner = await createUser();
    const loose = await diagrams.create({ ownerId: owner, title: "Loose" });
    await migrate();
    const before = await placeOf(loose.id);

    await migrate();

    assert.deepEqual(await placeOf(loose.id), before);
    assert.equal(await countRows("workspaces"), 1);
  });
});

describe("ensurePersonalWorkspace", () => {
  it("gives the same workspace to calls at the same time", async () => {
    const owner = await createUser();

    const found = await Promise.all(
      Array.from({ length: 5 }, () => ensurePersonalWorkspace(workspaces, owner)),
    );

    assert.equal(new Set(found.map((w) => w.id)).size, 1);
    assert.equal(await countRows("workspaces", "owner_id = $1", [owner]), 1);
    assert.equal(await workspaces.findMemberRole(found[0].id, owner), "admin");
  });

  it("waits for another call that has not finished, and takes its workspace", async () => {
    const owner = await createUser();
    const client = await pool.connect();
    let second: ReturnType<typeof ensurePersonalWorkspace>;
    let firstId: string;
    try {
      await client.query("BEGIN");
      const { rows } = await client.query<{ id: string }>(
        "INSERT INTO workspaces (name, owner_id, is_personal) VALUES ('P', $1, true) RETURNING id",
        [owner],
      );
      firstId = rows[0].id;
      second = ensurePersonalWorkspace(workspaces, owner);
      await waitForLockWaiter();
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    assert.equal((await second).id, firstId);
  });
});

describe("what other people have in a workspace that is deleted", () => {
  /** A workspace with a folder of its owner and one of a former member, with diagrams in both. */
  async function sharedWorkspace() {
    const [owner, former] = [await createUser("Owner"), await createUser("Former")];
    const workspaceId = await createWorkspace(owner);
    await addWorkspaceMember(workspaceId, former, "editor");
    const ofOwner = await folders.create({ ownerId: owner, workspaceId, name: "Owner's" });
    const ofFormer = await folders.create({ ownerId: former, workspaceId, name: "Former's" });
    const create = (ownerId: string, folderId: string) =>
      diagrams.create({ ownerId, title: "D", workspaceId, folderId });
    const kept = await create(former, ofFormer.id);
    const unfiled = await create(former, ofOwner.id);
    const trashed = await create(former, ofFormer.id);
    await diagrams.trash(trashed.id);
    const ownersOwn = await create(owner, ofOwner.id);
    // Only the membership goes: this is about content whose owner is not a member.
    await pool.query("DELETE FROM workspace_members WHERE user_id = $1", [former]);
    return { owner, former, workspaceId, ofOwner, ofFormer, kept, unfiled, trashed, ownersOwn };
  }

  type Shared = Awaited<ReturnType<typeof sharedWorkspace>>;

  async function assertFormerKeepsAll(shared: Shared) {
    const personal = await personalOf(shared.former);
    assert.deepEqual(await placeOf(shared.kept.id), [personal, shared.ofFormer.id]);
    assert.deepEqual(await placeOf(shared.unfiled.id), [personal, null]);
    assert.deepEqual(await placeOf(shared.trashed.id), [personal, shared.ofFormer.id]);
    assert.equal((await folders.findById(shared.ofFormer.id))!.workspaceId, personal);
    assert.equal(await workspaces.findById(shared.workspaceId), null);
    assert.equal(await countRows("diagrams", "workspace_id IS NULL"), 0);
    assert.equal(await countRows("folders", "workspace_id IS NULL"), 0);
  }

  it("goes to their personal workspace when its owner deletes it", async () => {
    const shared = await sharedWorkspace();

    await new DeleteWorkspaceUseCase(workspaces, new FakeRealtimeNotifier()).execute(
      shared.workspaceId,
      shared.owner,
    );

    await assertFormerKeepsAll(shared);
    const owners = await personalOf(shared.owner);
    assert.deepEqual(await placeOf(shared.ownersOwn.id), [owners, shared.ofOwner.id]);
    assert.equal(await diagrams.findAccessRole(shared.kept.id, shared.owner), null);
  });

  it("goes to their personal workspace when an admin deletes its owner", async () => {
    const shared = await sharedWorkspace();
    const admin = await createUser("Admin");
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin]);

    await new AdminDeleteUserUseCase(
      users,
      new PgSessionRepository(),
      new NoopAuditLogger(),
      new FakeRealtimeNotifier(),
    ).execute(shared.owner, admin);

    await assertFormerKeepsAll(shared);
    assert.equal(await diagrams.findById(shared.ownersOwn.id), null);
    assert.equal(await countRows("workspaces", "owner_id = $1", [shared.owner]), 0);
  });

  describe("closes the boards that people have open and can no longer read", () => {
    async function openBoards() {
      const shared = await sharedWorkspace();
      const [member, guest] = [await createUser("Member"), await createUser("Guest")];
      for (const id of [member, guest]) {
        await addWorkspaceMember(shared.workspaceId, id, "editor");
      }
      await addWorkspaceMember(shared.workspaceId, shared.former, "viewer");
      const members = await diagrams.create({
        ownerId: member,
        title: "M",
        workspaceId: shared.workspaceId,
      });
      // This guest keeps one board by a share of their own.
      await addDiagramMember(members.id, guest, "viewer");
      const ids = {
        former: [shared.kept.id, shared.unfiled.id],
        owner: [shared.ownersOwn.id],
        member: [members.id],
      };
      return { ...shared, member, guest, ids };
    }

    const byUser = (notifier: FakeRealtimeNotifier) =>
      Object.fromEntries(
        notifier.accessesRevoked.flatMap((event) =>
          event.kind === "diagram-access" ? [[event.userId, new Set(event.diagramIds)]] : [],
        ),
      );

    it("when the workspace is deleted", async () => {
      const { owner, former, member, guest, workspaceId, ids } = await openBoards();
      const notifier = new FakeRealtimeNotifier();

      await new DeleteWorkspaceUseCase(workspaces, notifier).execute(workspaceId, owner);

      assert.deepEqual(byUser(notifier), {
        [owner]: new Set([...ids.former, ...ids.member]),
        [former]: new Set([...ids.owner, ...ids.member]),
        [member]: new Set([...ids.former, ...ids.owner]),
        [guest]: new Set([...ids.former, ...ids.owner]),
      });
      for (const [userId, lost] of Object.entries(byUser(notifier))) {
        for (const id of lost) assert.equal(await diagrams.findAccessRole(id, userId), null);
      }
    });

    it("when an admin deletes its owner", async () => {
      const { owner, former, member, guest, ids } = await openBoards();
      const admin = await createUser("Admin");
      await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin]);
      const notifier = new FakeRealtimeNotifier();

      await new AdminDeleteUserUseCase(
        users,
        new PgSessionRepository(),
        new NoopAuditLogger(),
        notifier,
      ).execute(owner, admin);

      assert.deepEqual(notifier.accessesRevoked[0], { kind: "user-sessions", userId: owner });
      assert.deepEqual(byUser(notifier), {
        [former]: new Set([...ids.owner, ...ids.member]),
        [member]: new Set([...ids.former, ...ids.owner]),
        [guest]: new Set([...ids.former, ...ids.owner]),
      });
    });
  });

  it("stays in a workspace that is given to somebody else while its owner is deleted", async () => {
    const { owner, former, workspaceId, ofFormer, kept } = await sharedWorkspace();
    const heir = await createUser("Heir");
    const client = await pool.connect();
    let deletion: Promise<unknown>;
    try {
      await client.query("BEGIN");
      await client.query("UPDATE workspaces SET owner_id = $1 WHERE id = $2", [heir, workspaceId]);
      deletion = users.delete(owner, { moveContent: true });
      await waitForLockWaiter();
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await deletion;

    assert.equal(await users.findById(owner), null);
    assert.equal((await workspaces.findById(workspaceId))!.ownerId, heir);
    assert.deepEqual(await placeOf(kept.id), [workspaceId, ofFormer.id]);
    assert.equal(await workspaces.findPersonal(former), null);
  });

  it("goes to their personal workspace when its owner deletes the account", async () => {
    const shared = await sharedWorkspace();

    await new DeleteAccountUseCase(
      users,
      new FakeHasher(),
      new NoopAuditLogger(),
      workspaces,
      new FakeRealtimeNotifier(),
      () => {},
    ).execute(shared.owner, null);

    await assertFormerKeepsAll(shared);
    assert.equal(await diagrams.findById(shared.ownersOwn.id), null);
  });
});
