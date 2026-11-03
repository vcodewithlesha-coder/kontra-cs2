/* KONTRA · сервер: PostgreSQL + REST API (/api) + WebSocket (/ws) + раздача собранного фронтенда (dist/) */
import fs from 'node:fs';
import {initDb, stopDb} from './db';
import {loadCatalog, seedCatalog} from './catalog';

/** Переменные из .env (если файл есть). Уже заданные в окружении не перезаписываются */
function loadEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && m[2] !== '' && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}

async function main() {
  loadEnv();
  await initDb();
  await seedCatalog();
  // общий код игры (src/data, src/lib) читает каталог из globalThis — кладём его туда до импорта
  (globalThis as any).__KONTRA_CAT__ = await loadCatalog();
  const {start} = await import('./app');
  await start();
}

let stopping = false;
const stop = async () => {
  if (stopping) return;
  stopping = true;
  console.log('\n[kontra] остановка…');
  await stopDb();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

main().catch(async (e) => {
  console.error('[kontra] не удалось запустить сервер:', e);
  await stopDb();
  process.exit(1);
});
