import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { userInput } from '../app/modules/admin/admin.schemas.js';
import { pool } from '../database/pool.js';
// Read the password interactively without echoing it or accepting it in argv/env.
if (!process.stdin.isTTY) throw new Error('Run this command in an interactive terminal.');
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const rl = createInterface({ input: process.stdin, output, terminal: true });
try {
  const username = await rl.question('Admin username: ');
  const displayName = await rl.question('Display name: ');
  process.stdout.write('Password (12–72 bytes, hidden): ');
  hidden = true;
  const password = await rl.question('');
  hidden = false;
  process.stdout.write('\n');
  process.stdout.write('Confirm password: ');
  hidden = true;
  const confirmation = await rl.question('');
  hidden = false;
  process.stdout.write('\n');
  if (password !== confirmation) throw new Error('Passwords do not match.');
  const data = userInput.parse({ username, displayName, password, role: 'admin' });
  const hash = await bcrypt.hash(data.password, 12);
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('SELECT pg_advisory_xact_lock(842092)');
    if ((await db.query("SELECT 1 FROM users WHERE role='admin' AND active")).rowCount)
      throw new Error('An active admin already exists. Use the admin screen.');
    const id = randomUUID();
    await db.query(
      'INSERT INTO users(id,username,display_name,password_hash,role) VALUES($1,$2,$3,$4,$5)',
      [id, data.username, data.displayName, hash, 'admin'],
    );
    await db.query(
      "INSERT INTO audit_log(actor_type,action,target) VALUES('system','admin.bootstrap',$1)",
      [id],
    );
    await db.query('COMMIT');
    console.log('Initial admin created.');
  } catch (e) {
    await db.query('ROLLBACK');
    throw e;
  } finally {
    db.release();
  }
} finally {
  rl.close();
  await pool.end();
}
