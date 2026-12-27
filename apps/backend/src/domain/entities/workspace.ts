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

/** The diagrams that a person could open only because of a workspace that is gone. */
export type LostAccess = { userId: string; diagramIds: string[] };

export type WorkspaceRole = "admin" | "editor" | "viewer";

export type WorkspaceMember = {
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  addedAt: Date;
};
