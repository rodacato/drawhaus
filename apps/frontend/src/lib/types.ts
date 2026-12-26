export type SaveState = "idle" | "pending" | "saving" | "saved" | "error";
export type ConnectionState = "connecting" | "connected" | "disconnected" | "error";
export type PresenceUser = { userId: string; name: string; isGuest?: boolean };
export type PresenceUserWithSelf = PresenceUser & { isSelf?: boolean };
export type CursorInfo = { name: string; x: number; y: number; lastSeen: number };

export type { ExcalidrawApi } from "./excalidraw";

export type ExcalidrawElement = {
  id: string;
  version: number;
  [key: string]: unknown;
};

export type CommentThread = {
  id: string;
  diagramId: string;
  sceneId: string | null;
  elementId: string;
  authorId: string;
  authorName: string;
  body: string;
  resolved: boolean;
  resolvedBy: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
  replies: CommentReply[];
  likeCount: number;
  likedByMe: boolean;
};

export type CommentReply = {
  id: string;
  threadId: string;
  authorId: string;
  authorName: string;
  /** Name of the API key, when an agent of the author wrote it. */
  agentName: string | null;
  body: string;
  createdAt: string;
};
