import type { CommentReply, CommentThread } from "../entities/comment";
import type { DiagramSnapshot } from "../entities/diagram-snapshot";

/** A change of some elements, for a board that has work of its own on the others. */
export type SceneEdit = {
  baseRevision: number;
  /** By element id. `from` is the version that the patch was computed on. */
  patches: Record<string, { from: number; patch: Record<string, unknown> }>;
  removedIds: string[];
  addedIds: string[];
};

export type SceneReplaced = {
  diagramId: string;
  sceneId: string;
  revision: number;
  elements: unknown[];
  appState: Record<string, unknown>;
  /** The latest writes, oldest first, when each one only changed a part of the scene. */
  edits?: SceneEdit[];
};

/** A save that was merged, not replaced: a board merges it too, and keeps its unsaved work. */
export type SceneMerged = {
  diagramId: string;
  sceneId: string;
  savedBy: string;
  revision?: number;
  elements: unknown[];
};

export type TitleChanged = {
  diagramId: string;
  title: string;
};

export type SnapshotRestored = {
  diagramId: string;
  snapshotId: string;
  restoredBy: { userId: string; userName: string };
  scene: {
    sceneId: string;
    revision: number | null;
    elements: unknown[];
    appState: Record<string, unknown>;
  } | null;
};

export type SnapshotCreated = {
  diagramId: string;
  snapshot: DiagramSnapshot;
};

export type CommentChanged =
  | { kind: "created"; diagramId: string; thread: CommentThread }
  | { kind: "replied"; diagramId: string; threadId: string; reply: CommentReply }
  | { kind: "resolved"; diagramId: string; thread: CommentThread }
  | { kind: "deleted"; diagramId: string; threadId: string };

/** Emitted only after the credential is gone, so a socket reconnecting in reply is refused. */
export type AccessRevoked =
  | { kind: "session"; sessionToken: string }
  | { kind: "user-sessions"; userId: string }
  | { kind: "user-access"; userId: string }
  /** These diagrams, for this user. The user keeps the others, and what a share link gives. */
  | { kind: "diagram-access"; userId: string; diagramIds: string[] }
  | { kind: "share-link"; shareToken: string }
  /** The link still works, but gives less than when its guests joined. */
  | { kind: "share-link-role"; shareToken: string }
  | { kind: "diagram"; diagramId: string };

export type RoleChanged = { userId: string; isAdmin: boolean };

/**
 * Tells the boards that have a diagram open about a write that did not come from their room,
 * so they stop editing a scene the server has already replaced (ADR-027), and closes the sockets
 * a revoked credential admitted (ADR-032).
 */
export interface RealtimeNotifier {
  sceneReplaced(event: SceneReplaced): void;
  sceneMerged(event: SceneMerged): void;
  titleChanged(event: TitleChanged): void;
  snapshotRestored(event: SnapshotRestored): void;
  snapshotCreated(event: SnapshotCreated): void;
  commentChanged(event: CommentChanged): void;
  /** The open boards of that user follow the new role without a new connection. */
  roleChanged(event: RoleChanged): void;
  accessRevoked(event: AccessRevoked): void;
}
