import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { apiArguments } from '../scripts/dev.mjs';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test(
  'development watcher keeps first JSON requests alive, ignores dependencies and restarts for backend edits',
  {
    timeout: 30_000,
  },
  async () => {
    // This fixture loads real Express and iconv-lite but never imports the API, .env or database.
    const directory = await mkdtemp(join(tmpdir(), 'fleet-dev-watch-'));
    const marker = randomUUID();
    const starts = [];
    let watcher;
    let output = '';
    let closed = false;
    async function waitFor(check) {
      for (let attempt = 0; attempt < 150; attempt++) {
        if (check()) return;
        assert(!closed, 'Watcher exited unexpectedly: ' + output);
        await delay(50);
      }
      assert.fail('Watcher did not reach expected state: ' + output);
    }
    async function request(path, options) {
      const current = starts.at(-1);
      const response = await fetch(`http://127.0.0.1:${current.port}${path}`, {
        ...options,
        signal: AbortSignal.timeout(3000),
      });
      assert.equal(response.status, 200);
      return response.json();
    }
    try {
      await mkdir(join(directory, 'backend/src'), { recursive: true });
      await mkdir(join(directory, 'node_modules'));
      await symlink(
        join(project, 'node_modules/tsx'),
        join(directory, 'node_modules/tsx'),
        process.platform === 'win32' ? 'junction' : 'dir',
      );
      await writeFile(join(directory, '.env'), 'NODE_ENV=development\n');
      const dependency = join(directory, 'node_modules/lazy-dependency.cjs');
      const source = join(directory, 'backend/src/unimported.ts');
      await writeFile(dependency, 'module.exports = "initial";\n');
      await writeFile(source, 'export const revision = 1;\n');
      await writeFile(
        join(directory, 'backend/src/index.ts'),
        `
      import { createRequire } from 'node:module';
      const require = createRequire(${JSON.stringify(join(project, 'package.json'))});
      const express = require('express');
      const app = express();
      app.use(express.json());
      app.post('/login', (req, res) => {
        require('iconv-lite').decode(Buffer.from('first request'), 'gbk');
        require(${JSON.stringify(dependency)});
        res.json({ pid: process.pid, received: req.body.username });
      });
      const server = app.listen(0, '127.0.0.1', () => {
        console.log(${JSON.stringify(marker)} + JSON.stringify({ pid: process.pid, port: server.address().port }));
      });
      app.get('/shutdown', (_req, res) => {
        res.json({ ok: true });
        server.close(() => process.exit(0));
      });
    `,
      );
      const env = { ...process.env };
      for (const key of Object.keys(env)) {
        if (/^(?:PG|DATABASE_URL$|TEST_DATABASE_URL$|SESSION_SECRET$|NODE_OPTIONS$)/.test(key))
          delete env[key];
      }
      watcher = spawn(process.execPath, apiArguments, {
        cwd: directory,
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      watcher.on('close', () => {
        closed = true;
      });
      watcher.on('error', (error) => {
        output += error.message;
        closed = true;
      });
      let pendingLine = '';
      watcher.stdout.on('data', (chunk) => {
        output += chunk;
        pendingLine += chunk;
        const lines = pendingLine.split(/\r?\n/);
        pendingLine = lines.pop();
        for (const line of lines) {
          if (line.startsWith(marker)) starts.push(JSON.parse(line.slice(marker.length)));
        }
      });
      watcher.stderr.on('data', (chunk) => {
        output += chunk;
      });
      await waitFor(() => starts.length === 1);
      const initialPid = starts[0].pid;
      for (let attempt = 0; attempt < 3; attempt++) {
        const response = await request('/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ username: 'synthetic-first-login' }),
        });
        assert.equal(response.pid, initialPid);
        assert.equal(response.received, 'synthetic-first-login');
      }
      await delay(800);
      assert.equal(
        starts.length,
        1,
        'Lazy loading JSON/encoding dependencies must not restart the API',
      );
      await writeFile(dependency, 'module.exports = "updated dependency";\n');
      await delay(800);
      assert.equal(starts.length, 1, 'Changes inside node_modules must not restart the API');

      // Include new/unimported source too, so backend edits still have automatic reloads.
      await writeFile(source, 'export const revision = 2;\n');
      await waitFor(() => starts.length >= 2);
      await delay(500);
      assert.equal(starts.length, 2, 'One backend edit produces one restart');
      assert.notEqual(starts[1].pid, initialPid);
      const afterEdit = await request('/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'after-source-edit' }),
      });
      assert.equal(afterEdit.pid, starts[1].pid);
    } finally {
      if (starts.length) {
        await request('/shutdown').catch(() => {});
        await delay(200);
        // Every recorded PID belongs to this fixture and was emitted with its random marker.
        try {
          process.kill(starts.at(-1).pid);
        } catch {
          /* The fixture already exited. */
        }
      }
      watcher?.kill('SIGTERM');
      for (let attempt = 0; attempt < 40 && watcher && !closed; attempt++) await delay(50);
      assert.equal(dirname(directory), resolve(tmpdir()));
      assert(directory.startsWith(join(resolve(tmpdir()), 'fleet-dev-watch-')));
      await rm(directory, { recursive: true, force: true });
    }
  },
);
