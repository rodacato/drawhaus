import type {
  AccessChange,
  Workspace,
  WorkspaceMember,
  WorkspaceRole,
} from "../entities/workspace";

export interface WorkspaceRepository {
  findById(id: string): Promise<Workspace | null>;
  findByUser(userId: string): Promise<Workspace[]>;
  findPersonal(userId: string): Promise<Workspace | null>;
  create(data: {
    name: string;
    description?: string;
    ownerId: string;
    isPersonal?: boolean;
    color?: string;
    icon?: string;
  }): Promise<Workspace>;
  update(
    id: string,
    data: Partial<Pick<Workspace, "name" | "description" | "color" | "icon">>,
  ): Promise<Workspace | null>;
  /** Does nothing when the user has one, also when another call creates it at the same time. */
  createPersonal(userId: string): Promise<void>;
  // Throws ConflictError when `ownerId` is not the owner now.
  /** With `moveContent`, its diagrams and folders go to the personal one of their owners. */
  delete(id: string, ownerId: string, options?: { moveContent: boolean }): Promise<AccessChange>;

  // Members
  findMemberRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null>;
  findMembers(
    workspaceId: string,
  ): Promise<(WorkspaceMember & { userName: string; userEmail: string })[]>;
  addMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void>;
  // Both refuse to touch the owner, and end the pending invitations by and for who loses a role.
  /** Only for an admin. Links of a new viewer become read-only. Returns the tokens that changed. */
  updateMemberRole(
    workspaceId: string,
    actorId: string,
    userId: string,
    role: WorkspaceRole,
  ): Promise<string[]>;
  /** For an admin, or to leave. The workspace owner gets their work. Returns their ended links. */
  removeMember(workspaceId: string, actorId: string, userId: string): Promise<string[]>;
  countByOwner(userId: string): Promise<number>;
  countMembers(workspaceId: string): Promise<number>;

  // Ownership transfer
  /** Throws ConflictError when `ownerId` is not the owner now, or the new one is not an admin. */
  transferOwnership(
    workspaceId: string,
    ownerId: string,
    newOwnerId: string,
    options: { withContent: boolean },
  ): Promise<{ diagramCount: number; templateCount: number }>;
  findOwnedSharedWorkspaces(userId: string): Promise<Workspace[]>;
}
