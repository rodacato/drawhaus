import type { FolderRepository } from "../../domain/ports/folder-repository";
import type { Folder, FolderChanges } from "../../domain/entities/folder";
import { ForbiddenError } from "../../domain/errors";
import { pool, withTransaction } from "../db";
import { lockMembership } from "./lock-membership";

type FolderRow = {
  id: string;
  owner_id: string;
  workspace_id: string | null;
  name: string;
  color: string | null;
  letters: string | null;
  icon: string | null;
  created_at: string;
};

const COLS = "id, owner_id, workspace_id, name, color, letters, icon, created_at";

function toDomain(row: FolderRow): Folder {
  return {
    id: row.id,
    ownerId: row.owner_id,
    workspaceId: row.workspace_id,
    name: row.name,
    color: row.color,
    letters: row.letters,
    icon: row.icon,
    createdAt: new Date(row.created_at),
  };
}

export class PgFolderRepository implements FolderRepository {
  async findById(id: string): Promise<Folder | null> {
    const { rows } = await pool.query<FolderRow>(
      `SELECT ${COLS} FROM folders WHERE id = $1 LIMIT 1`,
      [id],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async findByWorkspaces(workspaceIds: string[]): Promise<Folder[]> {
    const { rows } = await pool.query<FolderRow>(
      `SELECT ${COLS} FROM folders WHERE workspace_id = ANY($1::uuid[]) ORDER BY name ASC`,
      [workspaceIds],
    );
    return rows.map(toDomain);
  }

  async create(data: {
    ownerId: string;
    workspaceId?: string | null;
    name: string;
  }): Promise<Folder> {
    const { ownerId, workspaceId = null, name } = data;
    return withTransaction(async (client) => {
      if (workspaceId && !(await lockMembership(client, workspaceId, ownerId))) {
        throw new ForbiddenError();
      }
      const { rows } = await client.query<FolderRow>(
        `INSERT INTO folders (owner_id, workspace_id, name)
         VALUES ($1, $2, $3)
         RETURNING ${COLS}`,
        [ownerId, workspaceId, name],
      );
      return toDomain(rows[0]);
    });
  }

  async update(id: string, changes: FolderChanges): Promise<Folder | null> {
    const changed = (["name", "color", "letters", "icon"] as const).filter(
      (column) => changes[column] !== undefined,
    );
    if (changed.length === 0) return this.findById(id);
    const assignments = changed.map((column, i) => `${column} = $${i + 2}`).join(", ");
    const { rows } = await pool.query<FolderRow>(
      `UPDATE folders SET ${assignments}
       WHERE id = $1
       RETURNING ${COLS}`,
      [id, ...changed.map((column) => changes[column])],
    );
    return rows[0] ? toDomain(rows[0]) : null;
  }

  async delete(id: string): Promise<void> {
    await pool.query("DELETE FROM folders WHERE id = $1", [id]);
  }
}
