import { HttpError } from '../../../shared/access.js';
import type { DB } from './jobs.types.js';

export async function assertJobSchemaReady(db: DB) {
  const { ready } = (
    await db.query(`SELECT
    EXISTS(SELECT 1 FROM schema_migrations WHERE name='016_monthly_jobs.sql')
    AND (SELECT count(*)=2 FROM information_schema.columns
      WHERE table_schema='public' AND table_name='jobs'
      AND column_name IN ('hire_type','assignment_periods')) AS ready`)
  ).rows[0];
  if (!ready)
    throw new HttpError(
      503,
      'Jobs needs a database update. Ask your administrator to finish updating Jobs, then try again. Nothing was saved.',
    );
}
