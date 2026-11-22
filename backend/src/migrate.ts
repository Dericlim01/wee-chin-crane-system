import { migrate } from './database/migrate.js';
import { pool } from './database/pool.js';
export { migrate };
if (process.argv[1]?.match(/migrate\.(ts|js)$/)) {
  await migrate();
  await pool.end();
  console.log('Migrations complete.');
}
