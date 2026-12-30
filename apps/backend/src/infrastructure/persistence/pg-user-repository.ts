import type { DeletedWithUser, NewUser, UserRepository } from "../../domain/ports/user-repository";
import type { User, UserRole } from "../../domain/entities/user";
import type { PoolClient } from "pg";
import type { AccessChange } from "../../domain/entities/workspace";
import { LastAdminError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { lockInstance } from "./lock-instance";
import { moveContentToPersonal } from "./personal-workspaces";

type UserRow = {
  id: string;
  email: string;
  name: string;
  password_hash: string | null;
  role: string;
  disabled: boolean;
  google_id: string | null;
  github_id: string | null;
  github_username: string | null;
  avatar_url: string | null;
  created_at: string;
};

const SELECT_COLS =
  "id, email, name, password_hash, role, disabled, google_id, github_id, github_username, avatar_url, created_at";

function toDomain(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role as UserRole,
    disabled: row.disabled,
    googleId: row.google_id,
    githubId: row.github_id,
    githubUsername: row.github_username,
    avatarUrl: row.avatar_url,
    createdAt: new Date(row.created_at),
  };
}

export async function insertUser(
  db: Pick<PoolClient, "query">,
  data: NewUser,
  role: UserRole,
): Promise<User> {
  const { rows } = await db.query<UserRow>(
    `INSERT INTO users (email, name, password_hash, google_id, github_id, github_username, avatar_url, role)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${SELECT_COLS}`,
    [
      data.email,
      data.name,
      data.passwordHash,
      data.googleId ?? null,
      data.githubId ?? null,
      data.githubUsername ?? null,
      data.avatarUrl ?? null,
      role,
    ],
  );
  return toDomain(rows[0]);
}

/** Locks the active admins, so two of them who leave at the same time cannot both be let go. */
async function assertAdminRemains(client: PoolClient, id: string, staysAsUser: boolean) {
  const { rows: admins } = await client.query<{ leaves: boolean }>(
    "SELECT id = $1 AS leaves FROM users WHERE role = 'admin' AND disabled = false ORDER BY id FOR UPDATE",
    [id],
  );
  if (admins.length !== 1 || !admins[0].leaves) return;
  if (staysAsUser) throw new LastAdminError();

  const { rowCount } = await client.query("SELECT 1 FROM users WHERE id <> $1 LIMIT 1", [id]);
  if (rowCount) throw new LastAdminError();
}

export class PgUserRepository implements UserRepository {
  async findById(id: string): Promise<User | null> {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${SELECT_COLS} FROM users WHERE id = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${SELECT_COLS} FROM users WHERE email = $1 LIMIT 1`,
      [email],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByGoogleId(googleId: string): Promise<User | null> {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${SELECT_COLS} FROM users WHERE google_id = $1 LIMIT 1`,
      [googleId],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByGitHubId(githubId: string): Promise<User | null> {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${SELECT_COLS} FROM users WHERE github_id = $1 LIMIT 1`,
      [githubId],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async create(data: NewUser): Promise<User> {
    return insertUser(pool, data, "user");
  }

  async createFirst(data: NewUser): Promise<User | null> {
    return withTransaction(async (client) => {
      const { hasUsers } = await lockInstance(client);
      return hasUsers ? null : insertUser(client, data, "admin");
    });
  }

  async createNext(data: NewUser): Promise<User | null> {
    return withTransaction(async (client) => {
      const { hasUsers } = await lockInstance(client);
      return hasUsers ? insertUser(client, data, "user") : null;
    });
  }

  async update(
    id: string,
    data: Partial<
      Pick<
        User,
        "email" | "name" | "passwordHash" | "googleId" | "githubId" | "githubUsername" | "avatarUrl"
      >
    >,
  ): Promise<User | null> {
    const updates: string[] = [];
    const values: unknown[] = [];
    let index = 1;

    if (data.email !== undefined) {
      updates.push(`email = $${index}`);
      values.push(data.email);
      index += 1;
    }
    if (data.name !== undefined) {
      updates.push(`name = $${index}`);
      values.push(data.name);
      index += 1;
    }
    if (data.passwordHash !== undefined) {
      updates.push(`password_hash = $${index}`);
      values.push(data.passwordHash);
      index += 1;
    }
    if (data.googleId !== undefined) {
      updates.push(`google_id = $${index}`);
      values.push(data.googleId);
      index += 1;
    }
    if (data.githubId !== undefined) {
      updates.push(`github_id = $${index}`);
      values.push(data.githubId);
      index += 1;
    }
    if (data.githubUsername !== undefined) {
      updates.push(`github_username = $${index}`);
      values.push(data.githubUsername);
      index += 1;
    }
    if (data.avatarUrl !== undefined) {
      updates.push(`avatar_url = $${index}`);
      values.push(data.avatarUrl);
      index += 1;
    }

    if (updates.length === 0) return this.findById(id);

    values.push(id);
    const { rows } = await pool.query<UserRow>(
      `UPDATE users SET ${updates.join(", ")} WHERE id = $${index}
       RETURNING ${SELECT_COLS}`,
      values,
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async count(): Promise<number> {
    const { rows } = await pool.query<{ count: string }>("SELECT count(*) FROM users");
    return Number.parseInt(rows[0].count, 10);
  }

  async listAll(): Promise<Omit<User, "passwordHash">[]> {
    const { rows } = await pool.query<UserRow>(
      `SELECT ${SELECT_COLS} FROM users ORDER BY created_at ASC`,
    );
    return rows.map((row) => {
      const { passwordHash: _passwordHash, ...rest } = toDomain(row);
      return rest;
    });
  }

  async adminUpdate(
    id: string,
    data: { role?: UserRole; disabled?: boolean },
  ): Promise<User | null> {
    const updates: string[] = [];
    const values: unknown[] = [];
    let index = 1;

    if (data.role !== undefined) {
      updates.push(`role = $${index}`);
      values.push(data.role);
      index += 1;
    }
    if (data.disabled !== undefined) {
      updates.push(`disabled = $${index}`);
      values.push(data.disabled);
      index += 1;
    }

    if (updates.length === 0) return this.findById(id);

    values.push(id);
    return withTransaction(async (client) => {
      if (data.role === "user" || data.disabled === true) {
        await assertAdminRemains(client, id, true);
      }
      const { rows } = await client.query<UserRow>(
        `UPDATE users SET ${updates.join(", ")} WHERE id = $${index}
         RETURNING ${SELECT_COLS}`,
        values,
      );
      return rows[0] ? toDomain(rows[0]) : null;
    });
  }

  async delete(id: string, { moveContent } = { moveContent: false }): Promise<DeletedWithUser> {
    return withTransaction(async (client) => {
      // One at a time: each one locks its user, and can need the user that the other one locked.
      await client.query("SELECT pg_advisory_xact_lock(hashtext('delete-user'))");
      // Only an admin can be the last one, so other deletions do not make the sign-ups wait.
      const { rowCount: isAdmin } = await client.query(
        "SELECT 1 FROM users WHERE id = $1 AND role = 'admin'",
        [id],
      );
      if (isAdmin) await lockInstance(client);
      await assertAdminRemains(client, id, false);
      // Locked, so the user gets nothing new meanwhile, and no workspace is given to somebody else.
      await client.query("SELECT 1 FROM users WHERE id = $1 FOR UPDATE", [id]);
      let moved: AccessChange = { lost: [], links: { ended: [], readOnly: [] } };
      if (moveContent) {
        const { rows } = await client.query<{ id: string }>(
          "SELECT id FROM workspaces WHERE owner_id = $1 ORDER BY id FOR UPDATE",
          [id],
        );
        moved = await moveContentToPersonal(
          client,
          rows.map((row) => row.id),
          id,
        );
      }
      // Before the user, whose cascade does not say what went. The boards take their own links.
      const { rows: boards } = await client.query<{ id: string; trashed: boolean }>(
        "DELETE FROM diagrams WHERE owner_id = $1 RETURNING id, deleted_at IS NOT NULL AS trashed",
        [id],
      );
      const { rows: links } = await client.query<{ id: string }>(
        "DELETE FROM share_links WHERE created_by = $1 RETURNING id",
        [id],
      );
      await client.query("DELETE FROM users WHERE id = $1", [id]);
      const { rowCount: others } = await client.query("SELECT 1 FROM users LIMIT 1");
      if (!others) {
        // The next visitor becomes the admin, and must not get what this person had set up.
        await client.query("DELETE FROM integration_secrets");
        await client.query("DELETE FROM webhooks");
      }
      return {
        lost: moved.lost,
        links: {
          ended: [...moved.links.ended, ...links.map((link) => link.id)],
          readOnly: moved.links.readOnly,
        },
        diagramIds: boards.filter((board) => !board.trashed).map((board) => board.id),
        emptied: !others,
      };
    });
  }
}
