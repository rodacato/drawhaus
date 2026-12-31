import type { CommentRepository } from "../../domain/ports/comment-repository";
import type { CommentThread, CommentReply, WaitingComments } from "../../domain/entities/comment";
import { pool } from "../db";

type ThreadRow = {
  id: string;
  diagram_id: string;
  scene_id: string | null;
  element_id: string;
  author_id: string;
  author_name: string;
  body: string;
  resolved: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  like_count: string;
  liked_by_me: boolean;
};

type ReplyRow = {
  id: string;
  thread_id: string;
  author_id: string;
  author_name: string;
  agent_name: string | null;
  body: string;
  created_at: string;
};

function threadToDomain(row: ThreadRow, replies: CommentReply[]): CommentThread {
  return {
    id: row.id,
    diagramId: row.diagram_id,
    sceneId: row.scene_id,
    elementId: row.element_id,
    authorId: row.author_id,
    authorName: row.author_name,
    body: row.body,
    resolved: row.resolved,
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at ? new Date(row.resolved_at) : null,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    replies,
    likeCount: Number.parseInt(row.like_count ?? "0", 10),
    likedByMe: row.liked_by_me ?? false,
  };
}

function replyToDomain(row: ReplyRow): CommentReply {
  return {
    id: row.id,
    threadId: row.thread_id,
    authorId: row.author_id,
    authorName: row.author_name,
    agentName: row.agent_name,
    body: row.body,
    createdAt: new Date(row.created_at),
  };
}

const THREAD_SELECT = `
  SELECT ct.id, ct.diagram_id, ct.scene_id, ct.element_id, ct.author_id, u.name AS author_name,
         ct.body, ct.resolved, ct.resolved_by, ct.resolved_at, ct.created_at, ct.updated_at
  FROM comment_threads ct
  JOIN users u ON u.id = ct.author_id`;

const REPLY_SELECT = `
  SELECT cr.id, cr.thread_id, cr.author_id, u.name AS author_name, cr.agent_name, cr.body, cr.created_at
  FROM comment_replies cr
  JOIN users u ON u.id = cr.author_id`;

type LikeRow = { thread_id: string; like_count: string; liked_by_me: boolean };

export class PgCommentRepository implements CommentRepository {
  private async loadLikes(
    threadIds: string[],
    currentUserId?: string,
  ): Promise<Map<string, { count: number; likedByMe: boolean }>> {
    if (threadIds.length === 0) return new Map();
    const { rows } = await pool.query<LikeRow>(
      `SELECT cr.thread_id,
              count(*)::text AS like_count,
              bool_or(cr.user_id = $2) AS liked_by_me
       FROM comment_reactions cr
       WHERE cr.thread_id = ANY($1)
       GROUP BY cr.thread_id`,
      [threadIds, currentUserId ?? "00000000-0000-0000-0000-000000000000"],
    );
    const map = new Map<string, { count: number; likedByMe: boolean }>();
    for (const row of rows) {
      map.set(row.thread_id, {
        count: Number.parseInt(row.like_count, 10),
        likedByMe: row.liked_by_me,
      });
    }
    return map;
  }

  async findByDiagram(
    diagramId: string,
    sceneId?: string | null,
    currentUserId?: string,
  ): Promise<CommentThread[]> {
    const { rows: threadRows } = sceneId
      ? await pool.query<ThreadRow>(
          `${THREAD_SELECT} WHERE ct.diagram_id = $1 AND (ct.scene_id = $2 OR ct.scene_id IS NULL) ORDER BY ct.created_at`,
          [diagramId, sceneId],
        )
      : await pool.query<ThreadRow>(
          `${THREAD_SELECT} WHERE ct.diagram_id = $1 ORDER BY ct.created_at`,
          [diagramId],
        );
    if (threadRows.length === 0) return [];

    const threadIds = threadRows.map((t) => t.id);
    const [{ rows: replyRows }, likes] = await Promise.all([
      pool.query<ReplyRow>(`${REPLY_SELECT} WHERE cr.thread_id = ANY($1) ORDER BY cr.created_at`, [
        threadIds,
      ]),
      this.loadLikes(threadIds, currentUserId),
    ]);

    const repliesByThread = new Map<string, CommentReply[]>();
    for (const row of replyRows) {
      const list = repliesByThread.get(row.thread_id) ?? [];
      list.push(replyToDomain(row));
      repliesByThread.set(row.thread_id, list);
    }

    return threadRows.map((row) => {
      const like = likes.get(row.id);
      return threadToDomain(
        { ...row, like_count: String(like?.count ?? 0), liked_by_me: like?.likedByMe ?? false },
        repliesByThread.get(row.id) ?? [],
      );
    });
  }

  async countWaiting(diagramIds: string[], userId: string): Promise<Map<string, WaitingComments>> {
    const { rows } = await pool.query<{ diagram_id: string } & WaitingComments>(
      `SELECT diagram_id,
              count(*) FILTER (WHERE NOT by_person)::int AS person,
              count(*) FILTER (WHERE by_person)::int AS agent
       FROM (
         SELECT ct.diagram_id,
                COALESCE(last.author_id, ct.author_id) = $2 AND last.agent_name IS NULL AS by_person
         FROM comment_threads ct
         LEFT JOIN LATERAL (
           SELECT author_id, agent_name FROM comment_replies
           WHERE thread_id = ct.id ORDER BY created_at DESC LIMIT 1
         ) last ON true
         WHERE ct.diagram_id = ANY($1::uuid[]) AND NOT ct.resolved
       ) threads
       GROUP BY diagram_id`,
      [diagramIds, userId],
    );
    return new Map(rows.map(({ diagram_id, person, agent }) => [diagram_id, { person, agent }]));
  }

  async findThreadById(id: string, currentUserId?: string): Promise<CommentThread | null> {
    const { rows: threadRows } = await pool.query<ThreadRow>(
      `${THREAD_SELECT} WHERE ct.id = $1 LIMIT 1`,
      [id],
    );
    if (!threadRows[0]) return null;

    const [{ rows: replyRows }, likes] = await Promise.all([
      pool.query<ReplyRow>(`${REPLY_SELECT} WHERE cr.thread_id = $1 ORDER BY cr.created_at`, [id]),
      this.loadLikes([id], currentUserId),
    ]);

    const like = likes.get(id);
    return threadToDomain(
      {
        ...threadRows[0],
        like_count: String(like?.count ?? 0),
        liked_by_me: like?.likedByMe ?? false,
      },
      replyRows.map(replyToDomain),
    );
  }

  async createThread(data: {
    diagramId: string;
    sceneId?: string | null;
    elementId: string;
    authorId: string;
    body: string;
  }): Promise<CommentThread> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO comment_threads (diagram_id, scene_id, element_id, author_id, body)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [data.diagramId, data.sceneId ?? null, data.elementId, data.authorId, data.body],
    );
    return (await this.findThreadById(rows[0].id))!;
  }

  async addReply(data: {
    threadId: string;
    authorId: string;
    body: string;
    agentName?: string;
  }): Promise<CommentReply> {
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO comment_replies (thread_id, author_id, body, agent_name)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [data.threadId, data.authorId, data.body, data.agentName ?? null],
    );
    // Fetch with author name
    const { rows: full } = await pool.query<ReplyRow>(`${REPLY_SELECT} WHERE cr.id = $1`, [
      rows[0].id,
    ]);
    return replyToDomain(full[0]);
  }

  async resolveThread(id: string, userId: string): Promise<CommentThread | null> {
    const { rowCount } = await pool.query(
      `UPDATE comment_threads SET resolved = true, resolved_by = $1, resolved_at = now(), updated_at = now() WHERE id = $2`,
      [userId, id],
    );
    if (rowCount === 0) return null;
    return this.findThreadById(id);
  }

  async unresolveThread(id: string): Promise<CommentThread | null> {
    const { rowCount } = await pool.query(
      `UPDATE comment_threads SET resolved = false, resolved_by = NULL, resolved_at = NULL, updated_at = now() WHERE id = $1`,
      [id],
    );
    if (rowCount === 0) return null;
    return this.findThreadById(id);
  }

  async deleteThread(id: string): Promise<void> {
    await pool.query("DELETE FROM comment_threads WHERE id = $1", [id]);
  }

  async deleteReply(id: string): Promise<void> {
    await pool.query("DELETE FROM comment_replies WHERE id = $1", [id]);
  }

  async toggleLike(threadId: string, userId: string): Promise<boolean> {
    const { rows } = await pool.query<{ exists: boolean }>(
      `SELECT EXISTS(SELECT 1 FROM comment_reactions WHERE thread_id = $1 AND user_id = $2)`,
      [threadId, userId],
    );
    if (rows[0].exists) {
      await pool.query("DELETE FROM comment_reactions WHERE thread_id = $1 AND user_id = $2", [
        threadId,
        userId,
      ]);
      return false;
    } else {
      await pool.query("INSERT INTO comment_reactions (thread_id, user_id) VALUES ($1, $2)", [
        threadId,
        userId,
      ]);
      return true;
    }
  }
}
