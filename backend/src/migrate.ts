import { readdir, readFile } from 'node:fs/promises';
import { pool } from './db.js';
export async function migrate(database = pool) {
  const db = await database.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(842091)');
    await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())');
    const available=(await readdir('migrations')).filter(n => n.endsWith('.sql')).sort();
    const applied=(await db.query('SELECT name FROM schema_migrations')).rows.map(row=>row.name as string);
    if(applied.some(name=>!available.includes(name)))throw new Error('Database contains migrations unknown to this release. Use a compatible image or a tested isolated restore.');
    for (const name of available) {
      if ((await db.query('SELECT 1 FROM schema_migrations WHERE name=$1',[name])).rowCount) continue;
      await db.query(await readFile(`migrations/${name}`, 'utf8'));
      await db.query('INSERT INTO schema_migrations(name) VALUES($1)',[name]);
    }
    await db.query('COMMIT');
  } catch (e) { await db.query('ROLLBACK'); throw e; } finally { db.release(); }
}
if (process.argv[1]?.match(/migrate\.(ts|js)$/)) { await migrate(); await pool.end(); console.log('Migrations complete.'); }
