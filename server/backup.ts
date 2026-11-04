import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import readline from 'node:readline';
import {PassThrough, Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import type pg from 'pg';
import {ROOT, pool, q} from './db';

/* ============================================================================
   Резервные копии базы — без pg_dump, на чистом Node (работает и со встроенным Postgres, и с облачным).
   Формат: gzip + JSON Lines. 1-я строка — заголовок (версия, миграции, колонки таблиц), дальше строки таблиц
   в порядке зависимостей (сначала родители), картинки из админки (data/uploads), последняя строка — контрольная.
   Все таблицы читаются в одной транзакции REPEATABLE READ — копия согласованная, сайт при этом работает.
   В копию НЕ входят: sessions (токены входа — их утечка = вход в чужие аккаунты), schema_migrations, backup_log.
   BACKUP_PASSWORD — копия шифруется AES-256-GCM (ключ из пароля через scrypt), файл *.json.gz.enc
   ========================================================================== */

export const BACKUP_DIR = path.resolve(ROOT, process.env.BACKUP_DIR || 'data/backups');
const UPLOADS = path.join(ROOT, 'data', 'uploads');
const SKIP = new Set(['sessions', 'schema_migrations', 'backup_log']);
const MAGIC = Buffer.from('KBK1');
const NAME_RE = /^kontra-[\w.-]+\.json\.gz(\.enc)?$/;

export const backupHours = () => { const h = Number(process.env.BACKUP_HOURS ?? 24); return Number.isFinite(h) && h > 0 ? h : 0; };
export const backupKeep = () => Math.max(1, Math.floor(Number(process.env.BACKUP_KEEP) || 14));
const password = () => process.env.BACKUP_PASSWORD || '';
const tg = () => (process.env.BACKUP_TG_TOKEN && process.env.BACKUP_TG_CHAT ? {token: process.env.BACKUP_TG_TOKEN, chat: process.env.BACKUP_TG_CHAT} : null);
export const backupCfg = () => ({dir: path.relative(ROOT, BACKUP_DIR) || BACKUP_DIR, hours: backupHours(), keep: backupKeep(), encrypted: !!password(), telegram: !!tg()});

/** Имя файла копии без «../» и прочих сюрпризов */
export function backupPath(name: string) {
  if (!NAME_RE.test(name) || name.includes('..')) throw new Error('Неверное имя файла копии');
  return path.join(BACKUP_DIR, name);
}

/** Таблицы public-схемы в порядке внешних ключей (родители раньше детей) + колонки, ключи, самоссылки, счётчики */
async function schema(c: pg.PoolClient | pg.Pool) {
  const tables: string[] = (await c.query(`select c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`)).rows.map((r) => r.t);
  const fks = (await c.query(`select conrelid::regclass::text a, confrelid::regclass::text b, (select array_agg(attname::text order by attnum) from pg_attribute where attrelid = conrelid and attnum = any(conkey)) cols
    from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace`)).rows as {a: string; b: string; cols: string[]}[];
  const cols: Record<string, string[]> = {};
  for (const r of (await c.query(`select table_name t, column_name c from information_schema.columns where table_schema = 'public' and is_generated = 'NEVER' order by ordinal_position`)).rows) (cols[r.t] ||= []).push(r.c);
  const pk: Record<string, string[]> = {};
  for (const r of (await c.query(`select i.indrelid::regclass::text t, array_agg(a.attname::text order by a.attnum) c from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
    where i.indisprimary and i.indrelid::regclass::text = any($1) group by 1`, [tables])).rows) pk[r.t] = r.c;
  const serial = (await c.query(`select table_name t, column_name c from information_schema.columns where table_schema = 'public' and column_default like 'nextval(%'`)).rows as {t: string; c: string}[];
  // топологическая сортировка; самоссылки (users.referrer_id → users) не мешают — их проставляем вторым проходом
  const deps = new Map(tables.map((t) => [t, new Set(fks.filter((f) => f.a === t && f.b !== t).map((f) => f.b))]));
  const order: string[] = [], seen = new Set<string>();
  const visit = (t: string, path: Set<string> = new Set()) => {
    if (seen.has(t) || path.has(t)) return;
    path.add(t);
    for (const d of deps.get(t) || []) visit(d, path);
    seen.add(t); order.push(t);
  };
  tables.forEach((t) => visit(t));
  const self: Record<string, string[]> = {};
  for (const f of fks) if (f.a === f.b) (self[f.a] ||= []).push(...f.cols);
  return {order, cols, pk, self, serial};
}
const qi = (s: string) => '"' + s.replace(/"/g, '""') + '"';

/* ---------------- шифрование ---------------- */
const keyOf = (pass: string, salt: Buffer) => crypto.scryptSync(pass, salt, 32, {N: 1 << 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024});

/** Поток строк из файла копии (расшифровка + gunzip). Проверка пароля/целостности — до чтения строк */
async function openLines(file: string, pass?: string) {
  const fd = await fs.promises.open(file, 'r');
  const head = Buffer.alloc(32);
  await fd.read(head, 0, 32, 0);
  const size = (await fd.stat()).size;
  await fd.close();
  let src: Readable;
  if (head.subarray(0, 4).equals(MAGIC)) {
    const pw = pass || password();
    if (!pw) throw new Error('Копия зашифрована — нужен пароль (BACKUP_PASSWORD)');
    const salt = head.subarray(4, 20), iv = head.subarray(20, 32);
    const tag = Buffer.alloc(16);
    const fd2 = await fs.promises.open(file, 'r');
    await fd2.read(tag, 0, 16, size - 16);
    await fd2.close();
    const dec = crypto.createDecipheriv('aes-256-gcm', keyOf(pw, salt), iv);
    dec.setAuthTag(tag);
    src = fs.createReadStream(file, {start: 32, end: size - 17}).pipe(dec);
  } else src = fs.createReadStream(file);
  const enc = head.subarray(0, 4).equals(MAGIC);
  const gz = src.pipe(zlib.createGunzip());
  const fail = (e: any) => new Error(enc ? 'Неверный пароль или файл повреждён' : /header|unexpected end|invalid/i.test(String(e?.message)) ? 'Файл повреждён или это не копия KONTRA' : String(e?.message || e));
  src.on('error', (e) => gz.destroy(fail(e)));
  const out = new PassThrough();
  gz.on('error', (e) => out.destroy(e.message.startsWith('Неверный') || e.message.startsWith('Файл') ? e : fail(e)));
  gz.pipe(out);
  return readline.createInterface({input: out, crlfDelay: Infinity});
}

/* ---------------- создание копии ---------------- */
export type BackupInfo = {name: string; size: number; rows: number; files: number; ms: number; offsite?: string};
let busy = false;
export const backupBusy = () => busy;

export async function createBackup(source: 'auto' | 'admin' | 'cli' | 'pre-restore'): Promise<BackupInfo> {
  if (busy) throw new Error('Копия уже создаётся или идёт восстановление');
  busy = true;
  const t0 = Date.now();
  fs.mkdirSync(BACKUP_DIR, {recursive: true});
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').replace(/\..+/, '');
  const pass = password();
  const name = `kontra-${stamp}-${source}.json.gz${pass ? '.enc' : ''}`;
  const file = path.join(BACKUP_DIR, name), tmp = file + '.part';
  let rows = 0, files = 0;
  const c = await pool.connect();
  try {
    await c.query('begin isolation level repeatable read read only');
    const sc = await schema(c);
    const tables = sc.order.filter((t) => !SKIP.has(t));
    const migrations = (await c.query('select name from schema_migrations order by name')).rows.map((r) => r.name);
    const counts: Record<string, number> = {};
    async function* lines() {
      yield JSON.stringify({kontra: 'backup', v: 1, at: new Date().toISOString(), source, migrations, tables: Object.fromEntries(tables.map((t) => [t, sc.cols[t]]))}) + '\n';
      for (const t of tables) {
        let n = 0;
        await c.query(`declare cur no scroll cursor for select row_to_json(x)::text j from ${qi(t)} x`);
        for (;;) {
          const r = await c.query('fetch 2000 from cur');
          if (!r.rows.length) break;
          n += r.rows.length;
          yield r.rows.map((x) => `{"t":${JSON.stringify(t)},"r":${x.j}}\n`).join('');
        }
        await c.query('close cur');
        counts[t] = n; rows += n;
      }
      // картинки, загруженные в админке: без них свои кейсы и скины останутся без обложек
      if (fs.existsSync(UPLOADS)) for (const f of fs.readdirSync(UPLOADS)) {
        const p = path.join(UPLOADS, f);
        if (!/^[\w.-]+$/.test(f) || !fs.statSync(p).isFile()) continue;
        files++;
        yield JSON.stringify({f, b64: fs.readFileSync(p).toString('base64')}) + '\n';
      }
      yield JSON.stringify({end: true, rows, files, counts}) + '\n';
    }
    const out = fs.createWriteStream(tmp);
    if (pass) {
      const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12);
      const enc = crypto.createCipheriv('aes-256-gcm', keyOf(pass, salt), iv);
      out.write(Buffer.concat([MAGIC, salt, iv]));
      await pipeline(Readable.from(lines()), zlib.createGzip({level: 6}), enc, out);
      fs.appendFileSync(tmp, enc.getAuthTag()); // 16 байт тега GCM — в самом конце файла
    } else {
      await pipeline(Readable.from(lines()), zlib.createGzip({level: 6}), out);
    }
    await c.query('commit');
    fs.renameSync(tmp, file);
    const info: BackupInfo = {name, size: fs.statSync(file).size, rows, files, ms: Date.now() - t0};
    if (source === 'auto' || source === 'admin') info.offsite = await sendOffsite(file, name).catch((e) => 'ошибка Telegram: ' + String(e?.message || e).slice(0, 200));
    await q('insert into backup_log(kind, source, name, size, rows, files, ms, offsite) values ($1, $2, $3, $4, $5, $6, $7, $8)',
      ['backup', source, name, info.size, rows, files, info.ms, info.offsite ?? null]).catch(() => {});
    prune();
    console.log(`[backup] ${name}: ${rows} строк, ${files} файлов, ${(info.size / 1024).toFixed(0)} КБ за ${info.ms} мс${info.offsite ? ' · ' + info.offsite : ''}`);
    return info;
  } catch (e: any) {
    await c.query('rollback').catch(() => {});
    fs.rmSync(tmp, {force: true});
    await q('insert into backup_log(kind, source, name, ok, error, ms) values ($1, $2, $3, false, $4, $5)', ['backup', source, name, String(e?.message || e).slice(0, 500), Date.now() - t0]).catch(() => {});
    throw e;
  } finally {
    c.release();
    busy = false;
  }
}

/** Хранить только BACKUP_KEEP последних копий (загруженные вручную и «перед восстановлением» — тоже считаются) */
function prune() {
  const keep = backupKeep();
  const l = listBackups();
  for (const b of l.slice(keep)) fs.rmSync(path.join(BACKUP_DIR, b.name), {force: true});
}

export function listBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs.readdirSync(BACKUP_DIR).filter((f) => NAME_RE.test(f)).map((name) => {
    const st = fs.statSync(path.join(BACKUP_DIR, name));
    return {name, size: st.size, at: st.mtimeMs, encrypted: name.endsWith('.enc')};
  }).sort((a, b) => b.at - a.at);
}

/** Копия во внешнее хранилище: Telegram-бот (BACKUP_TG_TOKEN + BACKUP_TG_CHAT), до 50 МБ */
async function sendOffsite(file: string, name: string) {
  const t = tg();
  if (!t) return undefined;
  const size = fs.statSync(file).size;
  if (size > 49 * 1024 * 1024) return 'не отправлено в Telegram: файл больше 50 МБ';
  const fd = new FormData();
  fd.append('chat_id', t.chat);
  fd.append('caption', `KONTRA · резервная копия ${new Date().toLocaleString('ru-RU', {timeZone: 'Europe/Moscow'})} МСК${password() ? ' · зашифрована' : ''}`);
  fd.append('document', new Blob([fs.readFileSync(file)]), name);
  const r = await fetch(`https://api.telegram.org/bot${t.token}/sendDocument`, {method: 'POST', body: fd});
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok || !j.ok) throw new Error(j.description || `HTTP ${r.status}`);
  return 'отправлено в Telegram';
}

/* ---------------- проверка и восстановление ---------------- */
export type BackupCheck = {at: string; source: string; rows: number; files: number; counts: Record<string, number>; migrations: string[]};

/** Прочитать копию целиком и убедиться, что она не обрезана и пароль верный (база не трогается) */
export async function verifyBackup(file: string, pass?: string): Promise<BackupCheck> {
  const rl = await openLines(file, pass);
  let head: any = null, end: any = null, n = 0, f = 0;
  try {
    for await (const line of rl) {
      if (!line) continue;
      if (end) throw new Error('Данные после контрольной строки — файл повреждён');
      const j = JSON.parse(line);
      if (!head) { if (j.kontra !== 'backup' || j.v !== 1) throw new Error('Это не резервная копия KONTRA'); head = j; continue; }
      if (j.end) { end = j; continue; }
      if (j.t) { if (!head.tables[j.t]) throw new Error('Неизвестная таблица в копии: ' + j.t); n++; }
      else if (j.f) f++;
    }
  } catch (e: any) {
    if (e instanceof SyntaxError || /unexpected end|incorrect header|invalid/i.test(String(e?.message))) throw new Error('Файл повреждён или это не копия KONTRA');
    throw e;
  }
  if (!head) throw new Error('Пустой файл');
  if (!end || end.rows !== n || end.files !== f) throw new Error('Копия обрезана (нет контрольной строки или не сходится число строк)');
  return {at: head.at, source: head.source, rows: n, files: f, counts: end.counts || {}, migrations: head.migrations || []};
}

/** Восстановить базу из копии: всё в одной транзакции — либо полностью, либо никак. Перед этим — копия текущего состояния */
export async function restoreBackup(file: string, o: {pass?: string; safety?: boolean; source?: string} = {}) {
  const t0 = Date.now();
  const chk = await verifyBackup(file, o.pass); // сначала полностью проверяем файл
  const cur = (await q('select name from schema_migrations')).rows.map((r) => r.name);
  const newer = chk.migrations.filter((m) => !cur.includes(m));
  if (newer.length) throw new Error(`Копия сделана более новой версией сайта (миграции ${newer.join(', ')}). Сначала обновите сайт`);
  const safety = o.safety !== false ? await createBackup('pre-restore') : null;
  if (busy) throw new Error('Копия уже создаётся или идёт восстановление');
  busy = true;
  const c = await pool.connect();
  let rows = 0;
  const files: {f: string; b64: string}[] = [];
  try {
    const sc = await schema(c);
    await c.query('begin');
    const all = sc.order.filter((t) => !['schema_migrations', 'backup_log'].includes(t));
    // sessions тоже очищаются: после восстановления все входят заново
    await c.query(`truncate table ${all.map(qi).join(', ')} restart identity cascade`);
    const rl = await openLines(file, o.pass);
    let head: any = null, cur: string | null = null, batch: string[] = [];
    let selfFix: string[] = [];
    const flush = async () => {
      if (!cur || !batch.length) return;
      const have = new Set(sc.cols[cur] || []);
      const cols = (head.tables[cur] as string[]).filter((x) => have.has(x));
      const self = new Set(sc.self[cur] || []);
      const sel = cols.map((x) => (self.has(x) ? 'null' : qi(x))).join(', ');
      await c.query(`insert into ${qi(cur)} (${cols.map(qi).join(', ')}) select ${sel} from json_populate_recordset(null::${qi(cur)}, $1::json)`, ['[' + batch.join(',') + ']']);
      if (self.size) selfFix.push(...batch);
      rows += batch.length; batch = [];
    };
    const finishTable = async () => {
      await flush();
      // самоссылки (кто кого пригласил) — когда все строки таблицы уже на месте
      if (cur && selfFix.length && sc.pk[cur]) {
        const pk = sc.pk[cur], self = sc.self[cur];
        for (let i = 0; i < selfFix.length; i += 2000) {
          await c.query(`update ${qi(cur)} t set ${self.map((x) => `${qi(x)} = j.${qi(x)}`).join(', ')} from json_populate_recordset(null::${qi(cur)}, $1::json) j
            where ${pk.map((k) => `t.${qi(k)} = j.${qi(k)}`).join(' and ')} and (${self.map((x) => `j.${qi(x)} is not null`).join(' or ')})`, ['[' + selfFix.slice(i, i + 2000).join(',') + ']']);
        }
      }
      selfFix = [];
    };
    for await (const line of rl) {
      if (!line) continue;
      if (!head) { head = JSON.parse(line); continue; }
      if (line.startsWith('{"t":')) {
        const k = line.indexOf(',"r":');
        const t = JSON.parse(line.slice(5, k));
        if (t !== cur) { await finishTable(); cur = t; }
        if (!sc.cols[t] || SKIP.has(t)) continue; // таблицы, которой больше нет, — пропускаем
        batch.push(line.slice(k + 5, -1));
        if (batch.length >= 1000) await flush();
      } else {
        const j = JSON.parse(line);
        if (j.f) files.push(j);
      }
    }
    await finishTable();
    // счётчики id — дальше максимума из копии
    for (const s of sc.serial) {
      if (SKIP.has(s.t)) continue;
      await c.query(`select setval(pg_get_serial_sequence($1, $2), coalesce((select max(${qi(s.c)}) from ${qi(s.t)}), 0) + 1, false)`, [s.t, s.c]);
    }
    await c.query('commit');
  } catch (e: any) {
    await c.query('rollback').catch(() => {});
    await q('insert into backup_log(kind, source, name, ok, error, ms) values ($1, $2, $3, false, $4, $5)', ['restore', o.source || 'admin', path.basename(file), String(e?.message || e).slice(0, 500), Date.now() - t0]).catch(() => {});
    throw new Error('Восстановление отменено, база не изменилась: ' + (e?.message || e));
  } finally {
    c.release();
    busy = false;
  }
  fs.mkdirSync(UPLOADS, {recursive: true});
  for (const x of files) if (/^[\w.-]+$/.test(x.f)) fs.writeFileSync(path.join(UPLOADS, x.f), Buffer.from(x.b64, 'base64'));
  const ms = Date.now() - t0;
  await q('insert into backup_log(kind, source, name, rows, files, ms) values ($1, $2, $3, $4, $5, $6)', ['restore', o.source || 'admin', path.basename(file), rows, files.length, ms]).catch(() => {});
  console.log(`[backup] восстановлено из ${path.basename(file)}: ${rows} строк, ${files.length} файлов за ${ms} мс`);
  return {rows, files: files.length, ms, safety: safety?.name, at: chk.at};
}

/** Планировщик автокопий: раз в 10 минут проверяет, прошло ли BACKUP_HOURS с последней удачной */
export function startBackups() {
  const h = backupHours();
  if (!h) { console.log('[backup] автокопии выключены (BACKUP_HOURS=0)'); return; }
  const check = async () => {
    try {
      const r = (await q(`select max(created_at) filter (where ok) ok_at, max(created_at) tried_at from backup_log where kind = 'backup' and source = 'auto'`)).rows[0];
      const now = Date.now(), okAt = r?.ok_at ? new Date(r.ok_at).getTime() : 0, triedAt = r?.tried_at ? new Date(r.tried_at).getTime() : 0;
      // на бесплатном Render диск чистится при перезапуске — если файла последней копии нет, делаем новую
      const lost = okAt && !listBackups().some((b) => b.at >= okAt - 60_000);
      if ((now - okAt >= h * 3600_000 || lost) && now - triedAt >= 30 * 60_000 && !busy) await createBackup('auto');
    } catch (e: any) { console.error('[backup]', e.message); }
  };
  setTimeout(check, Number(process.env.BACKUP_DELAY_MS ?? 120_000)).unref();
  setInterval(check, 10 * 60_000).unref();
  console.log(`[backup] автокопии базы: каждые ${h} ч, хранить ${backupKeep()}, папка ${path.relative(ROOT, BACKUP_DIR)}${password() ? ', с шифрованием' : ''}${tg() ? ', копия в Telegram' : ''}`);
}
