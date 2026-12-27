import type { ContentUpdate, DiagramRepository } from "../../domain/ports/diagram-repository";
import type {
  Diagram,
  DiagramRole,
  SeenDiagram,
  TrashedDiagram,
} from "../../domain/entities/diagram";
import type { PoolClient } from "pg";
import { pool, withTransaction } from "../db";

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

type AccessRow = {
  owner_id: string;
  dm_role: "editor" | "viewer" | null;
  wm_role: "admin" | "editor" | "viewer" | null;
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

/** d.col alias helper */
const D_COLS = COLS.split(", ")
  .map((c) => `d.${c}`)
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
      `SELECT ${COLS} FROM diagrams WHERE id = $1 AND deleted_at IS NULL LIMIT 1`,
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
         ORDER BY d.updated_at DESC`,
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
         ORDER BY d.updated_at DESC`,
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
       ORDER BY d.updated_at DESC`,
      [userId],
    );
    return rows.map(seenToDomain);
  }

  async findAccessRole(diagramId: string, userId: string): Promise<DiagramRole | null> {
    const { rows } = await pool.query<AccessRow>(
      `SELECT d.owner_id, dm.role AS dm_role, wm.role AS wm_role
       FROM diagrams d
       LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $2
       LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $2
       WHERE d.id = $1 AND d.deleted_at IS NULL AND (d.owner_id = $2 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
       LIMIT 1`,
      [diagramId, userId],
    );
    if (!rows[0]) return null;
    if (rows[0].owner_id === userId) return "owner";
    // Highest privilege wins: diagram_members overrides workspace_members
    if (rows[0].dm_role) return rows[0].dm_role;
    // workspace admin → editor on diagrams (admin is a workspace-level concept)
    if (rows[0].wm_role === "admin" || rows[0].wm_role === "editor") return "editor";
    return "viewer";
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
    const { rows } = await pool.query<DiagramRow>(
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
  }

  async update(
    id: string,
    data: ContentUpdate,
    { snapshotBy }: { snapshotBy?: string } = {},
  ): Promise<Diagram | null> {
    if (data.elements === undefined && data.appState === undefined) {
      const { rows } = await pool.query<DiagramRow>(
        `UPDATE diagrams SET title = COALESCE($1, title), updated_at = now()
         WHERE id = $2 AND deleted_at IS NULL RETURNING ${COLS}`,
        [data.title ?? null, id],
      );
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
             updated_at = now()
         FROM scenes s
         WHERE d.id = $1 AND s.id = $3
         RETURNING ${D_COLS}`,
        [id, data.title ?? null, sceneId],
      );
      return toDomain(rows[0]);
    });
  }

  async moveTo(id: string, folderId: string | null): Promise<void> {
    await pool.query("UPDATE diagrams SET folder_id = $1 WHERE id = $2", [folderId, id]);
  }

  async moveToWorkspace(id: string, workspaceId: string | null): Promise<void> {
    await pool.query("UPDATE diagrams SET workspace_id = $1, folder_id = NULL WHERE id = $2", [
      workspaceId,
      id,
    ]);
  }

  async search(userId: string, query: string, workspaceId?: string): Promise<SeenDiagram[]> {
    const { rows } = await pool.query<SeenRow>(
      `SELECT ${D_COLS}, ${starredBy("$1")}
       FROM diagrams d
       LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $1
       LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $1
       CROSS JOIN LATERAL (SELECT ${contains("d.title")} AS in_title) found
       WHERE (d.owner_id = $1 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
         AND d.deleted_at IS NULL
         AND ($3::uuid IS NULL OR d.workspace_id = $3)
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
       ORDER BY found.in_title DESC, d.updated_at DESC LIMIT 50`,
      [userId, query, workspaceId ?? null],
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

  async transferBulkOwnership(diagramIds: string[], newOwnerId: string): Promise<void> {
    if (diagramIds.length === 0) return;
    await pool.query(`UPDATE diagrams SET owner_id = $1, updated_at = now() WHERE id = ANY($2)`, [
      newOwnerId,
      diagramIds,
    ]);
  }

  async findByOwnerInWorkspace(ownerId: string, workspaceId: string): Promise<Diagram[]> {
    const { rows } = await pool.query<DiagramRow>(
      `SELECT ${COLS} FROM diagrams WHERE owner_id = $1 AND workspace_id = $2 ORDER BY updated_at DESC`,
      [ownerId, workspaceId],
    );
    return rows.map(toDomain);
  }
}
