import type { WorkspaceInvitationRepository } from "../../domain/ports/workspace-invitation-repository";
import type { WorkspaceInvitation } from "../../domain/entities/workspace-invitation";
import { ROLE_RANK, type WorkspaceRole } from "../../domain/entities/workspace";
import { ForbiddenError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { findRole, lockMembership } from "./lock-membership";
import { lockUsers } from "./lock-users";

type WorkspaceInvitationRow = {
  id: string;
  workspace_id: string;
  email: string;
  role: WorkspaceRole;
  token: string;
  invited_by: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
};

function toDomain(row: WorkspaceInvitationRow): WorkspaceInvitation {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    email: row.email,
    role: row.role,
    token: row.token,
    invitedBy: row.invited_by,
    expiresAt: new Date(row.expires_at),
    usedAt: row.used_at ? new Date(row.used_at) : null,
    createdAt: new Date(row.created_at),
  };
}

const COLUMNS = "id, workspace_id, email, role, token, invited_by, expires_at, used_at, created_at";

export class PgWorkspaceInvitationRepository implements WorkspaceInvitationRepository {
  async create(data: {
    workspaceId: string;
    email: string;
    role: WorkspaceRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<WorkspaceInvitation> {
    return withTransaction(async (client) => {
      if ((await lockMembership(client, data.workspaceId, data.invitedBy)) !== "admin") {
        throw new ForbiddenError();
      }
      const { rows } = await client.query<WorkspaceInvitationRow>(
        `INSERT INTO workspace_invitations (workspace_id, email, role, token, invited_by, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${COLUMNS}`,
        [
          data.workspaceId,
          data.email,
          data.role,
          data.token,
          data.invitedBy,
          data.expiresAt.toISOString(),
        ],
      );
      return toDomain(rows[0]);
    });
  }

  async findByToken(token: string): Promise<WorkspaceInvitation | null> {
    const { rows } = await pool.query<WorkspaceInvitationRow>(
      `SELECT ${COLUMNS} FROM workspace_invitations WHERE token = $1 LIMIT 1`,
      [token],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async listUsable(email: string): Promise<WorkspaceInvitation[]> {
    const { rows } = await pool.query<WorkspaceInvitationRow>(
      `SELECT ${COLUMNS} FROM workspace_invitations
       WHERE lower(email) = $1 AND used_at IS NULL AND expires_at > now()
       ORDER BY created_at DESC`,
      [email],
    );
    return rows.map(toDomain);
  }

  async accept(id: string, userId: string): Promise<WorkspaceRole | null> {
    return withTransaction(async (client) => {
      await lockUsers(client, [userId]);
      // One at a time in a workspace, so two of the same person cannot both be used.
      const { rows: workspaces } = await client.query<{ id: string; is_owner: boolean }>(
        `SELECT id, owner_id = $2 AS is_owner FROM workspaces
         WHERE id = (SELECT workspace_id FROM workspace_invitations WHERE id = $1)
         FOR NO KEY UPDATE`,
        [id, userId],
      );
      // Not now(), which is from before the wait for the lock.
      const { rows: claimed } = await client.query<{ role: WorkspaceRole }>(
        `UPDATE workspace_invitations SET used_at = clock_timestamp()
         WHERE id = $1 AND used_at IS NULL AND expires_at > clock_timestamp()
         RETURNING role`,
        [id],
      );
      if (!workspaces[0] || !claimed[0]) return null;
      await client.query(
        `DELETE FROM workspace_invitations other USING workspace_invitations used
         WHERE used.id = $1 AND other.workspace_id = used.workspace_id
           AND lower(other.email) = lower(used.email) AND other.used_at IS NULL`,
        [id],
      );
      const [workspace] = workspaces;
      const invited = claimed[0].role;
      const current = await findRole(client, workspace.id, userId);
      if (current && (workspace.is_owner || ROLE_RANK[current] >= ROLE_RANK[invited])) {
        return current;
      }
      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = $3`,
        [workspace.id, userId, invited],
      );
      return invited;
    });
  }
}
