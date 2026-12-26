export type Diagram = {
  id: string;
  ownerId: string;
  workspaceId: string | null;
  title: string;
  folderId: string | null;
  elements: unknown[];
  appState: Record<string, unknown>;
  thumbnail: string | null;
  starred: boolean;
  createdVia: string;
  createdAt: Date;
  updatedAt: Date;
};

export type DiagramRole = "owner" | "editor" | "viewer";

export type TrashedDiagram = Diagram & { deletedAt: Date };

/** How long a deleted diagram can be restored. */
export const TRASH_DAYS = 30;

export function purgeDate(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_DAYS * 86_400_000);
}
