import type { Pool, PoolClient } from "pg";
import type { WorkspaceRole } from "../../domain/entities/workspace";
import { lockUsers } from "./lock-users";

/** Until the commit, nobody removes or demotes this person, and the workspace is not deleted. */
export async function lockMembership(
  client: PoolClient,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  await lockUsers(client, [userId]);
  await client.query("SELECT 1 FROM workspaces WHERE id = $1 FOR KEY SHARE", [workspaceId]);
  // A statement of its own, to read what the change that it waited for left.
  return findRole(client, workspaceId, userId);
}

export async function findRole(
  db: Pool | PoolClient,
  workspaceId: string,
  userId: string,
): Promise<WorkspaceRole | null> {
  const { rows } = await db.query<{ role: WorkspaceRole }>(
    "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
    [workspaceId, userId],
  );
  return rows[0]?.role ?? null;
}
