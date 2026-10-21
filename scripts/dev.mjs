import { spawn } from 'node:child_process';
const children = [
  spawn(process.execPath, ['--watch','--import','tsx','--env-file=.env','backend/src/index.ts'], {stdio:'inherit'}),
  spawn(process.execPath, ['node_modules/vite/bin/vite.js','--config','frontend/vite.config.ts','--host','127.0.0.1'], {stdio:'inherit'})
];
let stopping = false;
function stop(code=0) {
  if(stopping) return;
  stopping=true;
  for(const child of children) child.kill('SIGTERM');
  process.exitCode=code;
}
for(const child of children) {child.on('exit',code=>stop(code??1));child.on('error',()=>stop(1));}
process.on('SIGINT',()=>stop());process.on('SIGTERM',()=>stop());
