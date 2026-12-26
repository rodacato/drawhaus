import type { LibraryRepository } from "../../domain/ports/library-repository";
import { pool } from "../db";

export class PgLibraryRepository implements LibraryRepository {
  async find(userId: string): Promise<unknown[]> {
    const { rows } = await pool.query<{ items: unknown[] }>(
      "SELECT items FROM user_libraries WHERE user_id = $1",
      [userId],
    );
    return rows[0]?.items ?? [];
  }

  async replace(userId: string, items: unknown[]): Promise<void> {
    await pool.query(
      `INSERT INTO user_libraries (user_id, items) VALUES ($1, $2)
       ON CONFLICT (user_id) DO UPDATE SET items = EXCLUDED.items, updated_at = NOW()`,
      [userId, JSON.stringify(items)],
    );
  }
}
