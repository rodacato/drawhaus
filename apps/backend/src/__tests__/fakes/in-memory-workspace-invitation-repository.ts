import crypto from "node:crypto";
import type { WorkspaceInvitationRepository } from "../../domain/ports/workspace-invitation-repository";
import type { WorkspaceInvitation } from "../../domain/entities/workspace-invitation";
import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";
import { ROLE_RANK, type WorkspaceRole } from "../../domain/entities/workspace";

export class InMemoryWorkspaceInvitationRepository implements WorkspaceInvitationRepository {
  store: WorkspaceInvitation[] = [];

  constructor(private readonly workspaces: WorkspaceRepository) {}

  async create(data: {
    workspaceId: string;
    email: string;
    role: WorkspaceRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<WorkspaceInvitation> {
    const invitation: WorkspaceInvitation = {
      id: crypto.randomUUID(),
      workspaceId: data.workspaceId,
      email: data.email,
      role: data.role,
      token: data.token,
      invitedBy: data.invitedBy,
      expiresAt: data.expiresAt,
      usedAt: null,
      createdAt: new Date(),
    };
    this.store.push(invitation);
    return invitation;
  }

  async findByToken(token: string): Promise<WorkspaceInvitation | null> {
    return this.store.find((i) => i.token === token) ?? null;
  }

  async listUsable(email: string): Promise<WorkspaceInvitation[]> {
    return this.store.filter(
      (i) => i.email.toLowerCase() === email && !i.usedAt && i.expiresAt > new Date(),
    );
  }

  async accept(id: string, userId: string): Promise<WorkspaceRole | null> {
    const invite = this.store.find((i) => i.id === id);
    if (!invite || invite.usedAt || invite.expiresAt <= new Date()) return null;
    invite.usedAt = new Date();
    this.store = this.store.filter(
      (i) =>
        i.usedAt ||
        i.workspaceId !== invite.workspaceId ||
        i.email.toLowerCase() !== invite.email.toLowerCase(),
    );
    const current = await this.workspaces.findMemberRole(invite.workspaceId, userId);
    if (current && ROLE_RANK[current] >= ROLE_RANK[invite.role]) return current;
    await this.workspaces.addMember(invite.workspaceId, userId, invite.role);
    return invite.role;
  }
}
