import type { Pool, PoolClient } from "pg";
import type { DiagramRole } from "../../domain/entities/diagram";
import type { LinkChanges } from "../../domain/entities/workspace";

type AccessRow = {
  is_owner: boolean;
  dm_role: "editor" | "viewer" | null;
  wm_role: "admin" | "editor" | "viewer" | null;
};

export async function findAccessRole(
  db: Pool | PoolClient,
  diagramId: string,
  userId: string,
): Promise<DiagramRole | null> {
  const { rows } = await db.query<AccessRow>(
    `SELECT d.owner_id = $2 AS is_owner, dm.role AS dm_role, wm.role AS wm_role
     FROM diagrams d
     LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = $2
     LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = $2
     WHERE d.id = $1 AND d.deleted_at IS NULL AND (d.owner_id = $2 OR dm.user_id IS NOT NULL OR wm.user_id IS NOT NULL)
     LIMIT 1`,
    [diagramId, userId],
  );
  if (!rows[0]) return null;
  if (rows[0].is_owner) return "owner";
  // Highest privilege wins: diagram_members overrides workspace_members
  if (rows[0].dm_role) return rows[0].dm_role;
  // workspace admin → editor on diagrams (admin is a workspace-level concept)
  if (rows[0].wm_role === "admin" || rows[0].wm_role === "editor") return "editor";
  return "viewer";
}

const LINKS_WITH_ACCESS = `
  SELECT s.id, COALESCE(dm.role, wm.role) AS access
  FROM share_links s
  JOIN diagrams d ON d.id = s.diagram_id AND d.owner_id <> s.created_by
  LEFT JOIN diagram_members dm ON dm.diagram_id = d.id AND dm.user_id = s.created_by
  LEFT JOIN workspace_members wm ON wm.workspace_id = d.workspace_id AND wm.user_id = s.created_by
  WHERE d.id = ANY($1)`;

/** After these boards change hands or place: no link gives more than who made it has now. */
export async function limitLinks(client: PoolClient, diagramIds: string[]): Promise<LinkChanges> {
  const { rows: ended } = await client.query<{ id: string }>(
    `DELETE FROM share_links WHERE id IN
       (SELECT id FROM (${LINKS_WITH_ACCESS}) links WHERE access IS NULL)
     RETURNING id`,
    [diagramIds],
  );
  const { rows: readOnly } = await client.query<{ id: string }>(
    `UPDATE share_links SET role = 'viewer' WHERE role = 'editor' AND id IN
       (SELECT id FROM (${LINKS_WITH_ACCESS}) links WHERE access = 'viewer')
     RETURNING id`,
    [diagramIds],
  );
  return { ended: ended.map((link) => link.id), readOnly: readOnly.map((link) => link.id) };
}
