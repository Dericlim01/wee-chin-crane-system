// Recheck migrations on engine restarts too, where Compose dependency gates do not run.
import { migrate } from './migrate.js';
import { pool } from './db.js';
try {
  await migrate();
  console.log('Startup migrations complete.');
  await import('./index.js');
} catch {
  console.error('Startup failed; check database readiness and migration diagnostics.');
  await pool.end();
  process.exitCode = 1;
}
