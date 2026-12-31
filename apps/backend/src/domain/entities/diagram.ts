export type Diagram = {
  id: string;
  ownerId: string;
  workspaceId: string | null;
  title: string;
  folderId: string | null;
  elements: unknown[];
  appState: Record<string, unknown>;
  thumbnail: string | null;
  createdVia: string;
  createdAt: Date;
  updatedAt: Date;
};

/** What a list needs, without the content. */
export type DiagramOutline = Pick<Diagram, "id" | "title" | "folderId" | "updatedAt">;

/** As one person sees it: each one has their own stars. */
export type SeenDiagram = Diagram & { starred: boolean };

export type DiagramRole = "owner" | "editor" | "viewer";

export type TrashedDiagram = Diagram & { deletedAt: Date };

/** How long a deleted diagram can be restored. */
export const TRASH_DAYS = 30;

export function purgeDate(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + TRASH_DAYS * 86_400_000);
}
