import type { Pool, PoolClient } from "pg";
import {
  PERSONAL_WORKSPACE,
  type AccessChange,
  type LostAccess,
} from "../../domain/entities/workspace";
import { limitLinks } from "./diagram-access";

/** Creates the ones that are missing. It waits for another call that is creating the same one. */
export async function insertPersonalWorkspaces(
  db: Pool | PoolClient,
  ownerIds: string[],
): Promise<void> {
  const { name, description, color, icon } = PERSONAL_WORKSPACE;
  await db.query(
    `WITH created AS (
       INSERT INTO workspaces (name, description, color, icon, owner_id, is_personal)
       SELECT $2, $3, $4, $5, owner_id, true FROM unnest($1::uuid[]) AS owner_id
       ON CONFLICT (owner_id) WHERE is_personal DO NOTHING
       RETURNING id, owner_id
     )
     INSERT INTO workspace_members (workspace_id, user_id, role)
     SELECT id, owner_id, 'admin' FROM created`,
    [ownerIds, name, description, color, icon],
  );
}

/**
 * For workspaces that are about to be deleted: each diagram and folder goes to the personal one of
 * its owner. Those of `leavingUserId` stay, to be deleted with that user. Returns who loses access.
 */
export async function moveContentToPersonal(
  client: PoolClient,
  workspaceIds: string[],
  leavingUserId: string | null = null,
): Promise<AccessChange> {
  // Waits for what is being created in them, and stops anything new.
  await client.query("SELECT 1 FROM workspaces WHERE id = ANY($1) FOR UPDATE", [workspaceIds]);
  const { rows: lost } = await client.query<LostAccess>(
    `SELECT m.user_id AS "userId", array_agg(d.id) AS "diagramIds"
     FROM workspace_members m
     JOIN diagrams d ON d.workspace_id = m.workspace_id
     WHERE m.workspace_id = ANY($1) AND m.user_id IS DISTINCT FROM $2::uuid
       AND d.deleted_at IS NULL AND d.owner_id <> m.user_id
       AND NOT EXISTS (SELECT 1 FROM diagram_members dm
                       WHERE dm.diagram_id = d.id AND dm.user_id = m.user_id)
     GROUP BY m.user_id`,
    [workspaceIds, leavingUserId],
  );
  const { rows } = await client.query<{ owner_id: string }>(
    `SELECT owner_id FROM diagrams
     WHERE workspace_id = ANY($1) AND owner_id IS DISTINCT FROM $2::uuid
     UNION
     SELECT owner_id FROM folders
     WHERE workspace_id = ANY($1) AND owner_id IS DISTINCT FROM $2::uuid`,
    [workspaceIds, leavingUserId],
  );
  const ownerIds = rows.map((row) => row.owner_id);
  const moved = ownerIds.length > 0 ? await moveToPersonal(client, workspaceIds, ownerIds) : [];
  return { lost, links: await limitLinks(client, moved) };
}

async function moveToPersonal(client: PoolClient, workspaceIds: string[], ownerIds: string[]) {
  await insertPersonalWorkspaces(client, ownerIds);
  await client.query(
    `UPDATE folders f SET workspace_id = p.id
     FROM workspaces p
     WHERE f.workspace_id = ANY($1) AND f.owner_id = ANY($2)
       AND p.owner_id = f.owner_id AND p.is_personal`,
    [workspaceIds, ownerIds],
  );
  const { rows } = await client.query<{ id: string }>(
    `UPDATE diagrams d
     SET workspace_id = p.id,
         folder_id = (SELECT f.id FROM folders f WHERE f.id = d.folder_id AND f.workspace_id = p.id)
     FROM workspaces p
     WHERE d.workspace_id = ANY($1) AND d.owner_id = ANY($2)
       AND p.owner_id = d.owner_id AND p.is_personal
     RETURNING d.id`,
    [workspaceIds, ownerIds],
  );
  return rows.map((row) => row.id);
}
