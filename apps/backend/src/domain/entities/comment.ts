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
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  replies: CommentReply[];
  likeCount: number;
  likedByMe: boolean;
};

export type CommentReply = {
  id: string;
  threadId: string;
  authorId: string;
  authorName: string;
  /** Set when an agent wrote it with an API key of the author. */
  agentName: string | null;
  body: string;
  createdAt: Date;
};

/**
 * How many open threads wait for an answer: from the person when an agent or somebody else wrote
 * last, and from an agent when the person did.
 */
export type WaitingComments = { person: number; agent: number };
