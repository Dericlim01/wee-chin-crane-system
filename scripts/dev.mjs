import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Native Node watch can restart on dependencies first loaded during a request on Windows.
// tsx ignores node_modules; include all backend source files for reliable editor restarts.
export const apiArguments = [
  'node_modules/tsx/dist/cli.mjs',
  'watch',
  '--clear-screen=false',
  '--include=backend/src/**/*.ts',
  '--exclude=**/node_modules/**',
  '--env-file=.env',
  'backend/src/index.ts',
];

export function startDevelopment() {
  const children = [
    spawn(process.execPath, apiArguments, { stdio: 'inherit' }),
    spawn(
      process.execPath,
      [
        'node_modules/vite/bin/vite.js',
        '--config',
        'frontend/vite.config.ts',
        '--host',
        '127.0.0.1',
      ],
      { stdio: 'inherit' },
    ),
  ];
  let stopping = false;
  function stop(code = 0) {
    if (stopping) return;
    stopping = true;
    for (const child of children) child.kill('SIGTERM');
    process.exitCode = code;
  }
  for (const child of children) {
    child.on('exit', (code) => stop(code ?? 1));
    child.on('error', () => stop(1));
  }
  process.on('SIGINT', () => stop());
  process.on('SIGTERM', () => stop());
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url)
  startDevelopment();
