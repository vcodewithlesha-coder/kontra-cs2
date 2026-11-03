/* npm run dev: сервер (API + PostgreSQL + WebSocket) и Vite с горячей перезагрузкой — одной командой.
   Сервер перезапускается сам при правке файлов в server/, src/lib, src/data (аккуратно: дожидаемся остановки базы). */
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = (n) => path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? n + '.cmd' : n);
const isWin = process.platform === 'win32';
let srv = null, restarting = false, quitting = false;

function startServer() {
  srv = spawn(bin('tsx'), ['server/index.ts'], {cwd: root, stdio: 'inherit', shell: isWin, env: {...process.env, NODE_ENV: 'development'}});
  srv.on('exit', (code) => {
    srv = null;
    if (quitting) return;
    if (restarting) { restarting = false; startServer(); return; }
    console.log(`\n[dev] сервер остановился (код ${code}). Исправьте ошибку и сохраните файл — он перезапустится.`);
  });
}
function restart() {
  if (quitting) return;
  if (!srv) { startServer(); return; }
  if (restarting) return;
  restarting = true;
  console.log('\n[dev] изменения на сервере — перезапуск…');
  srv.kill('SIGTERM');
}
let t = null;
const watch = (dir) => {
  try {
    fs.watch(path.join(root, dir), {recursive: true}, (_e, f) => {
      if (!f || !/\.(ts|sql|json)$/.test(f) || f.includes('node_modules')) return;
      clearTimeout(t);
      t = setTimeout(restart, 300);
    });
  } catch (e) { console.warn('[dev] не удалось следить за', dir, e.message); }
};
['server', 'src/lib', 'src/data'].forEach(watch);

startServer();
const vite = spawn(bin('vite'), [], {cwd: root, stdio: 'inherit', shell: isWin});
vite.on('exit', () => quit());

function quit() {
  if (quitting) return;
  quitting = true;
  vite.kill?.();
  if (srv) { srv.kill('SIGTERM'); srv.on('exit', () => process.exit(0)); setTimeout(() => process.exit(0), 8000); } else process.exit(0);
}
process.on('SIGINT', quit);
process.on('SIGTERM', quit);
