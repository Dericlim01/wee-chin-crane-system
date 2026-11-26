import type { Pool, PoolClient } from 'pg';

// Own the connection lifecycle only; callers retain authorization, locks and audits.
export async function inTransaction<T>(
  database: Pick<Pool, 'connect'>,
  work: (db: PoolClient) => Promise<T>,
): Promise<T> {
  const db = await database.connect();
  try {
    await db.query('BEGIN');
    const result = await work(db);
    await db.query('COMMIT');
    return result;
  } catch (error) {
    // Preserve the existing error precedence if rollback itself fails.
    await db.query('ROLLBACK');
    throw error;
  } finally {
    db.release();
  }
}
