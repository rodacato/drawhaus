export type Workspace = {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  isPersonal: boolean;
  color: string;
  icon: string;
  createdAt: Date;
  updatedAt: Date;
};

export const PERSONAL_WORKSPACE = {
  name: "Personal",
  description: "Your private diagrams",
  color: "#6366f1",
  icon: "",
};

/** The diagrams that a person can no longer open, or no longer edit, after a change. */
export type LostAccess = { userId: string; diagramIds: string[] };

/** The share links that a change ended or made read-only, by their tokens. */
export type LinkChanges = { ended: string[]; readOnly: string[] };

export type AccessChange = { lost: LostAccess[]; links: LinkChanges };

export type WorkspaceRole = "admin" | "editor" | "viewer";

export const ROLE_RANK: Record<WorkspaceRole, number> = { viewer: 0, editor: 1, admin: 2 };

export type WorkspaceMember = {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  addedAt: Date;
};
