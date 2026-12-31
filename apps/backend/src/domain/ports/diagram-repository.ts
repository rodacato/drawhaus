import type {
  Diagram,
  DiagramOutline,
  DiagramRole,
  SeenDiagram,
  TrashedDiagram,
} from "../entities/diagram";
import type { AccessChange } from "../entities/workspace";

export type ContentUpdate = Partial<Pick<Diagram, "title" | "appState">> & {
  /**
   * As a function, it gets the current elements and the revision of their scene, and nobody can
   * write between the two. The revision is null when there is no scene yet.
   */
  elements?: unknown[] | ((current: unknown[], revision: number | null) => unknown[]);
  /** Null takes it out of its folder. A move alone does not count as a change of the diagram. */
  folderId?: string | null;
};

/** A diagram in the trash does not exist for any method that does not name the trash. */
export interface DiagramRepository {
  findById(id: string): Promise<Diagram | null>;
  findByUser(
    userId: string,
    folderId?: string | null,
    workspaceId?: string,
    tag?: string,
  ): Promise<SeenDiagram[]>;
  /** All those of the workspace, the last changed first. Its date counts what was drawn by hand. */
  listOutlines(workspaceId: string): Promise<DiagramOutline[]>;
  findAccessRole(diagramId: string, userId: string): Promise<DiagramRole | null>;
  /** Throws ForbiddenError when the owner is not in the workspace any more. */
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
  // Throws NotFoundError, and saves nothing, when the folder is not in the workspace any more.
  update(
    id: string,
    data: ContentUpdate,
    options?: { snapshotBy?: string },
  ): Promise<Diagram | null>;
  moveTo(id: string, folderId: string | null): Promise<void>;
  /** Throws ConflictError when the owner lost the diagram, or their place in that workspace. */
  moveToWorkspace(id: string, ownerId: string, workspaceId: string): Promise<AccessChange>;
  updateThumbnail(id: string, thumbnail: string): Promise<void>;
  /** Does nothing when the thumbnail is no longer `previous`: somebody saved a newer one. */
  replaceThumbnail(id: string, previous: string | null, next: string | null): Promise<void>;
  /**
   * Those with the query in the title, and then those with it in a text on the board. It does not
   * tell apart case, accents or line breaks. A null folder looks only at those in none, and a tag,
   * by its name, only at those that have it. 50 at most.
   */
  search(
    userId: string,
    query: string,
    workspaceId?: string,
    folderId?: string | null,
    tag?: string,
  ): Promise<SeenDiagram[]>;
  /** For good, with all that hangs from it. */
  delete(id: string): Promise<void>;

  trash(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** For good, and only while it is in the trash. False when it is not there any more. */
  deleteTrashed(id: string): Promise<boolean>;
  findTrashed(id: string): Promise<TrashedDiagram | null>;
  /** Those that the user can restore, the last deleted first. */
  listTrashed(userId: string): Promise<TrashedDiagram[]>;
  deleteTrashedBefore(date: Date): Promise<number>;

  /** The star of this person only. */
  setStar(id: string, userId: string, starred: boolean): Promise<void>;
  isStarred(id: string, userId: string): Promise<boolean>;

  // Ownership transfer
  /** All or none: ConflictError when one is no longer theirs, or the new owner cannot have it. */
  transferBulkOwnership(
    diagramIds: string[],
    ownerId: string,
    newOwnerId: string,
  ): Promise<AccessChange>;
}
