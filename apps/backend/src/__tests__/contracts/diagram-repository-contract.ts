import assert from "node:assert/strict";
import crypto from "node:crypto";
import type { DiagramRepository } from "../../domain/ports/diagram-repository";
import type { Diagram } from "../../domain/entities/diagram";
import type { WorkspaceRole } from "../../domain/entities/workspace";
import { ConflictError } from "../../domain/errors";

export type DiagramRepositoryFixture = {
  repo: DiagramRepository;
  createUser(): Promise<string>;
  createWorkspace(ownerId: string): Promise<string>;
  createFolder(ownerId: string, workspaceId: string): Promise<string>;
  addWorkspaceMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  addDiagramMember(diagramId: string, userId: string, role: "editor" | "viewer"): Promise<void>;
  addTag(diagramId: string, ownerId: string, name: string): Promise<void>;
};

export type ContractCase = { name: string; run: (f: DiagramRepositoryFixture) => Promise<void> };

function titles(diagrams: Diagram[]): string[] {
  return diagrams.map((d) => d.title).sort((a, b) => a.localeCompare(b));
}

/**
 * A user who reaches diagrams through every path: ownership, a diagram membership,
 * a workspace membership, and both memberships at once.
 */
async function seedVisibility(f: DiagramRepositoryFixture) {
  const user = await f.createUser();
  const other = await f.createUser();
  const workspaceId = await f.createWorkspace(other);
  await f.addWorkspaceMember(workspaceId, user, "viewer");

  await f.repo.create({ title: "Mine roadmap", ownerId: user });
  const shared = await f.repo.create({ title: "Shared ROADMAP", ownerId: other });
  await f.addDiagramMember(shared.id, user, "viewer");
  await f.repo.create({ title: "Team roadmap", ownerId: other, workspaceId });
  const both = await f.repo.create({ title: "Both", ownerId: other, workspaceId });
  await f.addDiagramMember(both.id, user, "editor");
  await f.repo.create({ title: "Private roadmap", ownerId: other });

  return { user, other, workspaceId };
}

/** The same cases run against InMemoryDiagramRepository (npm test) and PgDiagramRepository (test:pg). */
export const diagramRepositoryContract: ContractCase[] = [
  {
    name: "trash: a diagram in it does not exist for anybody, and comes back whole",
    run: async (f) => {
      const { user, other, workspaceId } = await seedVisibility(f);
      const all = await f.repo.findByUser(user);
      const { elements } = (await f.repo.update(all[0].id, { elements: [{ id: "a" }] }))!;

      for (const { id } of all) await f.repo.trash(id);

      for (const { id } of all) {
        assert.equal(await f.repo.findById(id), null);
        assert.equal(await f.repo.findAccessRole(id, user), null);
        assert.equal(await f.repo.findAccessRole(id, other), null);
      }
      assert.equal(await f.repo.update(all[0].id, { title: "x" }), null);
      assert.equal(await f.repo.update(all[0].id, { elements: [] }), null);
      assert.deepEqual(await f.repo.findByUser(user), []);
      assert.deepEqual(await f.repo.findByUser(user, null), []);
      assert.deepEqual(await f.repo.findByUser(user, undefined, workspaceId), []);
      assert.deepEqual(await f.repo.search(user, "roadmap"), []);

      for (const { id } of all) await f.repo.restore(id);
      assert.deepEqual(titles(await f.repo.findByUser(user)), titles(all));
      assert.deepEqual((await f.repo.findById(all[0].id))!.elements, elements);
    },
  },
  {
    name: "deleteTrashed: deletes from the trash, and never what was restored",
    run: async (f) => {
      const { id } = await f.repo.create({ title: "D", ownerId: await f.createUser() });
      await f.repo.trash(id);
      await f.repo.restore(id);

      assert.equal(await f.repo.deleteTrashed(id), false);
      assert.ok(await f.repo.findById(id));

      await f.repo.trash(id);
      assert.equal(await f.repo.deleteTrashed(id), true);
      assert.equal(await f.repo.findTrashed(id), null);
    },
  },
  {
    name: "listTrashed: only for the owner and the admins of the workspace",
    run: async (f) => {
      const [owner, admin, editor] = [
        await f.createUser(),
        await f.createUser(),
        await f.createUser(),
      ];
      const workspaceId = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceId, admin, "admin");
      await f.addWorkspaceMember(workspaceId, editor, "editor");
      const { id } = await f.repo.create({ title: "Team", ownerId: owner, workspaceId });
      const own = await f.repo.create({ title: "Own", ownerId: owner });
      assert.equal(await f.repo.findTrashed(id), null);

      await f.repo.trash(id);
      await f.repo.trash(own.id);

      assert.deepEqual(titles(await f.repo.listTrashed(owner)), ["Own", "Team"]);
      assert.deepEqual(titles(await f.repo.listTrashed(admin)), ["Team"]);
      assert.deepEqual(await f.repo.listTrashed(editor), []);
      assert.ok((await f.repo.findTrashed(id))!.deletedAt instanceof Date);
    },
  },
  {
    name: "deleteTrashedBefore: only what was deleted before, and never what is not in the trash",
    run: async (f) => {
      const ownerId = await f.createUser();
      const kept = await f.repo.create({ title: "Kept", ownerId });
      const { id } = await f.repo.create({ title: "Old", ownerId });
      await f.repo.trash(id);
      const hour = 3_600_000;

      await f.repo.deleteTrashedBefore(new Date(Date.now() - hour));
      assert.ok(await f.repo.findTrashed(id));
      assert.ok((await f.repo.deleteTrashedBefore(new Date(Date.now() + hour))) >= 1);
      assert.equal(await f.repo.findTrashed(id), null);
      assert.ok(await f.repo.findById(kept.id));
    },
  },
  {
    name: "replaceThumbnail: leaves a thumbnail that somebody else saved first",
    run: async (f) => {
      const { id } = await f.repo.create({ title: "D", ownerId: await f.createUser() });
      const thumbnail = async () => (await f.repo.findById(id))!.thumbnail;

      await f.repo.replaceThumbnail(id, null, "first");
      assert.equal(await thumbnail(), "first");
      await f.repo.replaceThumbnail(id, null, "late");
      assert.equal(await thumbnail(), "first");
      await f.repo.replaceThumbnail(id, "first", null);
      assert.equal(await thumbnail(), null);
    },
  },
  {
    name: "create: keeps an appState that comes without elements",
    run: async (f) => {
      const appState = { viewBackgroundColor: "#000000" };
      const created = await f.repo.create({
        title: "D",
        ownerId: await f.createUser(),
        appState,
      });

      assert.deepEqual(created.appState, appState);
      assert.deepEqual(created.elements, []);
      assert.deepEqual((await f.repo.findById(created.id))!.appState, appState);
    },
  },
  {
    name: "setStar: each person sees only their own star, in every list and in the search",
    run: async (f) => {
      const owner = await f.createUser();
      const viewer = await f.createUser();
      const workspaceId = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceId, viewer, "viewer");
      const { id } = await f.repo.create({ title: "Roadmap", ownerId: owner, workspaceId });
      const seenBy = async (userId: string) => {
        const lists = [
          await f.repo.findByUser(userId),
          await f.repo.findByUser(userId, null),
          await f.repo.findByUser(userId, undefined, workspaceId),
          await f.repo.search(userId, "roadmap"),
        ];
        return [...lists.map(([d]) => d.starred), await f.repo.isStarred(id, userId)];
      };
      const all = (starred: boolean) => Array.from({ length: 5 }, () => starred);

      await f.repo.setStar(id, owner, true);
      await f.repo.setStar(id, owner, true);
      assert.deepEqual(await seenBy(owner), all(true));
      assert.deepEqual(await seenBy(viewer), all(false));

      await f.repo.setStar(id, viewer, true);
      await f.repo.setStar(id, viewer, false);
      assert.deepEqual(await seenBy(owner), all(true));
      assert.deepEqual(await seenBy(viewer), all(false));

      await f.repo.setStar(id, owner, false);
      assert.deepEqual(await seenBy(owner), all(false));
    },
  },
  {
    name: "findAccessRole: the owner gets the owner role",
    run: async (f) => {
      const owner = await f.createUser();
      const diagram = await f.repo.create({ title: "D", ownerId: owner });

      assert.equal(await f.repo.findAccessRole(diagram.id, owner), "owner");
    },
  },
  ...(["editor", "viewer"] as const).map((role) => ({
    name: `findAccessRole: a diagram ${role} gets that role`,
    run: async (f: DiagramRepositoryFixture) => {
      const owner = await f.createUser();
      const member = await f.createUser();
      const diagram = await f.repo.create({ title: "D", ownerId: owner });
      await f.addDiagramMember(diagram.id, member, role);

      assert.equal(await f.repo.findAccessRole(diagram.id, member), role);
    },
  })),
  ...(
    [
      ["admin", "editor"],
      ["editor", "editor"],
      ["viewer", "viewer"],
    ] as const
  ).map(([workspaceRole, expected]) => ({
    name: `findAccessRole: a workspace ${workspaceRole} gets ${expected} on its diagrams`,
    run: async (f: DiagramRepositoryFixture) => {
      const owner = await f.createUser();
      const member = await f.createUser();
      const workspaceId = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceId, member, workspaceRole);
      const diagram = await f.repo.create({ title: "D", ownerId: owner, workspaceId });

      assert.equal(await f.repo.findAccessRole(diagram.id, member), expected);
    },
  })),
  {
    name: "findAccessRole: a diagram membership overrides the workspace role, even a higher one",
    run: async (f) => {
      const owner = await f.createUser();
      const member = await f.createUser();
      const workspaceId = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceId, member, "admin");
      const diagram = await f.repo.create({ title: "D", ownerId: owner, workspaceId });
      await f.addDiagramMember(diagram.id, member, "viewer");

      assert.equal(await f.repo.findAccessRole(diagram.id, member), "viewer");
    },
  },
  {
    name: "findAccessRole: a member of another workspace gets no role",
    run: async (f) => {
      const owner = await f.createUser();
      const member = await f.createUser();
      const workspaceA = await f.createWorkspace(owner);
      const workspaceB = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceA, member, "admin");
      const diagramInB = await f.repo.create({
        title: "D",
        ownerId: owner,
        workspaceId: workspaceB,
      });

      assert.equal(await f.repo.findAccessRole(diagramInB.id, member), null);
    },
  },
  {
    name: "findAccessRole: a stranger gets no role, nor does anyone on an unknown diagram",
    run: async (f) => {
      const owner = await f.createUser();
      const stranger = await f.createUser();
      const diagram = await f.repo.create({ title: "D", ownerId: owner });

      assert.equal(await f.repo.findAccessRole(diagram.id, stranger), null);
      assert.equal(await f.repo.findAccessRole(crypto.randomUUID(), owner), null);
    },
  },
  {
    name: "findByUser: lists owned, shared and workspace diagrams, each once",
    run: async (f) => {
      const { user } = await seedVisibility(f);

      assert.deepEqual(titles(await f.repo.findByUser(user)), [
        "Both",
        "Mine roadmap",
        "Shared ROADMAP",
        "Team roadmap",
      ]);
    },
  },
  {
    name: "findByUser: a workspace listing is scoped to that workspace",
    run: async (f) => {
      const { user, workspaceId } = await seedVisibility(f);

      assert.deepEqual(titles(await f.repo.findByUser(user, undefined, workspaceId)), [
        "Both",
        "Team roadmap",
      ]);
    },
  },
  {
    name: "findByUser: lists nothing to a user with no access",
    run: async (f) => {
      const { workspaceId } = await seedVisibility(f);
      const stranger = await f.createUser();

      assert.deepEqual(await f.repo.findByUser(stranger), []);
      assert.deepEqual(await f.repo.findByUser(stranger, undefined, workspaceId), []);
    },
  },
  {
    name: "findByUser: keeps another workspace's diagrams from a member of one workspace",
    run: async (f) => {
      const owner = await f.createUser();
      const member = await f.createUser();
      const workspaceA = await f.createWorkspace(owner);
      const workspaceB = await f.createWorkspace(owner);
      await f.addWorkspaceMember(workspaceA, member, "editor");
      await f.repo.create({ title: "In A", ownerId: owner, workspaceId: workspaceA });
      await f.repo.create({ title: "In B", ownerId: owner, workspaceId: workspaceB });

      assert.deepEqual(titles(await f.repo.findByUser(member)), ["In A"]);
      assert.deepEqual(await f.repo.findByUser(member, undefined, workspaceB), []);
    },
  },
  {
    name: "search: matches titles case-insensitively across owned, shared and workspace diagrams",
    run: async (f) => {
      const { user } = await seedVisibility(f);

      assert.deepEqual(titles(await f.repo.search(user, "roadMAP")), [
        "Mine roadmap",
        "Shared ROADMAP",
        "Team roadmap",
      ]);
    },
  },
  {
    name: "search: finds the text on a board, after the titles, without case, accents or lines",
    run: async (f) => {
      const ownerId = await f.createUser();
      const workspaceId = await f.createWorkspace(ownerId);
      const text = (originalText: string, extra = {}) => [
        { id: "t", type: "text", text: originalText.replace(" ", "\n"), originalText, ...extra },
      ];
      const inTitle = await f.repo.create({ title: "Conciliacion bancaria", ownerId });
      const onBoard = await f.repo.create({
        title: "Pagos",
        ownerId,
        workspaceId,
        elements: text("Conciliación Bancaria"),
      });
      await f.repo.create({
        title: "Deleted text",
        ownerId,
        elements: text("Conciliación bancaria", { isDeleted: true }),
      });
      await f.repo.create({
        title: "In a frame",
        ownerId,
        elements: [{ id: "f", type: "frame", name: "Nómina" }],
      });
      const ids = async (query: string, workspace?: string) =>
        (await f.repo.search(ownerId, query, workspace)).map(({ id }) => id);

      assert.deepEqual(await ids("CONCILIACIÓN bancaria"), [inTitle.id, onBoard.id]);
      assert.deepEqual(await ids("conciliacion", workspaceId), [onBoard.id]);
      assert.deepEqual(titles(await f.repo.search(ownerId, "nomina")), ["In a frame"]);
      assert.deepEqual(await ids("originalText"), []);

      await f.repo.update(onBoard.id, { elements: text("Otra cosa") });
      assert.deepEqual(await ids("conciliacion", workspaceId), []);
      assert.deepEqual(await ids("otra cosa"), [onBoard.id]);
      assert.deepEqual(await f.repo.search(await f.createUser(), "otra cosa"), []);
    },
  },
  {
    name: "search: looks only in the folder it gets, before it limits the results",
    run: async (f) => {
      const ownerId = await f.createUser();
      const workspaceId = await f.createWorkspace(ownerId);
      const folderId = await f.createFolder(ownerId, workspaceId);
      const inFolder = await f.repo.create({ title: "Pagos", ownerId, workspaceId, folderId });
      for (let i = 0; i < 50; i++) {
        await f.repo.create({ title: `Pagos ${i}`, ownerId, workspaceId });
      }

      const found = await f.repo.search(ownerId, "pagos", workspaceId, folderId);

      assert.deepEqual(
        found.map(({ id }) => id),
        [inFolder.id],
      );
    },
  },
  {
    name: "search: with a null folder, looks only at those in none, before it limits the results",
    run: async (f) => {
      const ownerId = await f.createUser();
      const workspaceId = await f.createWorkspace(ownerId);
      const folderId = await f.createFolder(ownerId, workspaceId);
      const loose = await f.repo.create({ title: "Pagos", ownerId, workspaceId });
      for (let i = 0; i < 50; i++) {
        await f.repo.create({ title: `Pagos ${i}`, ownerId, workspaceId, folderId });
      }

      const found = await f.repo.search(ownerId, "pagos", workspaceId, null);

      assert.deepEqual(
        found.map(({ id }) => id),
        [loose.id],
      );
    },
  },
  {
    name: "a tag, by its whole name, leaves out the rest of the list and of the search, before its limit",
    run: async (f) => {
      const ownerId = await f.createUser();
      const workspaceId = await f.createWorkspace(ownerId);
      const folderId = await f.createFolder(ownerId, workspaceId);
      const inFolder = await f.repo.create({ title: "Pagos", ownerId, workspaceId, folderId });
      const loose = await f.repo.create({ title: "Pagos", ownerId, workspaceId });
      for (const { id } of [inFolder, loose]) {
        await f.addTag(id, ownerId, "Diseño");
        await f.addTag(id, ownerId, "API");
      }
      for (let i = 0; i < 50; i++) {
        const { id } = await f.repo.create({ title: `Pagos ${i}`, ownerId, workspaceId });
        if (i === 0) await f.addTag(id, ownerId, "Diseño viejo");
      }
      const sorted = (all: string[]) => [...all].sort((a, b) => a.localeCompare(b));
      const ids = (found: Diagram[]) => sorted(found.map(({ id }) => id));
      const both = sorted([inFolder.id, loose.id]);

      assert.deepEqual(
        ids(await f.repo.findByUser(ownerId, undefined, workspaceId, "diseno")),
        both,
      );
      assert.deepEqual(
        ids(await f.repo.search(ownerId, "pagos", workspaceId, undefined, "DISEÑO")),
        both,
      );
      assert.deepEqual(ids(await f.repo.findByUser(ownerId, folderId, workspaceId, "API")), [
        inFolder.id,
      ]);
      assert.deepEqual(ids(await f.repo.search(ownerId, "pagos", workspaceId, null, "API")), [
        loose.id,
      ]);
      assert.deepEqual(await f.repo.findByUser(ownerId, undefined, workspaceId, "none"), []);
      assert.equal((await f.repo.findByUser(ownerId, undefined, "")).length, 52);
    },
  },
  {
    name: "update: moves to a folder and out of it, and a move alone keeps the date",
    run: async (f) => {
      const ownerId = await f.createUser();
      const workspaceId = await f.createWorkspace(ownerId);
      const folderId = await f.createFolder(ownerId, workspaceId);
      const { id, updatedAt } = await f.repo.create({ title: "D", ownerId, workspaceId });
      const before = updatedAt.getTime();

      const moved = await f.repo.update(id, { folderId });
      assert.deepEqual([moved?.folderId, moved?.updatedAt.getTime()], [folderId, before]);

      const renamed = await f.repo.update(id, { title: "Other" });
      assert.deepEqual([renamed?.folderId, renamed?.title], [folderId, "Other"]);

      const both = await f.repo.update(id, { folderId: null, elements: [{ id: "a" }] });
      assert.deepEqual([both?.folderId, both?.elements], [null, [{ id: "a" }]]);
    },
  },
  {
    name: "moveToWorkspace: reports who can no longer open or edit the diagram",
    run: async (f) => {
      const [owner, editor, demoted, reader, shared] = await Promise.all(
        Array.from({ length: 5 }, () => f.createUser()),
      );
      const [from, to] = [await f.createWorkspace(owner), await f.createWorkspace(owner)];
      for (const id of [editor, demoted, shared]) await f.addWorkspaceMember(from, id, "editor");
      await f.addWorkspaceMember(from, reader, "viewer");
      for (const id of [demoted, reader]) await f.addWorkspaceMember(to, id, "viewer");
      const { id } = await f.repo.create({ title: "D", ownerId: owner, workspaceId: from });
      await f.addDiagramMember(id, shared, "editor");

      const { lost } = await f.repo.moveToWorkspace(id, owner, to);

      assert.deepEqual(
        new Map(lost.map((l) => [l.userId, l.diagramIds])),
        new Map([
          [editor, [id]],
          [demoted, [id]],
        ]),
      );
      assert.equal((await f.repo.findById(id))!.workspaceId, to);
      await assert.rejects(f.repo.moveToWorkspace(id, editor, from), ConflictError);
    },
  },
  {
    name: "transferBulkOwnership: reports a former owner who cannot edit, and moves all or none",
    run: async (f) => {
      const [owner, next] = [await f.createUser(), await f.createUser()];
      const workspaceId = await f.createWorkspace(next);
      await f.addWorkspaceMember(workspaceId, owner, "viewer");
      const create = (ownerId: string) => f.repo.create({ title: "D", ownerId, workspaceId });
      const [first, shared, others] = [
        await create(owner),
        await create(owner),
        await create(next),
      ];
      await f.addDiagramMember(shared.id, owner, "editor");

      await assert.rejects(
        f.repo.transferBulkOwnership([first.id, others.id], owner, next),
        ConflictError,
      );
      assert.equal((await f.repo.findById(first.id))!.ownerId, owner);

      const { lost } = await f.repo.transferBulkOwnership([first.id, shared.id], owner, next);
      assert.deepEqual(lost, [{ userId: owner, diagramIds: [first.id] }]);
      assert.equal((await f.repo.findById(shared.id))!.ownerId, next);
    },
  },
  {
    name: "search: finds nothing for a user with no access to the matches",
    run: async (f) => {
      await seedVisibility(f);
      const stranger = await f.createUser();

      assert.deepEqual(await f.repo.search(stranger, "roadmap"), []);
    },
  },
  ...[
    ["100% done", "1000 done", "0%"],
    ["snake_case", "snakeXcase", "e_c"],
    [String.raw`a\b`, "ab", String.raw`a\b`],
  ].map(([title, decoy, term]) => ({
    name: `search: treats ${term} in a search term literally`,
    run: async (f: DiagramRepositoryFixture) => {
      const owner = await f.createUser();
      await f.repo.create({ title, ownerId: owner });
      await f.repo.create({ title: decoy, ownerId: owner });

      assert.deepEqual(titles(await f.repo.search(owner, term)), [title]);
    },
  })),
];
