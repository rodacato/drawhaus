import crypto from "crypto";
import type { InvitationRepository } from "../../domain/ports/invitation-repository";
import type { Invitation } from "../../domain/entities/invitation";
import type { User, UserRole } from "../../domain/entities/user";
import type { NewUser, UserRepository } from "../../domain/ports/user-repository";

export class InMemoryInvitationRepository implements InvitationRepository {
  store: Invitation[] = [];

  constructor(private readonly users: UserRepository) {}

  async create(data: {
    email: string;
    role: UserRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<Invitation> {
    const invitation: Invitation = {
      id: crypto.randomUUID(),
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

  async findByToken(token: string): Promise<Invitation | null> {
    return this.store.find((i) => i.token === token) ?? null;
  }

  async accept(id: string, data: Omit<NewUser, "email">): Promise<User | null> {
    const invitation = this.store.find((i) => i.id === id);
    if (!invitation || invitation.usedAt || invitation.expiresAt <= new Date()) return null;
    invitation.usedAt = new Date();
    const user = await this.users.create({ ...data, email: invitation.email });
    return this.users.adminUpdate(user.id, { role: invitation.role });
  }

  async listPending(): Promise<Invitation[]> {
    return this.store.filter((i) => !i.usedAt);
  }
}
