import type { InvitationRepository } from "../../domain/ports/invitation-repository";
import type { Invitation } from "../../domain/entities/invitation";
import type { User, UserRole } from "../../domain/entities/user";
import type { NewUser } from "../../domain/ports/user-repository";
import { pool, withTransaction } from "../db";
import { lockInstance } from "./lock-instance";
import { insertUser } from "./pg-user-repository";

type InvitationRow = {
  id: string;
  email: string;
  role: UserRole;
  token: string;
  invited_by: string;
  expires_at: string;
  used_at: string | null;
  created_at: string;
};

function toDomain(row: InvitationRow): Invitation {
  return {
    id: row.id,
    email: row.email,
    role: row.role,
    token: row.token,
    invitedBy: row.invited_by,
    expiresAt: new Date(row.expires_at),
    usedAt: row.used_at ? new Date(row.used_at) : null,
    createdAt: new Date(row.created_at),
  };
}

const COLUMNS = "id, email, role, token, invited_by, expires_at, used_at, created_at";

export class PgInvitationRepository implements InvitationRepository {
  async create(data: {
    email: string;
    role: UserRole;
    token: string;
    invitedBy: string;
    expiresAt: Date;
  }): Promise<Invitation> {
    const { rows } = await pool.query<InvitationRow>(
      `INSERT INTO invitations (email, role, token, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNS}`,
      [data.email, data.role, data.token, data.invitedBy, data.expiresAt.toISOString()],
    );
    return toDomain(rows[0]);
  }

  async findByToken(token: string): Promise<Invitation | null> {
    const { rows } = await pool.query<InvitationRow>(
      `SELECT ${COLUMNS} FROM invitations WHERE token = $1 LIMIT 1`,
      [token],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async accept(id: string, data: Omit<NewUser, "email">): Promise<User | null> {
    return withTransaction(async (client) => {
      // The invitation goes with whoever sent it, so if it is here, somebody is.
      await lockInstance(client);
      const { rows } = await client.query<Pick<InvitationRow, "email" | "role">>(
        `UPDATE invitations SET used_at = now()
         WHERE id = $1 AND used_at IS NULL AND expires_at > now()
         RETURNING email, role`,
        [id],
      );
      if (!rows[0]) return null;
      return insertUser(client, { ...data, email: rows[0].email }, rows[0].role);
    });
  }

  async listPending(): Promise<Invitation[]> {
    const { rows } = await pool.query<InvitationRow>(
      `SELECT ${COLUMNS} FROM invitations WHERE used_at IS NULL ORDER BY created_at DESC`,
    );
    return rows.map(toDomain);
  }
}
