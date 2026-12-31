import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { AdminDeleteUserUseCase } from "../../application/use-cases/admin/delete-user";
import { DeleteAccountUseCase } from "../../application/use-cases/auth/delete-account";
import { TransferDiagramOwnershipUseCase } from "../../application/use-cases/diagrams/transfer-ownership";
import { DeleteFolderUseCase } from "../../application/use-cases/folders/delete-folder";
import { MoveDiagramUseCase } from "../../application/use-cases/folders/move-diagram";
import { UpdateFolderUseCase } from "../../application/use-cases/folders/update-folder";
import {
  RemoveWorkspaceMemberUseCase,
  UpdateWorkspaceMemberRoleUseCase,
} from "../../application/use-cases/workspaces/manage-members";
import { DeleteWorkspaceUseCase } from "../../application/use-cases/workspaces/delete-workspace";
import { TransferWorkspaceOwnershipUseCase } from "../../application/use-cases/workspaces/transfer-ownership";
import { AcceptWorkspaceInviteUseCase } from "../../application/use-cases/workspaces/accept-workspace-invite";
import { CreateTemplateUseCase } from "../../application/use-cases/templates/create-template";
import { TransferTemplateOwnershipUseCase } from "../../application/use-cases/templates/transfer-ownership";
import { InMemorySiteSettingsRepository } from "../fakes/in-memory-site-settings-repository";
import { CreateDiagramUseCase } from "../../application/use-cases/diagrams/create-diagram";
import { CreateFolderUseCase } from "../../application/use-cases/folders/create-folder";
import { ConflictError, ExpiredError, ForbiddenError, NotFoundError } from "../../domain/errors";
import { PgTemplateRepository } from "../../infrastructure/persistence/pg-template-repository";
import { PgWorkspaceInvitationRepository } from "../../infrastructure/persistence/pg-workspace-invitation-repository";
import type { AccessRevoked } from "../../domain/ports/realtime-notifier";
import { pool, withTransaction } from "../../infrastructure/db";
import { PgDiagramRepository } from "../../infrastructure/persistence/pg-diagram-repository";
import { PgFolderRepository } from "../../infrastructure/persistence/pg-folder-repository";
import { PgSessionRepository } from "../../infrastructure/persistence/pg-session-repository";
import { PgShareRepository } from "../../infrastructure/persistence/pg-share-repository";
import { PgUserRepository } from "../../infrastructure/persistence/pg-user-repository";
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
const shares = new PgShareRepository();
const templates = new PgTemplateRepository();
const pgInvitations = new PgWorkspaceInvitationRepository();
const audit = new NoopAuditLogger();

async function ownerOf(table: "diagrams" | "folders", id: string) {
  const { rows } = await pool.query<{ owner_id: string }>(
    `SELECT owner_id FROM ${table} WHERE id = $1`,
    [id],
  );
  return rows[0]?.owner_id ?? null;
}

async function linkTo(diagramId: string, createdBy: string, role: "editor" | "viewer" = "editor") {
  return (await shares.create({ diagramId, createdBy, role, expiresAt: null })).token;
}

const templateBy = (creatorId: string, workspaceId: string | null) =>
  templates.create({
    ...{ creatorId, workspaceId, title: "T", description: "", category: "general" },
    ...{ elements: [], appState: {} },
  });

const creatorOf = async (id: string) => (await templates.findById(id))?.creatorId;

const invite = (
  workspaceId: string,
  invitedBy: string,
  email = `${crypto.randomUUID()}@test.local`,
) =>
  pgInvitations.create({
    workspaceId,
    email,
    role: "admin",
    token: crypto.randomUUID(),
    invitedBy,
    expiresAt: new Date(Date.now() + 86_400_000),
  });

const useInvitation = (id: string) =>
  pool.query("UPDATE workspace_invitations SET used_at = now() WHERE id = $1", [id]);

const linkRole = async (token: string) => (await shares.findByToken(token))?.role ?? null;

/** A workspace where a member has boards, folders and links, and another one of theirs elsewhere. */
async function team() {
  const [owner, member, mate] = [
    await createUser("Owner"),
    await createUser("Member"),
    await createUser("Mate"),
  ];
  const workspaceId = await createWorkspace(owner);
  const elsewhere = await createWorkspace(member);
  await addWorkspaceMember(workspaceId, member, "editor");
  await addWorkspaceMember(workspaceId, mate, "editor");
  const folder = await folders.create({ ownerId: member, workspaceId, name: "Theirs" });
  const theirs = await diagrams.create({
    ownerId: member,
    workspaceId,
    folderId: folder.id,
    title: "Theirs",
  });
  const trashed = await diagrams.create({ ownerId: member, workspaceId, title: "Trashed" });
  await diagrams.trash(trashed.id);
  const teams = await diagrams.create({ ownerId: owner, workspaceId, title: "Team's" });
  const mates = await diagrams.create({ ownerId: mate, workspaceId, title: "Mate's" });
  const apart = await diagrams.create({ ownerId: member, workspaceId: elsewhere, title: "Apart" });
  const links = {
    onTheirs: await linkTo(theirs.id, member),
    onTeams: await linkTo(teams.id, member),
    ofMate: await linkTo(theirs.id, mate),
    apart: await linkTo(apart.id, member),
  };
  return {
    ...{ owner, member, mate, workspaceId, elsewhere, folder },
    ...{ theirs, trashed, teams, mates, apart, links },
  };
}

const shareTokens = (events: AccessRevoked[], kind: AccessRevoked["kind"]) =>
  new Set(events.flatMap((e) => (e.kind === kind && "shareToken" in e ? [e.shareToken] : [])));

/** Holds a row, so what `run` starts gets stuck on it in a known order. */
async function whileLocked(table: string, id: string, run: () => Promise<void>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
    await run();
    await client.query("COMMIT");
  } finally {
    client.release();
  }
}

describe("a person who is no longer in a workspace", () => {
  for (const [how, actorOf] of [
    ["leave", (t: { owner: string; member: string }) => t.member],
    ["are removed", (t: { owner: string; member: string }) => t.owner],
  ] as const) {
    it(`gives their boards and folders to its owner, and loses their links, when they ${how}`, async () => {
      const t = await team();
      const notifier = new FakeRealtimeNotifier();

      await new RemoveWorkspaceMemberUseCase(workspaces, notifier).execute(
        t.workspaceId,
        actorOf(t),
        t.member,
      );

      assert.equal(await ownerOf("diagrams", t.theirs.id), t.owner);
      assert.equal(await ownerOf("diagrams", t.trashed.id), t.owner);
      assert.equal(await ownerOf("folders", t.folder.id), t.owner);
      assert.equal((await diagrams.findById(t.theirs.id))!.folderId, t.folder.id);
      assert.equal(await ownerOf("diagrams", t.mates.id), t.mate);
      assert.equal(await ownerOf("diagrams", t.apart.id), t.member);
      assert.equal(await diagrams.findAccessRole(t.theirs.id, t.member), null);

      assert.equal(await linkRole(t.links.onTheirs), null);
      assert.equal(await linkRole(t.links.onTeams), null);
      assert.equal(await linkRole(t.links.ofMate), "editor");
      assert.equal(await linkRole(t.links.apart), "editor");

      assert.deepEqual(notifier.accessesRevoked[0], { kind: "user-access", userId: t.member });
      assert.deepEqual(
        shareTokens(notifier.accessesRevoked, "share-link"),
        new Set([t.links.onTheirs, t.links.onTeams]),
      );
    });
  }

  it("leaves the templates that they made there to its owner, and no other", async () => {
    const t = await team();
    const theirs = await templateBy(t.member, t.workspaceId);
    const builtIn = await templateBy(t.member, t.workspaceId);
    await pool.query("UPDATE templates SET is_built_in = true WHERE id = $1", [builtIn.id]);
    const mates = await templateBy(t.mate, t.workspaceId);
    const kept = [
      builtIn,
      await templateBy(t.member, null),
      await templateBy(t.member, t.elsewhere),
    ];

    await new RemoveWorkspaceMemberUseCase(workspaces, new FakeRealtimeNotifier()).execute(
      t.workspaceId,
      t.member,
      t.member,
    );

    assert.equal(await creatorOf(theirs.id), t.owner);
    assert.equal(await creatorOf(mates.id), t.mate);
    for (const { id } of kept) assert.equal(await creatorOf(id), t.member);
  });

  it("cannot rename or delete the folders that they made there", async () => {
    const t = await team();
    await new RemoveWorkspaceMemberUseCase(workspaces, new FakeRealtimeNotifier()).execute(
      t.workspaceId,
      t.owner,
      t.member,
    );

    await assert.rejects(
      new UpdateFolderUseCase(folders, workspaces).execute(t.folder.id, t.member, { name: "Gone" }),
      ForbiddenError,
    );
    await assert.rejects(
      new DeleteFolderUseCase(folders, workspaces).execute(t.folder.id, t.member),
      ForbiddenError,
    );
    assert.equal((await folders.findById(t.folder.id))!.name, "Theirs");
  });

  it("changes nothing for somebody who was not a member", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    await addDiagramMember(t.teams.id, guest, "editor");
    const token = await linkTo(t.teams.id, guest);

    assert.deepEqual(await workspaces.removeMember(t.workspaceId, t.owner, guest), []);

    assert.equal(await linkRole(token), "editor");
  });
});

describe("a member who becomes a viewer", () => {
  it("keeps their links in the workspace, but only to read", async () => {
    const t = await team();
    const readOnly = await linkTo(t.teams.id, t.member, "viewer");
    const notifier = new FakeRealtimeNotifier();

    await new UpdateWorkspaceMemberRoleUseCase(workspaces, notifier).execute(
      t.workspaceId,
      t.owner,
      t.member,
      "viewer",
    );

    assert.equal(await linkRole(t.links.onTheirs), "viewer");
    assert.equal(await linkRole(t.links.onTeams), "viewer");
    assert.equal(await linkRole(readOnly), "viewer");
    assert.equal(await linkRole(t.links.ofMate), "editor");
    assert.equal(await linkRole(t.links.apart), "editor");
    assert.equal(await ownerOf("diagrams", t.theirs.id), t.member);
    assert.deepEqual(notifier.accessesRevoked[0], { kind: "user-access", userId: t.member });
    assert.deepEqual(
      shareTokens(notifier.accessesRevoked, "share-link-role"),
      new Set([t.links.onTheirs, t.links.onTeams]),
    );
  });

  it("keeps their editor links when the new role can edit", async () => {
    const t = await team();

    assert.deepEqual(
      await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "admin"),
      [],
    );

    assert.equal(await linkRole(t.links.onTeams), "editor");
  });
});

describe("a deleted account", () => {
  const deletions: [string, (id: string, notifier: FakeRealtimeNotifier) => Promise<void>][] = [
    [
      "by the person",
      (id, notifier) =>
        new DeleteAccountUseCase(
          users,
          new FakeHasher(),
          audit,
          workspaces,
          notifier,
          () => {},
        ).execute(id, null),
    ],
    [
      "by an admin",
      async (id, notifier) => {
        const admin = await createUser("Admin");
        await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin]);
        await new AdminDeleteUserUseCase(users, new PgSessionRepository(), audit, notifier).execute(
          id,
          admin,
        );
      },
    ],
  ];

  for (const [how, remove] of deletions) {
    it(`closes its boards and the guests of its links when deleted ${how}`, async () => {
      const t = await team();
      const notifier = new FakeRealtimeNotifier();

      await remove(t.member, notifier);

      const events = notifier.accessesRevoked;
      assert.deepEqual(events[0], { kind: "user-sessions", userId: t.member });
      assert.deepEqual(
        new Set(events.flatMap((e) => (e.kind === "diagram" ? [e.diagramId] : []))),
        new Set([t.theirs.id, t.apart.id]),
      );
      assert.deepEqual(shareTokens(events, "share-link"), new Set([t.links.onTeams]));
      assert.equal(await users.findById(t.member), null);
      assert.equal(await linkRole(t.links.onTeams), null);
      assert.ok(await diagrams.findById(t.teams.id));
    });
  }
});

describe("two changes at the same time", () => {
  it("a removal and the deletion of the workspace owner both finish", async () => {
    const t = await team();
    let both!: Promise<unknown>;

    // The folder is the first thing that changes hands, so nothing has reached the owner yet.
    await whileLocked("folders", t.folder.id, async () => {
      const removal = workspaces.removeMember(t.workspaceId, t.owner, t.member);
      await waitForLockWaiter();
      both = Promise.all([removal, users.delete(t.owner, { moveContent: true })]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal(await users.findById(t.owner), null);
    assert.equal(await workspaces.findById(t.workspaceId), null);
    assert.equal(await diagrams.findAccessRole(t.mates.id, t.mate), "owner");
  });

  it("a removal is refused when the workspace changes hands meanwhile", async () => {
    const t = await team();
    let removal!: Promise<unknown>;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE workspaces SET owner_id = $1 WHERE id = $2", [
        t.member,
        t.workspaceId,
      ]);
      removal = assert.rejects(
        workspaces.removeMember(t.workspaceId, t.owner, t.member),
        ConflictError,
      );
      await waitForLockWaiter();
      await client.query("COMMIT");
    } finally {
      client.release();
    }
    await removal;

    assert.equal(await workspaces.findMemberRole(t.workspaceId, t.member), "editor");
    assert.equal(await linkRole(t.links.onTeams), "editor");
  });

  it("a board is not transferred while its workspace is deleted", async () => {
    const t = await team();
    const notifier = new FakeRealtimeNotifier();
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.theirs.id, async () => {
      const deletion = workspaces.delete(t.workspaceId, t.owner, { moveContent: true });
      await waitForLockWaiter();
      const transfer = new TransferDiagramOwnershipUseCase(
        diagrams,
        workspaces,
        users,
        audit,
        notifier,
      ).execute([t.theirs.id], t.member, t.mate);
      both = Promise.all([deletion, assert.rejects(transfer, ConflictError)]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal(await ownerOf("diagrams", t.theirs.id), t.member);
    assert.equal(await diagrams.findAccessRole(t.theirs.id, t.mate), null);
    assert.deepEqual(notifier.accessesRevoked, []);
  });

  it("a board does not go with a person who is being removed", async () => {
    const t = await team();
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.theirs.id, async () => {
      const removal = workspaces.removeMember(t.workspaceId, t.owner, t.member);
      await waitForLockWaiter();
      const move = new MoveDiagramUseCase(
        diagrams,
        folders,
        workspaces,
        new FakeRealtimeNotifier(),
      ).execute(t.theirs.id, t.member, null, t.elsewhere);
      both = Promise.all([removal, assert.rejects(move, ConflictError)]);
      await waitForLockWaiter(2);
    });
    await both;

    const board = (await diagrams.findById(t.theirs.id))!;
    assert.deepEqual([board.ownerId, board.workspaceId], [t.owner, t.workspaceId]);
  });

  it("a template is not given to a person who is being removed", async () => {
    const t = await team();
    const template = await templateBy(t.owner, t.workspaceId);
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.mates.id, async () => {
      const removal = new RemoveWorkspaceMemberUseCase(
        workspaces,
        new FakeRealtimeNotifier(),
      ).execute(t.workspaceId, t.owner, t.mate);
      await waitForLockWaiter();
      const transfer = new TransferTemplateOwnershipUseCase(templates, workspaces, audit).execute(
        [template.id],
        t.owner,
        t.mate,
      );
      both = Promise.all([removal, assert.rejects(transfer, ConflictError)]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal(await creatorOf(template.id), t.owner);
  });

  const byFormerAdmin: [string, (t: Awaited<ReturnType<typeof team>>) => Promise<void>][] = [
    [
      "a removal",
      (t) =>
        new RemoveWorkspaceMemberUseCase(workspaces, new FakeRealtimeNotifier()).execute(
          t.workspaceId,
          t.mate,
          t.member,
        ),
    ],
    [
      "a change of role",
      (t) =>
        new UpdateWorkspaceMemberRoleUseCase(workspaces, new FakeRealtimeNotifier()).execute(
          t.workspaceId,
          t.mate,
          t.member,
          "admin",
        ),
    ],
  ];
  for (const [what, act] of byFormerAdmin) {
    it(`${what} is refused when who asks stops being an admin meanwhile`, async () => {
      const t = await team();
      await addWorkspaceMember(t.workspaceId, t.mate, "admin");
      let both!: Promise<unknown>;

      await whileLocked("share_links", t.links.ofMate, async () => {
        const demotion = new UpdateWorkspaceMemberRoleUseCase(
          workspaces,
          new FakeRealtimeNotifier(),
        ).execute(t.workspaceId, t.owner, t.mate, "viewer");
        await waitForLockWaiter();
        both = Promise.all([demotion, assert.rejects(act(t), ForbiddenError)]);
        await waitForLockWaiter(2);
      });
      await both;

      assert.equal(await workspaces.findMemberRole(t.workspaceId, t.member), "editor");
      assert.equal(await ownerOf("diagrams", t.theirs.id), t.member);
    });
  }

  it("a workspace is not deleted by who is giving it away", async () => {
    const t = await team();
    await addWorkspaceMember(t.workspaceId, t.mate, "admin");
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.teams.id, async () => {
      const transfer = new TransferWorkspaceOwnershipUseCase(workspaces, audit).execute(
        t.workspaceId,
        t.owner,
        t.mate,
        true,
      );
      await waitForLockWaiter();
      const deletion = new DeleteWorkspaceUseCase(workspaces, new FakeRealtimeNotifier()).execute(
        t.workspaceId,
        t.owner,
      );
      both = Promise.all([transfer, assert.rejects(deletion, ConflictError)]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal((await workspaces.findById(t.workspaceId))?.ownerId, t.mate);
    assert.equal((await diagrams.findById(t.teams.id))?.workspaceId, t.workspaceId);
  });

  it("two accounts with boards in the workspace of each other are both deleted", async () => {
    const t = await team();
    await addWorkspaceMember(t.elsewhere, t.owner, "editor");
    await diagrams.create({ ownerId: t.owner, workspaceId: t.elsewhere, title: "Owner's" });
    let both!: Promise<unknown>;

    await whileLocked("workspaces", t.workspaceId, async () => {
      const first = users.delete(t.owner, { moveContent: true });
      await waitForLockWaiter();
      both = Promise.all([first, users.delete(t.member, { moveContent: true })]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal(await countRows("users"), 1);
    assert.equal(await countRows("diagrams", "owner_id <> $1", [t.mate]), 0);
  });

  it("a workspace and the account of somebody with folders in it are both deleted", async () => {
    const t = await team();
    await workspaces.createPersonal(t.member);
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.theirs.id, async () => {
      const account = users.delete(t.member, { moveContent: true });
      await waitForLockWaiter();
      const deletion = new DeleteWorkspaceUseCase(workspaces, new FakeRealtimeNotifier()).execute(
        t.workspaceId,
        t.owner,
      );
      both = Promise.all([account, deletion]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal(await users.findById(t.member), null);
    assert.equal(await workspaces.findById(t.workspaceId), null);
  });
});

describe("the pending invitations that a person holds", () => {
  const accept = (token: string, userId: string) =>
    new AcceptWorkspaceInviteUseCase(
      workspaces,
      pgInvitations,
      new InMemorySiteSettingsRepository(),
    ).execute(token, userId);

  it("end when they accept another one of the same workspace", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    const accepted = await invite(t.workspaceId, t.owner, "guest@test.local");
    const other = await invite(t.workspaceId, t.owner, "Guest@Test.local");
    const kept = [
      await invite(t.workspaceId, t.owner),
      await invite(t.elsewhere, t.member, "guest@test.local"),
    ];

    await accept(accepted.token, guest);

    assert.ok((await pgInvitations.findByToken(accepted.token))?.usedAt);
    assert.equal(await pgInvitations.findByToken(other.token), null);
    for (const { token } of kept) assert.ok(await pgInvitations.findByToken(token));
  });

  it("work once when two are accepted at the same time", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    const both = [
      await invite(t.workspaceId, t.owner, "guest@test.local"),
      await invite(t.workspaceId, t.owner, "guest@test.local"),
    ];

    const results = await Promise.allSettled(both.map(({ token }) => accept(token, guest)));

    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(await countRows("workspace_invitations"), 1);
  });

  it("stay usable when the person cannot be added", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    const [first, second] = [
      await invite(t.workspaceId, t.owner, "guest@test.local"),
      await invite(t.workspaceId, t.owner, "guest@test.local"),
    ];

    await assert.rejects(accept(first.token, crypto.randomUUID()), /foreign key/);

    assert.equal((await pgInvitations.findByToken(first.token))?.usedAt, null);
    assert.ok(await pgInvitations.findByToken(second.token));
    assert.equal((await accept(first.token, guest)).role, "admin");
    assert.equal(await workspaces.findMemberRole(t.workspaceId, guest), "admin");
  });

  it("cannot be used when they expire while they wait", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    const { id, token } = await invite(t.workspaceId, t.owner);
    let result!: Promise<unknown>;

    await whileLocked("workspaces", t.workspaceId, async () => {
      await pool.query(
        "UPDATE workspace_invitations SET expires_at = now() + interval '1 second' WHERE id = $1",
        [id],
      );
      result = assert.rejects(accept(token, guest), ExpiredError);
      await waitForLockWaiter();
      await sleep(1_100);
    });
    await result;

    assert.equal(await workspaces.findMemberRole(t.workspaceId, guest), null);
  });

  it("do not bring back a person who is removed while they accept one", async () => {
    const t = await team();
    const held = await invite(t.workspaceId, t.owner, (await users.findById(t.member))!.email);
    const removal = new RemoveWorkspaceMemberUseCase(workspaces, new FakeRealtimeNotifier());
    const client = await pool.connect();
    try {
      // Stops the acceptance at its last step, so the removal arrives in the middle of it.
      await client.query("SELECT pg_advisory_lock(1)");
      await client.query(`
        CREATE FUNCTION pause() RETURNS trigger LANGUAGE plpgsql AS
          $$ BEGIN PERFORM pg_advisory_xact_lock(1); RETURN NEW; END $$;
        CREATE TRIGGER pause BEFORE INSERT ON workspace_members
          FOR EACH ROW EXECUTE FUNCTION pause();`);
      const accepted = accept(held.token, t.member);
      await waitForLockWaiter();
      const removed = removal.execute(t.workspaceId, t.owner, t.member);
      await Promise.race([removed, waitForLockWaiter(2)]);
      await client.query("SELECT pg_advisory_unlock(1)");
      await Promise.all([accepted, removed]);
    } finally {
      await client.query("SELECT pg_advisory_unlock_all()");
      await client.query("DROP FUNCTION IF EXISTS pause() CASCADE");
      client.release();
    }

    assert.equal(await workspaces.findMemberRole(t.workspaceId, t.member), null);
    assert.equal(await ownerOf("diagrams", t.theirs.id), t.owner);
  });

  const update = new UpdateWorkspaceMemberRoleUseCase(workspaces, new FakeRealtimeNotifier());
  const remove = new RemoveWorkspaceMemberUseCase(workspaces, new FakeRealtimeNotifier());
  type Team = Awaited<ReturnType<typeof team>>;
  const changes: [string, boolean, (t: Team) => Promise<void>][] = [
    ["end when they leave", false, (t) => remove.execute(t.workspaceId, t.member, t.member)],
    ["end when they are removed", false, (t) => remove.execute(t.workspaceId, t.owner, t.member)],
    [
      "end when they become a viewer",
      false,
      (t) => update.execute(t.workspaceId, t.owner, t.member, "viewer"),
    ],
    [
      "stay when their role is raised",
      true,
      (t) => update.execute(t.workspaceId, t.owner, t.member, "admin"),
    ],
  ];
  for (const [what, stays, change] of changes) {
    it(what, async () => {
      const t = await team();
      const { email } = (await users.findById(t.member))!;
      const held = await invite(t.workspaceId, t.owner, email.toUpperCase());
      const kept = [
        await invite(t.workspaceId, t.owner),
        await invite(t.elsewhere, t.member, email),
      ];

      await change(t);

      assert.equal((await pgInvitations.findByToken(held.token)) !== null, stays);
      for (const { token } of kept) assert.ok(await pgInvitations.findByToken(token));
    });
  }
});

describe("the owner of a workspace", () => {
  it("is not demoted or removed, however their id is written", async () => {
    const t = await team();
    const link = await linkTo(t.teams.id, t.owner);

    for (const id of [t.owner, t.owner.toUpperCase()]) {
      await assert.rejects(
        workspaces.updateMemberRole(t.workspaceId, t.owner, id, "viewer"),
        ForbiddenError,
      );
      await assert.rejects(workspaces.removeMember(t.workspaceId, t.owner, id), ForbiddenError);
    }

    assert.equal(await workspaces.findMemberRole(t.workspaceId, t.owner), "admin");
    assert.equal(await linkRole(link), "editor");
  });
});

describe("the links that others made on a board that moves", () => {
  /** The member loses the board, the mate can still read it, and its owner keeps it. */
  async function boardWithLinks() {
    const t = await team();
    const target = await createWorkspace(t.owner);
    await addWorkspaceMember(target, t.mate, "viewer");
    const ofMate = await linkTo(t.teams.id, t.mate);
    const ofOwner = await linkTo(t.teams.id, t.owner);
    return { ...t, target, ofMate, ofOwner };
  }

  it("end, or become read-only, like the access of who made them", async () => {
    const t = await boardWithLinks();
    const notifier = new FakeRealtimeNotifier();

    await new MoveDiagramUseCase(diagrams, folders, workspaces, notifier).execute(
      t.teams.id,
      t.owner,
      null,
      t.target,
    );

    assert.equal(await linkRole(t.links.onTeams), null);
    assert.equal(await linkRole(t.ofMate), "viewer");
    assert.equal(await linkRole(t.ofOwner), "editor");
    assert.equal(await linkRole(t.links.onTheirs), "editor");
    assert.deepEqual(
      shareTokens(notifier.accessesRevoked, "share-link"),
      new Set([t.links.onTeams]),
    );
    assert.deepEqual(shareTokens(notifier.accessesRevoked, "share-link-role"), new Set([t.ofMate]));
  });

  it("become read-only for a former owner who can only read the board now", async () => {
    const t = await team();
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "viewer");
    const link = await linkTo(t.theirs.id, t.member);
    const notifier = new FakeRealtimeNotifier();

    await new TransferDiagramOwnershipUseCase(diagrams, workspaces, users, audit, notifier).execute(
      [t.theirs.id],
      t.member,
      t.mate,
    );

    assert.equal(await linkRole(link), "viewer");
    assert.equal(await linkRole(t.links.ofMate), "editor");
    assert.deepEqual(shareTokens(notifier.accessesRevoked, "share-link-role"), new Set([link]));
  });

  it("end when the workspace is deleted", async () => {
    const t = await team();
    const notifier = new FakeRealtimeNotifier();

    await new DeleteWorkspaceUseCase(workspaces, notifier).execute(t.workspaceId, t.owner);

    assert.equal(await linkRole(t.links.onTeams), null);
    assert.equal(await linkRole(t.links.ofMate), null);
    assert.equal(await linkRole(t.links.onTheirs), "editor");
    assert.deepEqual(
      shareTokens(notifier.accessesRevoked, "share-link"),
      new Set([t.links.onTeams, t.links.ofMate]),
    );
  });

  it("end when the owner of the workspace is deleted", async () => {
    const t = await team();

    const { links } = await users.delete(t.owner, { moveContent: true });

    assert.deepEqual(links, { ended: [t.links.ofMate], readOnly: [] });
    assert.equal(await linkRole(t.links.ofMate), null);
    assert.equal(await linkRole(t.links.onTheirs), "editor");
  });
});

describe("what is created while its author loses the access", () => {
  /** The change stops at the link, its last step, and `create` starts then. */
  async function during(
    t: Awaited<ReturnType<typeof team>>,
    change: () => Promise<unknown>,
    create: () => Promise<unknown>,
  ) {
    let both!: Promise<[unknown, unknown]>;
    await whileLocked("share_links", t.links.onTeams, async () => {
      const first = change();
      await waitForLockWaiter();
      both = Promise.all([
        first,
        create().then(
          () => null,
          (error: unknown) => error,
        ),
      ]);
      await waitForLockWaiter(2);
    });
    return (await both)[1];
  }
  const removal = (t: Awaited<ReturnType<typeof team>>) => () =>
    workspaces.removeMember(t.workspaceId, t.owner, t.member);

  it("no link outlives a removal", async () => {
    const t = await team();

    const error = await during(t, removal(t), () => linkTo(t.teams.id, t.member));

    assert.ok(error instanceof NotFoundError, String(error));
    assert.equal(await countRows("share_links", "diagram_id = $1", [t.teams.id]), 0);
  });

  it("no link gives more than its author has after a demotion", async () => {
    const t = await team();

    const error = await during(
      t,
      () => workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "viewer"),
      () => linkTo(t.teams.id, t.member),
    );

    assert.ok(error instanceof ForbiddenError, String(error));
    assert.equal(
      await countRows("share_links", "diagram_id = $1 AND role = 'editor'", [t.teams.id]),
      0,
    );
  });

  it("no link outlives a move of its board", async () => {
    const t = await team();
    const target = await createWorkspace(t.owner);

    const error = await during(
      t,
      () => diagrams.moveToWorkspace(t.teams.id, t.owner, target),
      () => linkTo(t.teams.id, t.mate),
    );

    assert.ok(error instanceof ConflictError, String(error));
    assert.equal(await countRows("share_links", "diagram_id = $1", [t.teams.id]), 0);
  });

  it("no board stays with a person who was removed", async () => {
    const t = await team();
    const create = new CreateDiagramUseCase(diagrams, workspaces, folders);

    const error = await during(t, removal(t), () =>
      create.execute({ ownerId: t.member, workspaceId: t.workspaceId, title: "Late" }),
    );

    assert.ok(error instanceof ForbiddenError, String(error));
    assert.equal(await countRows("diagrams", "title = 'Late'"), 0);
  });

  it("no folder stays with a person who was removed", async () => {
    const t = await team();

    const error = await during(t, removal(t), () =>
      new CreateFolderUseCase(folders, workspaces).execute(t.member, "Late", t.workspaceId),
    );

    assert.ok(error instanceof ForbiddenError, String(error));
    assert.equal(await countRows("folders", "name = 'Late'"), 0);
  });

  it("no template stays with a person who was removed", async () => {
    const t = await team();

    const error = await during(t, removal(t), () =>
      new CreateTemplateUseCase(templates, workspaces).execute({
        ...{ creatorId: t.member, workspaceId: t.workspaceId, title: "Late" },
        ...{ elements: [], appState: {} },
      }),
    );

    assert.ok(error instanceof ForbiddenError, String(error));
    assert.equal(await countRows("templates"), 0);
  });

  it("no invitation outlives the removal of the admin who made it", async () => {
    const t = await team();
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "admin");

    const error = await during(t, removal(t), () => invite(t.workspaceId, t.member));

    assert.ok(error instanceof ForbiddenError, String(error));
    assert.equal(await countRows("workspace_invitations"), 0);
  });
});

describe("the pending invitations of an admin", () => {
  async function invitations() {
    const t = await team();
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "admin");
    await addWorkspaceMember(t.elsewhere, t.mate, "viewer");
    const pending = await invite(t.workspaceId, t.member);
    const used = await invite(t.workspaceId, t.member);
    await useInvitation(used.id);
    const ofOwner = await invite(t.workspaceId, t.owner);
    const apart = await invite(t.elsewhere, t.member);
    return { ...t, pending, kept: [used, ofOwner, apart] };
  }

  const endings: [string, (t: Awaited<ReturnType<typeof team>>) => Promise<unknown>][] = [
    ["are removed", (t) => workspaces.removeMember(t.workspaceId, t.owner, t.member)],
    [
      "become an editor",
      (t) => workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "editor"),
    ],
    [
      "become a viewer",
      (t) => workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "viewer"),
    ],
  ];
  for (const [how, end] of endings) {
    it(`end when they ${how}, and no other does`, async () => {
      const t = await invitations();

      await end(t);

      assert.equal(await pgInvitations.findByToken(t.pending.token), null);
      for (const { token } of t.kept) assert.ok(await pgInvitations.findByToken(token));
    });
  }

  it("stay when they are still an admin", async () => {
    const t = await invitations();

    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "admin");

    assert.ok(await pgInvitations.findByToken(t.pending.token));
  });
});

describe("a workspace that is transferred", () => {
  const transfer = (t: { workspaceId: string; owner: string; mate: string }) =>
    new TransferWorkspaceOwnershipUseCase(workspaces, audit).execute(
      t.workspaceId,
      t.owner,
      t.mate,
      true,
    );
  async function withHeir() {
    const t = await team();
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.mate, "admin");
    const template = await templates.create({
      creatorId: t.owner,
      workspaceId: t.workspaceId,
      title: "T",
      description: "",
      category: "general",
      elements: [],
      appState: {},
    });
    const trashed = await diagrams.create({
      ownerId: t.owner,
      workspaceId: t.workspaceId,
      title: "Trashed",
    });
    await diagrams.trash(trashed.id);
    return { ...t, template, ownersTrashed: trashed };
  }

  it("goes with the diagrams and templates of its former owner, also those in the trash", async () => {
    const t = await withHeir();

    assert.deepEqual(await transfer(t), { diagramCount: 2, templateCount: 1 });

    assert.equal((await workspaces.findById(t.workspaceId))!.ownerId, t.mate);
    assert.equal(await workspaces.findMemberRole(t.workspaceId, t.owner), "admin");
    assert.equal(await ownerOf("diagrams", t.teams.id), t.mate);
    assert.equal(await ownerOf("diagrams", t.ownersTrashed.id), t.mate);
    assert.equal(await ownerOf("diagrams", t.theirs.id), t.member);
    assert.equal((await templates.findById(t.template.id))!.creatorId, t.mate);
  });

  it("goes with what is still there when a board leaves it meanwhile", async () => {
    const t = await withHeir();
    const own = await createWorkspace(t.owner);
    let result!: Promise<unknown>;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE diagrams SET workspace_id = $1 WHERE id = $2", [own, t.teams.id]);
      result = transfer(t);
      await waitForLockWaiter();
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    assert.deepEqual(await result, { diagramCount: 1, templateCount: 1 });
    assert.equal(await ownerOf("diagrams", t.teams.id), t.owner);
    assert.equal((await workspaces.findById(t.workspaceId))!.ownerId, t.mate);
  });

  it("stays when the new owner is removed meanwhile", async () => {
    const t = await withHeir();
    let both!: Promise<unknown>;

    await whileLocked("diagrams", t.mates.id, async () => {
      const removal = workspaces.removeMember(t.workspaceId, t.owner, t.mate);
      await waitForLockWaiter();
      both = Promise.all([removal, assert.rejects(transfer(t), ConflictError)]);
      await waitForLockWaiter(2);
    });
    await both;

    assert.equal((await workspaces.findById(t.workspaceId))!.ownerId, t.owner);
    assert.equal(await ownerOf("diagrams", t.teams.id), t.owner);
    assert.equal(await workspaces.findMemberRole(t.workspaceId, t.mate), null);
  });
});

describe("the migration for people who left before", () => {
  const file = "../../migrations/1798675200000_former-members.sql";
  const sql = readFileSync(path.resolve(__dirname, file), "utf8");
  const migrate = () => withTransaction((client) => client.query(sql));
  /** As a departure was before: only the membership went. */
  const leaveAsBefore = (workspaceId: string, userId: string) =>
    pool.query("DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2", [
      workspaceId,
      userId,
    ]);

  it("gives what they left to the workspace owner and ends their links", async () => {
    const t = await team();
    await leaveAsBefore(t.workspaceId, t.member);

    await migrate();
    await migrate();

    assert.equal(await ownerOf("diagrams", t.theirs.id), t.owner);
    assert.equal(await ownerOf("diagrams", t.trashed.id), t.owner);
    assert.equal(await ownerOf("folders", t.folder.id), t.owner);
    assert.deepEqual(
      (await diagrams.findById(t.theirs.id))!.updatedAt,
      (await diagrams.findById(t.theirs.id))!.createdAt,
    );
    assert.equal(await linkRole(t.links.onTheirs), null);
    assert.equal(await linkRole(t.links.onTeams), null);
    assert.equal(await linkRole(t.links.ofMate), "editor");
    assert.equal(await ownerOf("diagrams", t.apart.id), t.member);
    assert.equal(await linkRole(t.links.apart), "editor");
  });

  it("makes read-only the editor links of viewers, except on boards that they can edit", async () => {
    const t = await team();
    const shared = await linkTo(t.mates.id, t.member);
    await addDiagramMember(t.mates.id, t.member, "editor");
    await pool.query("UPDATE workspace_members SET role = 'viewer' WHERE user_id = $1", [t.member]);

    await migrate();

    assert.equal(await linkRole(t.links.onTeams), "viewer");
    assert.equal(await linkRole(t.links.onTheirs), "editor");
    assert.equal(await linkRole(shared), "editor");
    assert.equal(await linkRole(t.links.ofMate), "editor");
    assert.equal(await ownerOf("diagrams", t.theirs.id), t.member);
  });

  it("leaves alone a personal workspace and a person with a share of their own", async () => {
    const t = await team();
    const guest = await createUser("Guest");
    await addDiagramMember(t.teams.id, guest, "editor");
    const ofGuest = await linkTo(t.teams.id, guest);
    const personal = await workspaces.create({ name: "P", ownerId: t.owner, isPersonal: true });
    await pool.query("UPDATE diagrams SET workspace_id = $1 WHERE id = $2", [
      personal.id,
      t.mates.id,
    ]);

    await migrate();

    assert.equal(await linkRole(ofGuest), "editor");
    assert.equal(await ownerOf("diagrams", t.mates.id), t.mate);
  });

  it("ends the links on a board that moved away from who made them", async () => {
    const t = await team();
    const ofOwner = await linkTo(t.teams.id, t.owner);
    const personal = await workspaces.create({ name: "P", ownerId: t.owner, isPersonal: true });
    await pool.query("UPDATE diagrams SET workspace_id = $1 WHERE id = $2", [
      personal.id,
      t.teams.id,
    ]);

    await migrate();

    assert.equal(await linkRole(t.links.onTeams), null);
    assert.equal(await linkRole(ofOwner), "editor");
  });

  it("gives the templates that they left to the workspace owner", async () => {
    const t = await team();
    const left = await templateBy(t.member, t.workspaceId);
    const builtIn = await templateBy(t.member, t.workspaceId);
    await pool.query("UPDATE templates SET is_built_in = true WHERE id = $1", [builtIn.id]);
    const kept = [
      builtIn,
      await templateBy(t.member, null),
      await templateBy(t.member, t.elsewhere),
    ];
    const mates = await templateBy(t.mate, t.workspaceId);
    await leaveAsBefore(t.workspaceId, t.member);

    await migrate();

    assert.equal(await creatorOf(left.id), t.owner);
    assert.equal(await creatorOf(mates.id), t.mate);
    for (const { id } of kept) assert.equal(await creatorOf(id), t.member);
  });

  it("ends the pending invitations of who accepted another one after them", async () => {
    const t = await team();
    const held = await invite(t.workspaceId, t.owner, "Guest@test.local");
    const used = await invite(t.workspaceId, t.owner, "guest@test.local");
    await useInvitation(used.id);
    const kept = [
      used,
      await invite(t.workspaceId, t.owner, "guest@test.local"),
      await invite(t.workspaceId, t.owner),
      await invite(t.elsewhere, t.member, "guest@test.local"),
    ];

    await migrate();

    assert.equal(await pgInvitations.findByToken(held.token), null);
    for (const { token } of kept) assert.ok(await pgInvitations.findByToken(token));
  });

  it("ends the pending invitations of who is not an admin any more", async () => {
    const t = await team();
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.member, "admin");
    await workspaces.updateMemberRole(t.workspaceId, t.owner, t.mate, "admin");
    const [left, demoted, used, ofOwner] = [
      await invite(t.workspaceId, t.member),
      await invite(t.workspaceId, t.mate),
      await invite(t.workspaceId, t.member),
      await invite(t.workspaceId, t.owner),
    ];
    await useInvitation(used.id);
    await leaveAsBefore(t.workspaceId, t.member);
    await pool.query("UPDATE workspace_members SET role = 'editor' WHERE user_id = $1", [t.mate]);

    await migrate();

    assert.equal(await pgInvitations.findByToken(left.token), null);
    assert.equal(await pgInvitations.findByToken(demoted.token), null);
    assert.ok(await pgInvitations.findByToken(used.token));
    assert.ok(await pgInvitations.findByToken(ofOwner.token));
  });
});
