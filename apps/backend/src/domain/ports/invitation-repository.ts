import type { Invitation } from "../entities/invitation";
import type { User, UserRole } from "../entities/user";
import type { NewUser } from "./user-repository";

export interface InvitationRepository {
  create(data: {
    email: string;
    role: UserRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<Invitation>;
  findByToken(token: string): Promise<Invitation | null>;
  /** Creates its account and uses it up in one step. Null when it was used, expired or deleted. */
  accept(id: string, data: Omit<NewUser, "email">): Promise<User | null>;
  listPending(): Promise<Invitation[]>;
}
