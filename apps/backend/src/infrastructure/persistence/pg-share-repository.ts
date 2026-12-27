import crypto from "node:crypto";
import type { ShareRepository } from "../../domain/ports/share-repository";
import type { ShareLink } from "../../domain/entities/share-link";
import type { PoolClient } from "pg";
import { ConflictError, ForbiddenError, NotFoundError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { findAccessRole } from "./diagram-access";
import { lockMembership } from "./lock-membership";
import { lockUsers } from "./lock-users";

type ShareRow = {
  id: string;
  diagram_id: string;
  created_by: string;
  role: "editor" | "viewer";
  expires_at: string | null;
  created_at: string;
};

function toDomain(row: ShareRow): ShareLink {
  return {
    token: row.id,
    diagramId: row.diagram_id,
    createdBy: row.created_by,
    role: row.role,
    expiresAt: row.expires_at ? new Date(row.expires_at) : null,
    createdAt: new Date(row.created_at),
  };
}

/** Until the commit, this person keeps their access: no removal, demotion, move or transfer. */
async function requireLockedEditAccess(client: PoolClient, diagramId: string, userId: string) {
  const find = "SELECT workspace_id FROM diagrams WHERE id = $1";
  type Row = { workspace_id: string | null };
  const { rows: found } = await client.query<Row>(find, [diagramId]);
  const workspaceId = found[0]?.workspace_id ?? null;
  if (workspaceId) await lockMembership(client, workspaceId, userId);
  else await lockUsers(client, [userId]);
  const { rows } = await client.query<Row>(`${find} FOR SHARE`, [diagramId]);
  if (rows[0] && rows[0].workspace_id !== workspaceId) {
    throw new ConflictError("The diagram changed. Try again.");
  }
  const role = await findAccessRole(client, diagramId, userId);
  if (!role) throw new NotFoundError("Diagram");
  if (role === "viewer") throw new ForbiddenError();
}

export class PgShareRepository implements ShareRepository {
  async findByToken(token: string): Promise<ShareLink | null> {
    const { rows } = await pool.query<ShareRow>(
      `SELECT s.id, s.diagram_id, s.created_by, s.role, s.expires_at, s.created_at
       FROM share_links s JOIN diagrams d ON d.id = s.diagram_id
       WHERE s.id = $1 AND d.deleted_at IS NULL`,
      [token],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByDiagram(diagramId: string): Promise<ShareLink[]> {
    const { rows } = await pool.query<ShareRow>(
      "SELECT id, diagram_id, created_by, role, expires_at, created_at FROM share_links WHERE diagram_id = $1 ORDER BY created_at DESC",
      [diagramId],
    );
    return rows.map(toDomain);
  }

  async create(data: {
    diagramId: string;
    createdBy: string;
    role: "editor" | "viewer";
    expiresAt: Date | null;
  }): Promise<ShareLink> {
    const token = crypto.randomBytes(24).toString("base64url");
    return withTransaction(async (client) => {
      await requireLockedEditAccess(client, data.diagramId, data.createdBy);
      const { rows } = await client.query<ShareRow>(
        `INSERT INTO share_links (id, diagram_id, created_by, role, expires_at)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, diagram_id, created_by, role, expires_at, created_at`,
        [token, data.diagramId, data.createdBy, data.role, data.expiresAt?.toISOString() ?? null],
      );
      return toDomain(rows[0]);
    });
  }

  async delete(token: string): Promise<void> {
    await pool.query("DELETE FROM share_links WHERE id = $1", [token]);
  }

  async findCreatedBy(token: string): Promise<string | null> {
    const { rows } = await pool.query<{ created_by: string }>(
      "SELECT created_by FROM share_links WHERE id = $1 LIMIT 1",
      [token],
    );
    return rows[0]?.created_by ?? null;
  }
}
