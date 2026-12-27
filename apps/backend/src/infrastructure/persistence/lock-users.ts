import type { PoolClient } from "pg";

/** Goes before any other lock, in the order of `PgUserRepository.delete`: active admins first. */
export async function lockUsers(client: PoolClient, ids: string[]): Promise<void> {
  await client.query(
    `SELECT 1 FROM users WHERE id = ANY($1)
     ORDER BY (role = 'admin' AND NOT disabled) DESC, id
     FOR KEY SHARE`,
    [ids],
  );
}
