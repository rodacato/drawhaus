import type { Diagram, DiagramRole } from "../entities/diagram";

export type ContentUpdate = Partial<Pick<Diagram, "title" | "appState">> & {
  /**
   * As a function, it gets the current elements and the revision of their scene, and nobody can
   * write between the two. The revision is null when there is no scene yet.
   */
  elements?: unknown[] | ((current: unknown[], revision: number | null) => unknown[]);
};

export interface DiagramRepository {
  findById(id: string): Promise<Diagram | null>;
  findByUser(userId: string, folderId?: string | null, workspaceId?: string): Promise<Diagram[]>;
  findAccessRole(diagramId: string, userId: string): Promise<DiagramRole | null>;
  create(data: {
    title: string;
    ownerId: string;
    workspaceId?: string | null;
    folderId?: string | null;
    elements?: unknown[];
    appState?: Record<string, unknown>;
    thumbnail?: string | null;
    createdVia?: string;
  }): Promise<Diagram>;
  // Content goes to the first scene (created if missing), mirrored on the row in one transaction;
  // a title-only update never touches the scene (ADR-025). With `snapshotBy`, the content that is
  // replaced goes to the version history in that same transaction, unless there is none.
  update(
    id: string,
    data: ContentUpdate,
    options?: { snapshotBy?: string },
  ): Promise<Diagram | null>;
  moveTo(id: string, folderId: string | null): Promise<void>;
  moveToWorkspace(id: string, workspaceId: string | null): Promise<void>;
  updateThumbnail(id: string, thumbnail: string): Promise<void>;
  /** Does nothing when the thumbnail is no longer `previous`: somebody saved a newer one. */
  replaceThumbnail(id: string, previous: string | null, next: string | null): Promise<void>;
  search(userId: string, query: string): Promise<Diagram[]>;
  delete(id: string): Promise<void>;
  toggleStar(id: string, starred: boolean): Promise<void>;

  // Ownership transfer
  transferBulkOwnership(diagramIds: string[], newOwnerId: string): Promise<void>;
  findByOwnerInWorkspace(ownerId: string, workspaceId: string): Promise<Diagram[]>;
}
