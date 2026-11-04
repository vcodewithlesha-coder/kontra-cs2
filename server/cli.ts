/* Команды обслуживания (работают и при запущенном сервере — тогда подключаются к его встроенной базе):
     npm run backup                         — резервная копия сейчас (в data/backups)
     npm run restore -- <файл> [--yes]      — восстановить базу из копии (перед этим — копия текущего состояния)
     npm run backup:check -- <файл>         — проверить файл копии, ничего не меняя
     npm run prices [-- --force]            — обновить цены скинов со Skinport (--force — принять и резкие скачки) */
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline/promises';
import {initDb, stopDb} from './db';

function loadEnv() {
  if (!fs.existsSync('.env')) return;
  for (const line of fs.readFileSync('.env', 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && m[2] !== '' && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
}
const portOpen = (port: number) => new Promise<boolean>((ok) => {
  const s = net.connect(port, '127.0.0.1');
  s.once('connect', () => { s.destroy(); ok(true); });
  s.once('error', () => ok(false));
  s.setTimeout(800, () => { s.destroy(); ok(false); });
});

async function main() {
  loadEnv();
  const [cmd, ...rest] = process.argv.slice(2);
  const flags = new Set(rest.filter((a) => a.startsWith('--')));
  const args = rest.filter((a) => !a.startsWith('--'));
  if (!['backup', 'restore', 'check', 'prices'].includes(cmd)) {
    console.log('Команды: backup | restore <файл> [--yes] | check <файл> | prices [--force]');
    process.exit(1);
  }
  // сервер уже запущен со встроенной базой — подключаемся к ней, а не запускаем вторую
  let live = false;
  if (!process.env.DATABASE_URL) {
    const port = +(process.env.PG_PORT || 5433);
    if (await portOpen(port)) { process.env.DATABASE_URL = `postgres://kontra:kontra@127.0.0.1:${port}/kontra`; live = true; }
  }
  await initDb();
  const {createBackup, restoreBackup, verifyBackup} = await import('./backup');
  try {
    if (cmd === 'backup') {
      const b = await createBackup('cli');
      console.log(`Готово: ${path.join(process.env.BACKUP_DIR || 'data/backups', b.name)} (${(b.size / 1024).toFixed(0)} КБ, ${b.rows} строк, ${b.files} картинок)`);
    } else if (cmd === 'check') {
      if (!args[0]) throw new Error('Укажите файл копии');
      const c = await verifyBackup(path.resolve(args[0]), process.env.BACKUP_PASSWORD);
      console.log(`Копия в порядке: создана ${c.at} (${c.source}), ${c.rows} строк, ${c.files} картинок`);
      for (const [t, n] of Object.entries(c.counts)) if (n) console.log(`  ${t.padEnd(16)} ${n}`);
    } else if (cmd === 'restore') {
      if (!args[0]) throw new Error('Укажите файл копии: npm run restore -- data/backups/kontra-….json.gz');
      const file = path.resolve(args[0]);
      const c = await verifyBackup(file, process.env.BACKUP_PASSWORD);
      console.log(`Копия: ${c.at}, ${c.rows} строк, ${c.files} картинок. ВСЕ текущие данные будут заменены (перед этим сохранится копия текущей базы).`);
      if (!flags.has('--yes')) {
        const rl = readline.createInterface({input: process.stdin, output: process.stdout});
        const a = (await rl.question('Введите ВОССТАНОВИТЬ, чтобы продолжить: ')).trim().toUpperCase();
        rl.close();
        if (a !== 'ВОССТАНОВИТЬ') { console.log('Отменено.'); return; }
      }
      const r = await restoreBackup(file, {source: 'cli'});
      console.log(`Восстановлено: ${r.rows} строк, ${r.files} картинок за ${r.ms} мс. Копия базы до восстановления: ${r.safety}`);
      if (live) console.log('Сервер запущен — перезапустите его, чтобы он перечитал настройки и каталог.');
    } else if (cmd === 'prices') {
      const {loadCatalog} = await import('./catalog');
      const {loadCfg} = await import('./core');
      (globalThis as any).__KONTRA_CAT__ = await loadCatalog();
      const {applyCatalog} = await import('../src/data/catalog');
      applyCatalog((globalThis as any).__KONTRA_CAT__);
      await loadCfg();
      const {syncPrices} = await import('./prices');
      const r = await syncPrices('cli', {force: flags.has('--force')});
      if (!r.ok) throw new Error(r.error);
      console.log(`Цены обновлены: ${r.changed} из ${r.matched} (выбросов пропущено: ${r.skipped}, официальных кейсов пересчитано: ${r.official})`);
      if (r.report.economy.length) console.log('Кейсы с RTP не по плану:', r.report.economy.map((e) => `${e.name} ${Math.round(e.rtp * 100)}%/${Math.round(e.want * 100)}%`).join(', '));
      if (live) console.log('Сервер запущен — перезапустите его, чтобы игроки сразу увидели новые цены (или нажмите «Обновить» в админке).');
    }
  } finally {
    await stopDb();
  }
}
main().catch(async (e) => { console.error('Ошибка:', e?.message || e); await stopDb(); process.exit(1); });
