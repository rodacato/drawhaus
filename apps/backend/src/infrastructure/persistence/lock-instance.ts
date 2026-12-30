import type { PoolClient } from "pg";
import { ForbiddenError } from "../../domain/errors";

/**
 * Whether the instance has users decides who becomes admin and what is kept, so whoever depends on
 * it takes this lock first, and holds the answer until the transaction ends.
 */
export async function lockInstance(client: PoolClient): Promise<{ hasUsers: boolean }> {
  await client.query("SELECT pg_advisory_xact_lock(hashtext('instance-users'))");
  const { rowCount } = await client.query("SELECT 1 FROM users LIMIT 1");
  return { hasUsers: !!rowCount };
}

/** For what an admin saves: a request that was on its way when that admin left saves nothing. */
export async function requireStillAdmin(client: PoolClient, userId: string): Promise<void> {
  await lockInstance(client);
  const { rowCount } = await client.query(
    "SELECT 1 FROM users WHERE id = $1 AND role = 'admin' AND disabled = false",
    [userId],
  );
  if (!rowCount) throw new ForbiddenError();
}
