import crypto from "crypto";
import type { ContentUpdate, DiagramRepository } from "../../domain/ports/diagram-repository";
import type {
  Diagram,
  DiagramOutline,
  DiagramRole,
  SeenDiagram,
  TrashedDiagram,
} from "../../domain/entities/diagram";
import type { AccessChange, WorkspaceRole } from "../../domain/entities/workspace";
import { ConflictError } from "../../domain/errors";
import { InMemorySceneRepository } from "./in-memory-scene-repository";
import { InMemorySnapshotRepository } from "./in-memory-snapshot-repository";
import { InMemoryTagRepository } from "./in-memory-tag-repository";
import { InMemoryWorkspaceRepository } from "./in-memory-workspace-repository";

type BoardText = { isDeleted?: boolean; originalText?: string; text?: string; name?: string };

function plain(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").replace(/\s+/g, " ").toLowerCase();
}

export class InMemoryDiagramRepository implements DiagramRepository {
  store: Diagram[] = [];
  trashed: TrashedDiagram[] = [];
  stars: { diagramId: string; userId: string }[] = [];
  members: { diagramId: string; userId: string; role: "editor" | "viewer" }[] = [];

  // Content writes land in the scene store, as in Postgres; share it with readers under test.
  // Workspace members reach the workspace's diagrams, as in Postgres; share that store too.
  constructor(
    readonly scenes: InMemorySceneRepository = new InMemorySceneRepository(),
    readonly workspaces: InMemoryWorkspaceRepository = new InMemoryWorkspaceRepository(),
    readonly snapshots: InMemorySnapshotRepository = new InMemorySnapshotRepository(),
    readonly tags: InMemoryTagRepository = new InMemoryTagRepository(),
  ) {}

  private diagramRole(diagramId: string, userId: string): "editor" | "viewer" | null {
    return this.members.find((m) => m.diagramId === diagramId && m.userId === userId)?.role ?? null;
  }

  private workspaceRole(diagram: Diagram, userId: string): WorkspaceRole | null {
    if (!diagram.workspaceId) return null;
    const member = this.workspaces.members.find(
      (m) => m.workspaceId === diagram.workspaceId && m.userId === userId,
    );
    return member?.role ?? null;
  }

  private hasStar(diagramId: string, userId: string): boolean {
    return this.stars.some((s) => s.diagramId === diagramId && s.userId === userId);
  }

  private changedAt({ id, updatedAt }: Diagram): Date {
    const drawn = this.scenes.store
      .filter((s) => s.diagramId === id && s.updatedAt > s.createdAt)
      .map((s) => s.updatedAt.getTime());
    return new Date(Math.max(updatedAt.getTime(), ...drawn));
  }

  private canSee(diagram: Diagram, userId: string): boolean {
    return (
      diagram.ownerId === userId ||
      this.diagramRole(diagram.id, userId) !== null ||
      this.workspaceRole(diagram, userId) !== null
    );
  }

  async findById(id: string): Promise<Diagram | null> {
    return this.store.find((d) => d.id === id) ?? null;
  }

  async findByUser(
    userId: string,
    folderId?: string | null,
    workspaceId?: string,
    tag?: string,
  ): Promise<SeenDiagram[]> {
    let results = this.store.filter((d) => this.canSee(d, userId));
    if (workspaceId) {
      results = results.filter((d) => d.workspaceId === workspaceId);
    }
    if (folderId !== undefined) {
      results = results.filter((d) => d.folderId === folderId);
    }
    if (tag !== undefined) {
      const tagged = await this.tags.listForDiagrams(results.map((d) => d.id));
      results = results.filter((d) => tagged.get(d.id)?.some((t) => plain(t.name) === plain(tag)));
    }
    return results.map((d) => ({
      ...d,
      updatedAt: this.changedAt(d),
      starred: this.hasStar(d.id, userId),
    }));
  }

  async findAccessRole(diagramId: string, userId: string): Promise<DiagramRole | null> {
    const diagram = this.store.find((d) => d.id === diagramId);
    if (!diagram) return null;
    if (diagram.ownerId === userId) return "owner";
    const diagramRole = this.diagramRole(diagramId, userId);
    if (diagramRole) return diagramRole;
    const workspaceRole = this.workspaceRole(diagram, userId);
    if (workspaceRole === "admin" || workspaceRole === "editor") return "editor";
    return workspaceRole;
  }

  async create(data: {
    title: string;
    ownerId: string;
    workspaceId?: string | null;
    folderId?: string | null;
    elements?: unknown[];
    appState?: Record<string, unknown>;
    thumbnail?: string | null;
    createdVia?: string;
  }): Promise<Diagram> {
    const diagram: Diagram = {
      id: crypto.randomUUID(),
      ownerId: data.ownerId,
      workspaceId: data.workspaceId ?? null,
      folderId: data.folderId ?? null,
      title: data.title,
      elements: data.elements ?? [],
      appState: data.appState ?? {},
      thumbnail: data.thumbnail ?? null,
      createdVia: data.createdVia ?? "ui",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.store.push(diagram);
    return diagram;
  }

  async update(
    id: string,
    data: ContentUpdate,
    { snapshotBy }: { snapshotBy?: string } = {},
  ): Promise<Diagram | null> {
    const diagram = this.store.find((d) => d.id === id);
    if (!diagram) return null;
    if (data.title !== undefined) diagram.title = data.title;
    if (data.elements !== undefined || data.appState !== undefined) {
      const [first] = await this.scenes.findByDiagram(id);
      const current = first?.elements ?? diagram.elements;
      const elements =
        typeof data.elements === "function"
          ? data.elements(current, first?.revision ?? null)
          : (data.elements ?? current);
      const appState = data.appState ?? first?.appState ?? diagram.appState;
      const previous = first ?? diagram;
      if (snapshotBy && previous.elements.length > 0) {
        await this.snapshots.create({
          diagramId: id,
          createdBy: snapshotBy,
          trigger: "manual",
          elements: previous.elements,
          appState: previous.appState,
        });
      }
      if (first) {
        await this.scenes.updateScene(first.id, elements, appState);
      } else {
        await this.scenes.create({
          diagramId: id,
          name: "Scene 1",
          sortOrder: 0,
          elements,
          appState,
        });
      }
      diagram.elements = elements;
      diagram.appState = appState;
    }
    if (data.folderId !== undefined) diagram.folderId = data.folderId;
    const { folderId: _moved, ...rest } = data;
    if (data.folderId === undefined || Object.keys(rest).length > 0) diagram.updatedAt = new Date();
    return diagram;
  }

  async listOutlines(workspaceId: string): Promise<DiagramOutline[]> {
    return this.store
      .filter((d) => d.workspaceId === workspaceId)
      .map((d) => ({
        id: d.id,
        title: d.title,
        folderId: d.folderId,
        updatedAt: this.changedAt(d),
      }))
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  }

  async moveTo(id: string, folderId: string | null): Promise<void> {
    const diagram = this.store.find((d) => d.id === id);
    if (diagram) diagram.folderId = folderId;
  }

  /** It does not know the links, so it reports none. */
  private async lostBy(
    diagramIds: string[],
    userIds: string[],
    change: () => void,
  ): Promise<AccessChange> {
    const rank = { owner: 2, editor: 2, viewer: 1 };
    const ranks = async (userId: string) => {
      const roles = await Promise.all(diagramIds.map((id) => this.findAccessRole(id, userId)));
      return roles.map((role) => (role ? rank[role] : 0));
    };
    const before = await Promise.all(userIds.map(ranks));
    change();
    const after = await Promise.all(userIds.map(ranks));
    const lost = userIds
      .map((userId, u) => ({
        userId,
        diagramIds: diagramIds.filter((_, d) => after[u][d] < before[u][d]),
      }))
      .filter((person) => person.diagramIds.length > 0);
    return { lost, links: { ended: [], readOnly: [] } };
  }

  async moveToWorkspace(id: string, ownerId: string, workspaceId: string): Promise<AccessChange> {
    const diagram = this.store.find((d) => d.id === id && d.ownerId === ownerId);
    if (!diagram) throw new ConflictError("The diagram changed. Try again.");
    const people = this.workspaces.members
      .filter((m) => m.workspaceId === diagram.workspaceId)
      .map((m) => m.userId);
    return this.lostBy([id], people, () => {
      diagram.workspaceId = workspaceId;
      diagram.folderId = null;
    });
  }

  async search(
    userId: string,
    query: string,
    workspaceId?: string,
    folderId?: string | null,
    tag?: string,
  ): Promise<SeenDiagram[]> {
    const has = (text: string) => plain(text).includes(plain(query));
    const visible = await this.findByUser(userId, folderId, workspaceId, tag);
    const inTitle = visible.filter((d) => has(d.title));
    const onBoard = visible.filter((d) => {
      const scenes = this.scenes.store.filter((s) => s.diagramId === d.id);
      const elements = scenes.length > 0 ? scenes.flatMap((s) => s.elements) : d.elements;
      return (elements as BoardText[]).some(
        (el) => !el.isDeleted && has(el.originalText ?? el.text ?? el.name ?? ""),
      );
    });
    return [...new Set([...inTitle, ...onBoard])];
  }

  async updateThumbnail(id: string, thumbnail: string): Promise<void> {
    const diagram = this.store.find((d) => d.id === id);
    if (diagram) diagram.thumbnail = thumbnail;
  }

  async replaceThumbnail(id: string, previous: string | null, next: string | null): Promise<void> {
    const diagram = this.store.find((d) => d.id === id);
    if (diagram?.thumbnail === previous) diagram.thumbnail = next;
  }

  async delete(id: string): Promise<void> {
    this.store = this.store.filter((d) => d.id !== id);
    this.trashed = this.trashed.filter((d) => d.id !== id);
  }

  async trash(id: string): Promise<void> {
    const diagram = this.store.find((d) => d.id === id);
    if (!diagram) return;
    this.store = this.store.filter((d) => d !== diagram);
    this.trashed.unshift({ ...diagram, deletedAt: new Date() });
  }

  async restore(id: string): Promise<void> {
    const trashed = this.trashed.find((d) => d.id === id);
    if (!trashed) return;
    const { deletedAt: _, ...diagram } = trashed;
    this.trashed = this.trashed.filter((d) => d !== trashed);
    this.store.push(diagram);
  }

  async deleteTrashed(id: string): Promise<boolean> {
    const count = this.trashed.length;
    this.trashed = this.trashed.filter((d) => d.id !== id);
    return this.trashed.length < count;
  }

  async findTrashed(id: string): Promise<TrashedDiagram | null> {
    return this.trashed.find((d) => d.id === id) ?? null;
  }

  async listTrashed(userId: string): Promise<TrashedDiagram[]> {
    return this.trashed.filter(
      (d) => d.ownerId === userId || this.workspaceRole(d, userId) === "admin",
    );
  }

  async deleteTrashedBefore(date: Date): Promise<number> {
    const kept = this.trashed.filter((d) => d.deletedAt >= date);
    const count = this.trashed.length - kept.length;
    this.trashed = kept;
    return count;
  }

  async setStar(id: string, userId: string, starred: boolean): Promise<void> {
    this.stars = this.stars.filter((s) => s.diagramId !== id || s.userId !== userId);
    if (starred) this.stars.push({ diagramId: id, userId });
  }

  async isStarred(id: string, userId: string): Promise<boolean> {
    return this.hasStar(id, userId);
  }

  async transferBulkOwnership(
    diagramIds: string[],
    ownerId: string,
    newOwnerId: string,
  ): Promise<AccessChange> {
    const found = [...this.store, ...this.trashed].filter((d) => diagramIds.includes(d.id));
    if (found.length < new Set(diagramIds).size || found.some((d) => d.ownerId !== ownerId)) {
      throw new ConflictError("The diagrams changed. Try again.");
    }
    return this.lostBy(diagramIds, [ownerId], () => {
      for (const d of found) d.ownerId = newOwnerId;
    });
  }
}
