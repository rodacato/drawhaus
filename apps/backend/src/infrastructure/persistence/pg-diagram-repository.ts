import type { ContentUpdate, DiagramRepository } from "../../domain/ports/diagram-repository";
import type {
  Diagram,
  DiagramOutline,
  DiagramRole,
  SeenDiagram,
  TrashedDiagram,
} from "../../domain/entities/diagram";
import type { AccessChange, LostAccess } from "../../domain/entities/workspace";
import type { PoolClient } from "pg";
import { ConflictError, ForbiddenError, NotFoundError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { findAccessRole, limitLinks } from "./diagram-access";
import { lockMembership } from "./lock-membership";
import { lockUsers } from "./lock-users";

type DiagramRow = {
  id: string;
  owner_id: string;
  workspace_id: string | null;
  folder_id: string | null;
  title: string;
  elements: unknown[];
  app_state: Record<string, unknown>;
  thumbnail: string | null;
  created_via: string;
  created_at: string;
  updated_at: string;
};

const COLS =
  "id, owner_id, workspace_id, folder_id, title, elements, app_state, thumbnail, created_via, created_at, updated_at";

function toDomain(row: DiagramRow): Diagram {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    folderId: row.folder_id,
    title: row.title,
    elements: row.elements,
    appState: row.app_state,
    thumbnail: row.thumbnail,
    createdVia: row.created_via ?? "ui",
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

/** Whether the folder in that parameter is in the workspace of the diagram `d`, or is null. */
const folderFits = (param: string) =>
  `(${param}::uuid IS NULL OR EXISTS (SELECT 1 FROM folders f WHERE f.id = ${param}::uuid
     AND f.workspace_id IS NOT DISTINCT FROM d.workspace_id))`;

type SeenRow = DiagramRow & { starred: boolean };

function seenToDomain(row: SeenRow): SeenDiagram {
  return { ...toDomain(row), starred: row.starred };
}

type TrashedRow = DiagramRow & { deleted_at: string };

function trashedToDomain(row: TrashedRow): TrashedDiagram {
  return { ...toDomain(row), deletedAt: new Date(row.deleted_at) };
}

/** Without case, accents or line breaks: the editor breaks a long label in lines. */
const plain = (sql: string) =>
  String.raw`regexp_replace(regexp_replace(lower(normalize(${sql}, NFD)), '[\u0300-\u036f]', '', 'g'), '\s+', ' ', 'g')`;

/** Whether an expression has the second parameter of the query in it, taken literally. */
const contains = (sql: string) => `strpos(${plain(sql)}, ${plain("$2")}) > 0`;

/**
 * When the diagram `d` changed. A save from the editor only touches the scene, and a scene that
 * nobody saved yet only says when the diagram was opened.
 */
const CHANGED_AT = `GREATEST(d.updated_at, (
  SELECT max(drawn.updated_at) FROM scenes drawn
  WHERE drawn.diagram_id = d.id AND drawn.updated_at > drawn.created_at
))`;

/** Those of the diagram `d`. To order by its date, name `updated_at` without the `d`. */
const D_COLS = COLS.split(", ")
  .map((c) => (c === "updated_at" ? `${CHANGED_AT} AS updated_at` : `d.${c}`))
  .join(", ");

/** Whether the person in that parameter of the query starred the diagram `d`. */
const starredBy = (param: string) =>
  `EXISTS (SELECT 1 FROM diagram_stars st WHERE st.diagram_id = d.id AND st.user_id = ${param}) AS starred`;

/** Null elements/appState keep the stored value; a missing scene is seeded from the diagram row. */
async function writeFirstScene(
  client: PoolClient,
  diagramId: string,
  elements: string | null,
  appState: string | null,
): Promise<string> {
  const { rows: updated } = await client.query<{ id: string }>(
    `UPDATE scenes
     SET elements = COALESCE($2::jsonb, elements), app_state = COALESCE($3::jsonb, app_state),
         revision = revision + 1, updated_at = now()
     WHERE id = (SELECT id FROM scenes WHERE diagram_id = $1 ORDER BY sort_order, created_at LIMIT 1)
     RETURNING id`,
    [diagramId, elements, appState],
  );
  if (updated[0]) return updated[0].id;

  const { rows: created } = await client.query<{ id: string }>(
    `INSERT INTO scenes (diagram_id, name, sort_order, elements, app_state)
     SELECT id, 'Scene 1', 0, COALESCE($2::jsonb, elements), COALESCE($3::jsonb, app_state)
     FROM diagrams WHERE id = $1
     RETURNING id`,
    [diagramId, elements, appState],
  );
  return created[0].id;
}

/** The scene stays locked until the end of the transaction, so no edit lands in between. */
async function lockElements(
  client: PoolClient,
  diagramId: string,
): Promise<[elements: unknown[], revision: number | null]> {
  const { rows } = await client.query<{ elements: unknown[]; revision: number }>(
    "SELECT elements, revision FROM scenes WHERE diagram_id = $1 ORDER BY sort_order, created_at LIMIT 1 FOR UPDATE",
    [diagramId],
  );
  if (rows[0]) return [rows[0].elements, rows[0].revision];
  const { rows: seeds } = await client.query<{ elements: unknown[] }>(
    "SELECT elements FROM diagrams WHERE id = $1",
    [diagramId],
  );
  return [seeds[0].elements, null];
}

async function snapshotContent(client: PoolClient, diagramId: string, userId: string) {
  await lockElements(client, diagramId);
  await client.query(
    `INSERT INTO diagram_snapshots (diagram_id, created_by, trigger, elements, app_state)
     SELECT d.id, $2, 'manual', COALESCE(s.elements, d.elements), COALESCE(s.app_state, d.app_state)
     FROM diagrams d
     LEFT JOIN LATERAL (
       SELECT elements, app_state FROM scenes WHERE diagram_id = d.id
       ORDER BY sort_order, created_at LIMIT 1
     ) s ON true
     WHERE d.id = $1 AND COALESCE(s.elements, d.elements) <> '[]'::jsonb`,
    [diagramId, userId],
  );
}

export class PgDiagramRepository implements DiagramRepository {
  async findById(id: string): Promise<Diagram | null> {
    const { rows } = await pool.query<DiagramRow>(
      `SELECT ${D_COLS} FROM diagrams d WHERE d.id = $1 AND d.deleted_at IS NULL LIMIT 1`,
      [id],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByUser(
    userId: string,
    folderId?: string | null,
    workspaceId?: string,
  ): Promise<SeenDiagram[]> {
    // Workspace-scoped query
    if (workspaceId) {
      const conditions = [
        `d.deleted_at IS NULL`,
        `d.workspace_id = $1`,
        `(d.owner_id = $2 OR dm.user_id = $2 OR wm.user_id IS NOT NULL)`,
      ];
      const params: unknown[] = [workspaceId, userId];

      if (folderId !== undefined) {
        if (folderId === null) {
          conditions.push(`d.folder_id IS NULL`);
        } else {
          params.push(folderId);
          conditions.push(`d.folder_id = $${params.length}`);
        }
      }

      const { rows } = await pool.query<SeenRow>(
        `SELECT DISTINCT ${D_COLS}, ${starredBy("$2")}
         FROM diagrams d
         LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $2
         LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $2
         WHERE ${conditions.join(" AND ")}
         ORDER BY updated_at DESC`,
        params,
      );
      return rows.map(seenToDomain);
    }

    // Legacy: user-scoped query (personal diagrams or all)
    if (folderId !== undefined) {
      const folderCondition = folderId === null ? "d.folder_id IS NULL" : "d.folder_id = $2";
      const params = folderId === null ? [userId] : [userId, folderId];
      const { rows } = await pool.query<SeenRow>(
        `SELECT DISTINCT ${D_COLS}, ${starredBy("$1")}
         FROM diagrams d
         LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $1
         LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $1
         WHERE (d.owner_id = $1 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL) AND ${folderCondition}
           AND d.deleted_at IS NULL
         ORDER BY updated_at DESC`,
        params,
      );
      return rows.map(seenToDomain);
    }

    const { rows } = await pool.query<SeenRow>(
      `SELECT DISTINCT ${D_COLS}, ${starredBy("$1")}
       FROM diagrams d
       LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $1
       LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $1
       WHERE (d.owner_id = $1 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
         AND d.deleted_at IS NULL
       ORDER BY updated_at DESC`,
      [userId],
    );
    return rows.map(seenToDomain);
  }

  async findAccessRole(diagramId: string, userId: string): Promise<DiagramRole | null> {
    return findAccessRole(pool, diagramId, userId);
  }

  async create(data: {
    title: string;
    ownerId: string;
    workspaceId?: string | null;
    folderId?: string | null;
    elements?: unknown[];
    appState?: Record<string, unknown>;
    thumbnail?: string | null;
    createdVia?: string;
  }): Promise<Diagram> {
    const folderId = data.folderId ?? null;
    const workspaceId = data.workspaceId ?? null;
    const createdVia = data.createdVia ?? "ui";
    return withTransaction(async (client) => {
      if (workspaceId && !(await lockMembership(client, workspaceId, data.ownerId))) {
        throw new ForbiddenError();
      }
      const { rows } = await client.query<DiagramRow>(
        `INSERT INTO diagrams (owner_id, workspace_id, folder_id, title, elements, app_state, thumbnail, created_via)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLS}`,
        [
          data.ownerId,
          workspaceId,
          folderId,
          data.title,
          JSON.stringify(data.elements ?? []),
          JSON.stringify(data.appState ?? {}),
          data.thumbnail ?? null,
          createdVia,
        ],
      );
      return toDomain(rows[0]);
    });
  }

  async update(
    id: string,
    data: ContentUpdate,
    options: { snapshotBy?: string } = {},
  ): Promise<Diagram | null> {
    return this.write(id, data, options).catch((error: { constraint?: string }) => {
      if (error.constraint === "diagrams_folder_id_fkey") throw new NotFoundError("Folder");
      throw error;
    });
  }

  private async write(
    id: string,
    data: ContentUpdate,
    { snapshotBy }: { snapshotBy?: string },
  ): Promise<Diagram | null> {
    const moves = data.folderId !== undefined;
    const folderId = data.folderId ?? null;
    if (data.elements === undefined && data.appState === undefined) {
      const { rows } = await pool.query<DiagramRow>(
        `UPDATE diagrams d
         SET title = COALESCE($1, title),
             folder_id = CASE WHEN $3::boolean THEN $4::uuid ELSE folder_id END,
             updated_at = CASE WHEN $5::boolean THEN updated_at ELSE now() END
         WHERE id = $2 AND deleted_at IS NULL AND ${folderFits("$4")} RETURNING ${D_COLS}`,
        [data.title ?? null, id, moves, folderId, moves && data.title === undefined],
      );
      if (!rows[0] && folderId) throw new NotFoundError("Folder");
      return rows[0] ? toDomain(rows[0]) : null;
    }

    const appState = data.appState === undefined ? null : JSON.stringify(data.appState);

    return withTransaction(async (client) => {
      const locked = await client.query(
        "SELECT 1 FROM diagrams WHERE id = $1 AND deleted_at IS NULL FOR NO KEY UPDATE",
        [id],
      );
      if (locked.rowCount === 0) return null;

      const next =
        typeof data.elements === "function"
          ? data.elements(...(await lockElements(client, id)))
          : data.elements;
      const elements = next === undefined ? null : JSON.stringify(next);
      if (snapshotBy) await snapshotContent(client, id, snapshotBy);
      const sceneId = await writeFirstScene(client, id, elements, appState);
      const { rows } = await client.query<DiagramRow>(
        `UPDATE diagrams d
         SET title = COALESCE($2, d.title), elements = s.elements, app_state = s.app_state,
             folder_id = CASE WHEN $4::boolean THEN $5::uuid ELSE d.folder_id END,
             updated_at = now()
         FROM scenes s
         WHERE d.id = $1 AND s.id = $3 AND ${folderFits("$5")}
         RETURNING ${D_COLS}`,
        [id, data.title ?? null, sceneId, moves, folderId],
      );
      if (!rows[0]) throw new NotFoundError("Folder");
      return toDomain(rows[0]);
    });
  }

  async listOutlines(workspaceId: string): Promise<DiagramOutline[]> {
    const { rows } = await pool.query<
      Pick<DiagramRow, "id" | "title" | "folder_id" | "updated_at">
    >(
      `SELECT d.id, d.title, d.folder_id, ${CHANGED_AT} AS updated_at FROM diagrams d
       WHERE d.workspace_id = $1 AND d.deleted_at IS NULL ORDER BY updated_at DESC`,
      [workspaceId],
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.title,
      folderId: row.folder_id,
      updatedAt: new Date(row.updated_at),
    }));
  }

  async moveTo(id: string, folderId: string | null): Promise<void> {
    await pool.query("UPDATE diagrams SET folder_id = $1 WHERE id = $2", [folderId, id]);
  }

  async moveToWorkspace(id: string, ownerId: string, workspaceId: string): Promise<AccessChange> {
    return withTransaction(async (client) => {
      // The workspace goes before the diagram, as when a workspace is deleted or a member removed.
      await client.query("SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE", [workspaceId]);
      const { rowCount } = await client.query(
        `SELECT 1 FROM diagrams d
         WHERE d.id = $1 AND d.owner_id = $2 AND d.deleted_at IS NULL
           AND EXISTS (SELECT 1 FROM workspace_members m
                       WHERE m.workspace_id = $3 AND m.user_id = $2)
         FOR UPDATE OF d`,
        [id, ownerId, workspaceId],
      );
      if (!rowCount) throw new ConflictError("The diagram changed. Try again.");
      const { rows: lost } = await client.query<LostAccess>(
        `SELECT m.user_id AS "userId", array_agg(d.id) AS "diagramIds"
         FROM diagrams d
         JOIN workspace_members m ON m.workspace_id = d.workspace_id AND m.user_id <> d.owner_id
         LEFT JOIN workspace_members n ON n.workspace_id = $2 AND n.user_id = m.user_id
         WHERE d.id = $1 AND (n.role IS NULL OR (n.role = 'viewer' AND m.role <> 'viewer'))
           AND NOT EXISTS (SELECT 1 FROM diagram_members dm
                           WHERE dm.diagram_id = d.id AND dm.user_id = m.user_id)
         GROUP BY m.user_id`,
        [id, workspaceId],
      );
      await client.query("UPDATE diagrams SET workspace_id = $1, folder_id = NULL WHERE id = $2", [
        workspaceId,
        id,
      ]);
      return { lost, links: await limitLinks(client, [id]) };
    });
  }

  async search(
    userId: string,
    query: string,
    workspaceId?: string,
    folderId?: string | null,
  ): Promise<SeenDiagram[]> {
    const { rows } = await pool.query<SeenRow>(
      `SELECT ${D_COLS}, ${starredBy("$1")}
       FROM diagrams d
       LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $1
       LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $1
       CROSS JOIN LATERAL (SELECT ${contains("d.title")} AS in_title) found
       WHERE (d.owner_id = $1 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
         AND d.deleted_at IS NULL
         AND ($3::uuid IS NULL OR d.workspace_id = $3)
         AND ($4::uuid IS NULL OR d.folder_id = $4)
         AND (NOT $5::boolean OR d.folder_id IS NULL)
         AND (found.in_title OR EXISTS (
           SELECT 1
           FROM (
             SELECT s.elements FROM scenes s WHERE s.diagram_id = d.id
             UNION ALL
             SELECT d.elements WHERE NOT EXISTS (SELECT 1 FROM scenes s WHERE s.diagram_id = d.id)
           ) board, jsonb_array_elements(board.elements) el
           WHERE el->>'isDeleted' IS DISTINCT FROM 'true'
             AND ${contains("COALESCE(el->>'originalText', el->>'text', el->>'name', '')")}
         ))
       ORDER BY found.in_title DESC, updated_at DESC LIMIT 50`,
      [userId, query, workspaceId ?? null, folderId ?? null, folderId === null],
    );
    return rows.map(seenToDomain);
  }

  async updateThumbnail(id: string, thumbnail: string): Promise<void> {
    await pool.query("UPDATE diagrams SET thumbnail = $1 WHERE id = $2", [thumbnail, id]);
  }

  async replaceThumbnail(id: string, previous: string | null, next: string | null): Promise<void> {
    await pool.query(
      "UPDATE diagrams SET thumbnail = $1 WHERE id = $2 AND thumbnail IS NOT DISTINCT FROM $3",
      [next, id, previous],
    );
  }

  async delete(id: string): Promise<void> {
    await pool.query("DELETE FROM diagrams WHERE id = $1", [id]);
  }

  async trash(id: string): Promise<void> {
    await pool.query("UPDATE diagrams SET deleted_at = now() WHERE id = $1", [id]);
  }

  async restore(id: string): Promise<void> {
    await pool.query("UPDATE diagrams SET deleted_at = NULL WHERE id = $1", [id]);
  }

  async deleteTrashed(id: string): Promise<boolean> {
    const { rowCount } = await pool.query(
      "DELETE FROM diagrams WHERE id = $1 AND deleted_at IS NOT NULL",
      [id],
    );
    return rowCount === 1;
  }

  async findTrashed(id: string): Promise<TrashedDiagram | null> {
    const { rows } = await pool.query<TrashedRow>(
      `SELECT ${COLS}, deleted_at FROM diagrams WHERE id = $1 AND deleted_at IS NOT NULL`,
      [id],
    );
    return rows[0] ? trashedToDomain(rows[0]) : null;
  }

  async listTrashed(userId: string): Promise<TrashedDiagram[]> {
    const { rows } = await pool.query<TrashedRow>(
      `SELECT ${D_COLS}, d.deleted_at
       FROM diagrams d
       LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $1
       WHERE d.deleted_at IS NOT NULL AND (d.owner_id = $1 OR wm.role = 'admin')
       ORDER BY d.deleted_at DESC`,
      [userId],
    );
    return rows.map(trashedToDomain);
  }

  async deleteTrashedBefore(date: Date): Promise<number> {
    const { rowCount } = await pool.query("DELETE FROM diagrams WHERE deleted_at < $1", [date]);
    return rowCount ?? 0;
  }

  async setStar(id: string, userId: string, starred: boolean): Promise<void> {
    await withTransaction(async (client) => {
      await client.query(
        starred
          ? "INSERT INTO diagram_stars (diagram_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING"
          : "DELETE FROM diagram_stars WHERE diagram_id = $1 AND user_id = $2",
        [id, userId],
      );
      // The previous version only knows this column: a rollback keeps the stars of the owner.
      await client.query("UPDATE diagrams SET starred = $3 WHERE id = $1 AND owner_id = $2", [
        id,
        userId,
        starred,
      ]);
    });
  }

  async isStarred(id: string, userId: string): Promise<boolean> {
    const { rowCount } = await pool.query(
      "SELECT 1 FROM diagram_stars WHERE diagram_id = $1 AND user_id = $2",
      [id, userId],
    );
    return rowCount === 1;
  }

  async transferBulkOwnership(
    diagramIds: string[],
    ownerId: string,
    newOwnerId: string,
  ): Promise<AccessChange> {
    const ids = [...new Set(diagramIds)];
    return withTransaction(async (client) => {
      await lockUsers(client, [newOwnerId]);
      await client.query(
        `SELECT 1 FROM workspaces WHERE id IN (SELECT workspace_id FROM diagrams WHERE id = ANY($1))
         ORDER BY id FOR KEY SHARE`,
        [ids],
      );
      const { rowCount } = await client.query(
        `UPDATE diagrams d SET owner_id = $3, updated_at = now()
         WHERE d.id = ANY($1) AND d.owner_id = $2
           AND (d.workspace_id IS NULL
                OR EXISTS (SELECT 1 FROM workspace_members m
                           WHERE m.workspace_id = d.workspace_id AND m.user_id = $3))`,
        [ids, ownerId, newOwnerId],
      );
      if (rowCount !== ids.length) throw new ConflictError("The diagrams changed. Try again.");
      const { rows } = await client.query<{ id: string }>(
        `SELECT d.id FROM diagrams d
         LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $2
         LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $2
         WHERE d.id = ANY($1) AND d.deleted_at IS NULL AND COALESCE(dm.role, wm.role, 'viewer') = 'viewer'`,
        [ids, ownerId],
      );
      const lost =
        rows.length > 0 ? [{ userId: ownerId, diagramIds: rows.map((row) => row.id) }] : [];
      return { lost, links: await limitLinks(client, ids) };
    });
  }
}
