import type { WorkspaceRepository } from "../../domain/ports/workspace-repository";
import {
  ROLE_RANK,
  type AccessChange,
  type Workspace,
  type WorkspaceMember,
  type WorkspaceRole,
} from "../../domain/entities/workspace";
import type { PoolClient } from "pg";
import { ConflictError, ForbiddenError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { findRole } from "./lock-membership";
import { lockUsers } from "./lock-users";
import { insertPersonalWorkspaces, moveContentToPersonal } from "./personal-workspaces";

type WorkspaceRow = {
  id: string;
  name: string;
  description: string;
  owner_id: string;
  is_personal: boolean;
  color: string;
  icon: string;
  created_at: string;
  updated_at: string;
};

type MemberRow = {
  workspace_id: string;
  user_id: string;
  role: WorkspaceRole;
  added_at: string;
  user_name: string;
  user_email: string;
};

function toDomain(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    ownerId: row.owner_id,
    isPersonal: row.is_personal,
    color: row.color,
    icon: row.icon,
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
  };
}

const COLS = "id, name, description, owner_id, is_personal, color, icon, created_at, updated_at";

/** Stops what is new in the workspace, and returns its owner, whose place nobody can change. */
async function lockForMemberChange(
  client: PoolClient,
  { workspaceId, actorId, userId }: { workspaceId: string; actorId: string; userId: string },
  { allowSelf }: { allowSelf: boolean },
): Promise<string> {
  const find = `SELECT owner_id, owner_id = $2 AS is_target, $2::uuid = $3::uuid AS is_self
                FROM workspaces WHERE id = $1`;
  type Row = { owner_id: string; is_target: boolean; is_self: boolean };
  const params = [workspaceId, userId, actorId];
  const { rows: found } = await client.query<Row>(find, params);
  const ownerId = found[0]?.owner_id;
  if (ownerId) await lockUsers(client, [ownerId, actorId, userId]);
  const { rows } = await client.query<Row>(`${find} FOR UPDATE`, params);
  if (!ownerId || rows[0]?.owner_id !== ownerId) {
    throw new ConflictError("The workspace changed. Try again.");
  }
  if (rows[0].is_target) throw new ForbiddenError();
  if (allowSelf && rows[0].is_self) return ownerId;
  // After the lock, so it sees a removal or a demotion of the actor that was running.
  if ((await findRole(client, workspaceId, actorId)) !== "admin") throw new ForbiddenError();
  return ownerId;
}

/** An invitation is valid only while who made it is an admin. */
async function deleteInvitationsBy(client: PoolClient, workspaceId: string, userId: string) {
  await client.query(
    `DELETE FROM workspace_invitations
     WHERE workspace_id = $1 AND invited_by = $2 AND used_at IS NULL`,
    [workspaceId, userId],
  );
}

/** An invitation from before a removal or a demotion does not undo it. */
async function deleteInvitationsFor(client: PoolClient, workspaceId: string, userId: string) {
  await client.query(
    `DELETE FROM workspace_invitations i USING users u
     WHERE i.workspace_id = $1 AND u.id = $2 AND lower(i.email) = lower(u.email)
       AND i.used_at IS NULL`,
    [workspaceId, userId],
  );
}

export class PgWorkspaceRepository implements WorkspaceRepository {
  async findById(id: string): Promise<Workspace | null> {
    const { rows } = await pool.query<WorkspaceRow>(
      `SELECT ${COLS} FROM workspaces WHERE id = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByUser(userId: string): Promise<Workspace[]> {
    const qualifiedCols = COLS.split(", ")
      .map((c) => `w.${c}`)
      .join(", ");
    const { rows } = await pool.query<WorkspaceRow>(
      `SELECT DISTINCT ${qualifiedCols}
       FROM workspaces w
       LEFT JOIN workspace_members wm ON wm.workspace_id = w.id
       WHERE w.owner_id = $1 OR wm.user_id = $1
       ORDER BY w.is_personal DESC, w.name ASC`,
      [userId],
    );
    return rows.map(toDomain);
  }

  async findPersonal(userId: string): Promise<Workspace | null> {
    const { rows } = await pool.query<WorkspaceRow>(
      `SELECT ${COLS} FROM workspaces WHERE owner_id = $1 AND is_personal = true LIMIT 1`,
      [userId],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async create(data: {
    name: string;
    description?: string;
    ownerId: string;
    isPersonal?: boolean;
    color?: string;
    icon?: string;
  }): Promise<Workspace> {
    return withTransaction(async (client) => {
      const { rows } = await client.query<WorkspaceRow>(
        `INSERT INTO workspaces (name, description, owner_id, is_personal, color, icon)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING ${COLS}`,
        [
          data.name,
          data.description ?? "",
          data.ownerId,
          data.isPersonal ?? false,
          data.color ?? "#6366f1",
          data.icon ?? "",
        ],
      );
      const workspace = toDomain(rows[0]);

      // Auto-add owner as admin member (atomic with workspace creation)
      await client.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'admin')`,
        [workspace.id, data.ownerId],
      );

      return workspace;
    });
  }

  async update(
    id: string,
    data: Partial<Pick<Workspace, "name" | "description" | "color" | "icon">>,
  ): Promise<Workspace | null> {
    const updates: string[] = [];
    const values: unknown[] = [];
    let index = 1;

    if (data.name !== undefined) {
      updates.push(`name = $${index}`);
      values.push(data.name);
      index += 1;
    }
    if (data.description !== undefined) {
      updates.push(`description = $${index}`);
      values.push(data.description);
      index += 1;
    }
    if (data.color !== undefined) {
      updates.push(`color = $${index}`);
      values.push(data.color);
      index += 1;
    }
    if (data.icon !== undefined) {
      updates.push(`icon = $${index}`);
      values.push(data.icon);
      index += 1;
    }

    if (updates.length === 0) return this.findById(id);

    updates.push("updated_at = now()");
    values.push(id);

    const { rows } = await pool.query<WorkspaceRow>(
      `UPDATE workspaces SET ${updates.join(", ")} WHERE id = $${index} RETURNING ${COLS}`,
      values,
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async createPersonal(userId: string): Promise<void> {
    await insertPersonalWorkspaces(pool, [userId]);
  }

  async delete(
    id: string,
    ownerId: string,
    { moveContent } = { moveContent: false },
  ): Promise<AccessChange> {
    return withTransaction(async (client) => {
      // Users go first, and moving what is theirs to their workspace needs them.
      const { rows: owners } = await client.query<{ owner_id: string }>(
        `SELECT owner_id FROM diagrams WHERE workspace_id = $1
         UNION SELECT owner_id FROM folders WHERE workspace_id = $1`,
        [id],
      );
      await lockUsers(client, [ownerId, ...owners.map((row) => row.owner_id)]);
      const { rowCount: owned } = await client.query(
        "SELECT 1 FROM workspaces WHERE id = $1 AND owner_id = $2 FOR UPDATE",
        [id, ownerId],
      );
      if (!owned) throw new ConflictError("The workspace changed. Try again.");
      const change = moveContent
        ? await moveContentToPersonal(client, [id])
        : { lost: [], links: { ended: [], readOnly: [] } };
      // Diagrams and folders that are still in it get workspace_id = NULL (ON DELETE SET NULL)
      await client.query("DELETE FROM workspaces WHERE id = $1", [id]);
      return change;
    });
  }

  async findMemberRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    return findRole(pool, workspaceId, userId);
  }

  async findMembers(
    workspaceId: string,
  ): Promise<(WorkspaceMember & { userName: string; userEmail: string })[]> {
    const { rows } = await pool.query<MemberRow>(
      `SELECT wm.workspace_id, wm.user_id, wm.role, wm.added_at, u.name AS user_name, u.email AS user_email
       FROM workspace_members wm
       JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = $1
       ORDER BY wm.added_at ASC`,
      [workspaceId],
    );
    return rows.map((r) => ({
      workspaceId: r.workspace_id,
      userId: r.user_id,
      role: r.role,
      addedAt: new Date(r.added_at),
      userName: r.user_name,
      userEmail: r.user_email,
    }));
  }

  async addMember(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    await pool.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = $3`,
      [workspaceId, userId, role],
    );
  }

  async updateMemberRole(
    workspaceId: string,
    actorId: string,
    userId: string,
    role: WorkspaceRole,
  ): Promise<string[]> {
    return withTransaction(async (client) => {
      const who = { workspaceId, actorId, userId };
      await lockForMemberChange(client, who, { allowSelf: false });
      const before = await findRole(client, workspaceId, userId);
      if (!before) return [];
      await client.query(
        `UPDATE workspace_members SET role = $1 WHERE workspace_id = $2 AND user_id = $3`,
        [role, workspaceId, userId],
      );
      if (role !== "admin") await deleteInvitationsBy(client, workspaceId, userId);
      if (ROLE_RANK[role] < ROLE_RANK[before]) {
        await deleteInvitationsFor(client, workspaceId, userId);
      }
      if (role !== "viewer") return [];
      const { rows } = await client.query<{ id: string }>(
        `UPDATE share_links s SET role = 'viewer' FROM diagrams d
         WHERE d.id = s.diagram_id AND d.workspace_id = $1 AND s.created_by = $2
           AND s.role = 'editor'
         RETURNING s.id`,
        [workspaceId, userId],
      );
      return rows.map((row) => row.id);
    });
  }

  async removeMember(workspaceId: string, actorId: string, userId: string): Promise<string[]> {
    return withTransaction(async (client) => {
      const who = { workspaceId, actorId, userId };
      const ownerId = await lockForMemberChange(client, who, { allowSelf: true });
      const { rowCount } = await client.query(
        `DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2`,
        [workspaceId, userId],
      );
      if (!rowCount) return [];
      await deleteInvitationsBy(client, workspaceId, userId);
      await deleteInvitationsFor(client, workspaceId, userId);
      await client.query(
        `UPDATE folders SET owner_id = $3 WHERE workspace_id = $1 AND owner_id = $2`,
        [workspaceId, userId, ownerId],
      );
      await client.query(
        `UPDATE templates SET creator_id = $3
         WHERE workspace_id = $1 AND creator_id = $2 AND NOT is_built_in`,
        [workspaceId, userId, ownerId],
      );
      // Those in the trash too, so somebody can still restore them.
      await client.query(
        `UPDATE diagrams SET owner_id = $3 WHERE workspace_id = $1 AND owner_id = $2`,
        [workspaceId, userId, ownerId],
      );
      const { rows } = await client.query<{ id: string }>(
        `DELETE FROM share_links s USING diagrams d
         WHERE d.id = s.diagram_id AND d.workspace_id = $1 AND s.created_by = $2
         RETURNING s.id`,
        [workspaceId, userId],
      );
      return rows.map((row) => row.id);
    });
  }

  async countByOwner(userId: string): Promise<number> {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM workspaces WHERE owner_id = $1 AND is_personal = false`,
      [userId],
    );
    return Number.parseInt(rows[0].count, 10);
  }

  async countMembers(workspaceId: string): Promise<number> {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*) AS count FROM workspace_members WHERE workspace_id = $1`,
      [workspaceId],
    );
    return Number.parseInt(rows[0].count, 10);
  }

  async transferOwnership(
    workspaceId: string,
    ownerId: string,
    newOwnerId: string,
    { withContent }: { withContent: boolean },
  ): Promise<{ diagramCount: number; templateCount: number }> {
    return withTransaction(async (client) => {
      await lockUsers(client, [ownerId, newOwnerId]);
      const { rowCount: owned } = await client.query(
        "SELECT 1 FROM workspaces WHERE id = $1 AND owner_id = $2 FOR UPDATE",
        [workspaceId, ownerId],
      );
      // After the lock, so it sees a removal or a demotion that was running.
      const { rowCount: isAdmin } = await client.query(
        "SELECT 1 FROM workspace_members WHERE workspace_id = $1 AND user_id = $2 AND role = 'admin'",
        [workspaceId, newOwnerId],
      );
      if (!owned || !isAdmin) throw new ConflictError("The workspace changed. Try again.");

      await client.query(`UPDATE workspaces SET owner_id = $1, updated_at = now() WHERE id = $2`, [
        newOwnerId,
        workspaceId,
      ]);
      // The former owner stays as an admin, so nobody loses access.
      await client.query(
        `UPDATE workspace_members SET role = 'admin' WHERE workspace_id = $1 AND user_id = $2`,
        [workspaceId, ownerId],
      );
      if (!withContent) return { diagramCount: 0, templateCount: 0 };

      const { rowCount: diagramCount } = await client.query(
        `UPDATE diagrams SET owner_id = $3, updated_at = now()
         WHERE workspace_id = $1 AND owner_id = $2`,
        [workspaceId, ownerId, newOwnerId],
      );
      const { rowCount: templateCount } = await client.query(
        `UPDATE templates SET creator_id = $3, updated_at = now()
         WHERE workspace_id = $1 AND creator_id = $2 AND NOT is_built_in`,
        [workspaceId, ownerId, newOwnerId],
      );
      return { diagramCount: diagramCount ?? 0, templateCount: templateCount ?? 0 };
    });
  }

  async findOwnedSharedWorkspaces(userId: string): Promise<Workspace[]> {
    const { rows } = await pool.query<WorkspaceRow>(
      `SELECT ${COLS} FROM workspaces w
       WHERE w.owner_id = $1 AND w.is_personal = false
       AND (SELECT COUNT(*) FROM workspace_members wm WHERE wm.workspace_id = w.id) > 1`,
      [userId],
    );
    return rows.map(toDomain);
  }
}
