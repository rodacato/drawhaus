import crypto from "crypto";
import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";
import {
  PERSONAL_WORKSPACE,
  type AccessChange,
  type Workspace,
  type WorkspaceMember,
  type WorkspaceRole,
} from "../../domain/entities/workspace";
import { ConflictError } from "../../domain/errors";

export class InMemoryWorkspaceRepository implements WorkspaceRepository {
  store: Workspace[] = [];
  members: (WorkspaceMember & { userName: string; userEmail: string })[] = [];

  async findById(id: string): Promise<Workspace | null> {
    return this.store.find((w) => w.id === id) ?? null;
  }

  async findByUser(userId: string): Promise<Workspace[]> {
    const memberWorkspaceIds = new Set(
      this.members.filter((m) => m.userId === userId).map((m) => m.workspaceId),
    );
    return this.store.filter((w) => w.ownerId === userId || memberWorkspaceIds.has(w.id));
  }

  async findPersonal(userId: string): Promise<Workspace | null> {
    return this.store.find((w) => w.ownerId === userId && w.isPersonal) ?? null;
  }

  async create(data: {
    name: string;
    description?: string;
    ownerId: string;
    isPersonal?: boolean;
    color?: string;
    icon?: string;
  }): Promise<Workspace> {
    const workspace: Workspace = {
      id: crypto.randomUUID(),
      name: data.name,
      description: data.description ?? "",
      ownerId: data.ownerId,
      isPersonal: data.isPersonal ?? false,
      color: data.color ?? "#6366f1",
      icon: data.icon ?? "",
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    this.store.push(workspace);
    this.members.push({
      workspaceId: workspace.id,
      userId: data.ownerId,
      role: "admin",
      addedAt: new Date(),
      userName: "Owner",
      userEmail: "owner@test.com",
    });
    return workspace;
  }

  async createPersonal(userId: string): Promise<void> {
    if (await this.findPersonal(userId)) return;
    await this.create({ ...PERSONAL_WORKSPACE, ownerId: userId, isPersonal: true });
  }

  async update(
    id: string,
    data: Partial<Pick<Workspace, "name" | "description" | "color" | "icon">>,
  ): Promise<Workspace | null> {
    const workspace = this.store.find((w) => w.id === id);
    if (!workspace) return null;
    if (data.name !== undefined) workspace.name = data.name;
    if (data.description !== undefined) workspace.description = data.description;
    if (data.color !== undefined) workspace.color = data.color;
    if (data.icon !== undefined) workspace.icon = data.icon;
    workspace.updatedAt = new Date();
    return workspace;
  }

  /** It does not know the diagrams, so it reports nobody. */
  async delete(id: string): Promise<AccessChange> {
    this.store = this.store.filter((w) => w.id !== id);
    this.members = this.members.filter((m) => m.workspaceId !== id);
    return { lost: [], links: { ended: [], readOnly: [] } };
  }

  async findMemberRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const member = this.members.find((m) => m.workspaceId === workspaceId && m.userId === userId);
    return member?.role ?? null;
  }

  async findMembers(
    workspaceId: string,
  ): Promise<(WorkspaceMember & { userName: string; userEmail: string })[]> {
    return this.members.filter((m) => m.workspaceId === workspaceId);
  }

  async addMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    const existing = this.members.find((m) => m.workspaceId === workspaceId && m.userId === userId);
    if (existing) {
      existing.role = role;
    } else {
      this.members.push({
        workspaceId,
        userId,
        role,
        addedAt: new Date(),
        userName: `User ${userId}`,
        userEmail: `${userId}@test.com`,
      });
    }
  }

  /** What the links of a member do in Postgres. It does not know them, so a test says which. */
  linksOf: (userId: string) => string[] = () => [];

  async updateMemberRole(
    workspaceId: string,
    _actorId: string,
    userId: string,
    role: WorkspaceRole,
  ): Promise<string[]> {
    const member = this.members.find((m) => m.workspaceId === workspaceId && m.userId === userId);
    if (!member) return [];
    member.role = role;
    return role === "viewer" ? this.linksOf(userId) : [];
  }

  async removeMember(workspaceId: string, _actorId: string, userId: string): Promise<string[]> {
    const count = this.members.length;
    this.members = this.members.filter(
      (m) => !(m.workspaceId === workspaceId && m.userId === userId),
    );
    return this.members.length < count ? this.linksOf(userId) : [];
  }

  async countByOwner(userId: string): Promise<number> {
    return this.store.filter((w) => w.ownerId === userId && !w.isPersonal).length;
  }

  async countMembers(workspaceId: string): Promise<number> {
    return this.members.filter((m) => m.workspaceId === workspaceId).length;
  }

  /** What is in the workspaces, for a test that transfers one with its content. */
  content: {
    diagrams: () => { ownerId: string; workspaceId: string | null }[];
    templates: () => { creatorId: string; workspaceId: string | null; isBuiltIn: boolean }[];
  } = { diagrams: () => [], templates: () => [] };

  async transferOwnership(
    workspaceId: string,
    ownerId: string,
    newOwnerId: string,
    { withContent }: { withContent: boolean },
  ): Promise<{ diagramCount: number; templateCount: number }> {
    const workspace = this.store.find((w) => w.id === workspaceId && w.ownerId === ownerId);
    if (!workspace || (await this.findMemberRole(workspaceId, newOwnerId)) !== "admin") {
      throw new ConflictError("The workspace changed. Try again.");
    }
    workspace.ownerId = newOwnerId;
    workspace.updatedAt = new Date();
    if (!withContent) return { diagramCount: 0, templateCount: 0 };

    const diagrams = this.content
      .diagrams()
      .filter((d) => d.workspaceId === workspaceId && d.ownerId === ownerId);
    const templates = this.content
      .templates()
      .filter((t) => t.workspaceId === workspaceId && t.creatorId === ownerId && !t.isBuiltIn);
    for (const diagram of diagrams) diagram.ownerId = newOwnerId;
    for (const template of templates) template.creatorId = newOwnerId;
    return { diagramCount: diagrams.length, templateCount: templates.length };
  }

  async findOwnedSharedWorkspaces(userId: string): Promise<Workspace[]> {
    return this.store.filter((w) => {
      if (w.ownerId !== userId || w.isPersonal) return false;
      const memberCount = this.members.filter((m) => m.workspaceId === w.id).length;
      return memberCount > 1;
    });
  }
}
