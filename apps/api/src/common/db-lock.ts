import type { Db } from '../prisma/prisma.service';

/**
 * Transaction-scoped advisory lock: serialises concurrent operations on one logical key
 * (a phone hash, a nominator, a contact) so limit checks are race-free. Released on commit/rollback.
 */
export async function lockKey(db: Db, key: string): Promise<void> {
  await db.$queryRaw`SELECT 1 FROM (SELECT pg_advisory_xact_lock(hashtext(${key}))) AS l`;
}
