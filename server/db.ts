import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {fileURLToPath} from 'node:url';

/* PostgreSQL: DATABASE_URL (свой сервер / Docker) или встроенный Postgres в ./data/pg */
pg.types.setTypeParser(1700, (v) => parseFloat(v)); // numeric → number
pg.types.setTypeParser(20, (v) => parseInt(v, 10)); // bigint → number

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export let pool: pg.Pool;
let embedded: any = null;

async function startEmbedded() {
  const {default: EmbeddedPostgres} = await import('embedded-postgres');
  const dir = path.resolve(ROOT, process.env.PG_DIR || 'data/pg');
  const port = +(process.env.PG_PORT || 5433);
  fs.mkdirSync(path.dirname(dir), {recursive: true});
  embedded = new EmbeddedPostgres({
    databaseDir: dir, user: 'kontra', password: 'kontra', port, persistent: true,
    // UTF-8 и локаль C: иначе на Windows с русской локалью база создаётся в WIN1251
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (e: unknown) => { const s = String(e); if (!/database system is ready|checkpoint/i.test(s)) console.error('[pg]', s.trim().slice(0, 300)); },
  });
  const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'));
  if (fresh) { console.log('[db] Первый запуск: создаём встроенную базу PostgreSQL в', dir); await embedded.initialise(); }
  // если прошлый запуск упал, может остаться lock-файл
  const pid = path.join(dir, 'postmaster.pid');
  if (fs.existsSync(pid)) { try { fs.unlinkSync(pid); } catch {} }
  await embedded.start();
  if (fresh) await embedded.createDatabase('kontra');
  else await embedded.createDatabase('kontra').catch(() => {});
  return `postgres://kontra:kontra@127.0.0.1:${port}/kontra`;
}

export async function initDb() {
  const url = process.env.DATABASE_URL || (await startEmbedded());
  // облачные базы (Render external, Neon, Supabase) просят SSL: DATABASE_SSL=1
  const ssl = /^(1|true|require)$/i.test(process.env.DATABASE_SSL || '') ? {rejectUnauthorized: false} : undefined;
  pool = new pg.Pool({connectionString: url, max: Number(process.env.PG_POOL) || 12, ssl});
  pool.on('error', (e) => console.error('[db] pool', e.message));
  await pool.query('select 1');
  console.log('[db] PostgreSQL:', process.env.DATABASE_URL ? url.replace(/:[^:@/]+@/, ':***@') : `встроенный, порт ${process.env.PG_PORT || 5433}`);
  await migrate();
}

export async function stopDb() {
  try { await pool?.end(); } catch {}
  if (embedded) { try { await embedded.stop(); } catch {} }
}

async function migrate() {
  await pool.query('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  const done = new Set((await pool.query('select name from schema_migrations')).rows.map((r) => r.name));
  const dir = path.join(ROOT, 'server', 'migrations');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql')).sort()) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await tx(async (c) => {
      await c.query(sql);
      await c.query('insert into schema_migrations(name) values ($1)', [f]);
    });
    console.log('[db] миграция применена:', f);
  }
}

export type Q = pg.PoolClient | pg.Pool;
/** Транзакция: всё или ничего. Внутри — блокировки строк FOR UPDATE */
export async function tx<T>(fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    const r = await fn(c);
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback').catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
export const q = <R extends pg.QueryResultRow = any>(sql: string, args?: any[]) => pool.query<R>(sql, args);
export const one = async <R extends pg.QueryResultRow = any>(c: Q, sql: string, args?: any[]) => (await c.query<R>(sql, args)).rows[0] as R | undefined;
