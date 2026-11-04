import type http from 'node:http';
import {WebSocketServer, type WebSocket} from 'ws';
import {q} from './db';
import {cfg, priceOf, publicCfg, snapshot} from './core';
import {uidFromCookie, uidFromToken} from './auth';
import {ms, pick} from './util';
import {CASES, CASE} from '../src/data/catalog';
import {BOTS} from '../src/data/bots';
import {randomByOdds} from '../src/lib/chances';
import {catalogVersion} from './catalogLive';

/* WebSocket /ws: онлайн, live-лента дропов, батлы, обновления аккаунта и настроек — в реальном времени для всех вкладок */
type Sock = WebSocket & {uid?: number; alive?: boolean};
export type Drop = {id: string; skin: string; caseId: string; src: string; user: {id: string; name: string; avatar: string}; at: number};

const wss = new WebSocketServer({noServer: true});
const socks = new Set<Sock>();
const ring: Drop[] = [];
let opened = 0, fakeOnline = 3812, fakeOpened = 1284917;
let battlesView: () => any[] = () => [];
export const setBattlesView = (f: () => any[]) => { battlesView = f; };

const send = (w: Sock, m: unknown) => { if (w.readyState === 1) w.send(typeof m === 'string' ? m : JSON.stringify(m)); };
export const broadcast = (m: unknown) => { const s = JSON.stringify(m); for (const w of socks) send(w, s); };
export const sendTo = (uid: number, m: unknown) => { const s = JSON.stringify(m); for (const w of socks) if (w.uid === uid) send(w, s); };
export const isOnline = (uid: number) => { for (const w of socks) if (w.uid === uid) return true; return false; };
export const realOnline = () => new Set([...socks].map((w) => w.uid ?? w)).size;
const online = () => realOnline() + (cfg.fake ? fakeOnline : 0);
const openedTotal = () => opened + (cfg.fake ? fakeOpened : 0);

/** Отправить игроку свежий снимок аккаунта (баланс, инвентарь, выводы…) во все его вкладки */
export async function pushMe(uid: number) {
  if (![...socks].some((w) => w.uid === uid)) return;
  sendTo(uid, {t: 'me', me: await snapshot(uid)});
}
export const pushCfg = () => broadcast({t: 'cfg', cfg: publicCfg()});

function addDrop(d: Drop) {
  ring.unshift(d);
  ring.length = Math.min(ring.length, 40);
  if (d.src === 'case' || d.src === 'gold') d.user.id.startsWith('u') ? opened++ : fakeOpened++;
  broadcast({t: 'drop', d, opened: openedTotal()});
}

/** Дроп игрока: в БД сразу, в ленту — после анимации, чтобы лента не спойлерила результат */
export async function feedDrop(user: {id: number; name: string; avatar: string}, skin: string, caseId: string | null, src: string, delay = 0) {
  const r = (await q('insert into drops(user_id, skin_id, case_id, src) values ($1, $2, $3, $4) returning id', [user.id, skin, caseId, src])).rows[0];
  const d: Drop = {id: 'r' + r.id, skin, caseId: caseId || '', src, user: {id: 'u' + user.id, name: user.name, avatar: user.avatar}, at: Date.now() + delay};
  setTimeout(() => addDrop(d), delay);
}

// ---------- фейковая активность (переключатель в админке) ----------
const FEED_CASES = () => CASES.filter((c) => c.id !== 'gold' && !cfg.hidden[c.id]);
function botDrop(at = Date.now()): Drop {
  const b = pick(BOTS);
  const x = Math.random();
  const src = x < 0.74 ? 'case' : x < 0.84 ? 'upgrade' : x < 0.93 ? 'battle' : x < 0.985 ? 'contract' : 'gold';
  const pool = FEED_CASES();
  const W = pool.map((c) => (c.off ? 0.35 : 1) / Math.sqrt(Math.max(priceOf(c.id), 20)));
  let r = Math.random() * W.reduce((a, b) => a + b, 0), i = 0;
  while (r > W[i] && i < W.length - 1) { r -= W[i]; i++; }
  const c = src === 'gold' ? CASE.gold : pool[i];
  const skin = randomByOdds(c.id, priceOf(c.id), cfg.rtp, Math.pow(Math.random(), src === 'upgrade' ? 1.6 : 1.15));
  return {id: 'f' + Math.random().toString(36).slice(2, 10), skin, caseId: c.id, src, user: {id: b.id, name: b.name, avatar: b.avatar}, at};
}
function fakeLoop() {
  if (cfg.fake) addDrop(botDrop());
  setTimeout(fakeLoop, 1200 + Math.random() * 2600);
}

export async function startHub(server: http.Server) {
  opened = (await q('select count(*)::int n from case_opens')).rows[0].n;
  const last = (await q('select d.*, u.name, u.avatar from drops d join users u on u.id = d.user_id order by d.id desc limit 40')).rows;
  const real: Drop[] = last.map((d) => ({id: 'r' + d.id, skin: d.skin_id, caseId: d.case_id || '', src: d.src, user: {id: 'u' + d.user_id, name: d.name, avatar: d.avatar}, at: ms(d.created_at)}));
  const fake = cfg.fake ? Array.from({length: 24}, (_, i) => botDrop(Date.now() - i * 9000 - 4000)) : [];
  ring.push(...[...real, ...fake].sort((a, b) => b.at - a.at).slice(0, 40));
  setTimeout(fakeLoop, 1500);
  setInterval(() => {
    fakeOnline = Math.max(2800, Math.min(5200, fakeOnline + Math.round((Math.random() - 0.47) * 24)));
    broadcast({t: 'online', n: online()});
  }, 4000);

  server.on('upgrade', async (req, sock, head) => {
    if (!req.url?.startsWith('/ws')) return sock.destroy();
    // фронтенд на другом домене передаёт токен сессии в ?t= (cookie туда не доходят)
    const qt = new URL(req.url, 'http://x').searchParams.get('t')?.slice(0, 128);
    const s = await (qt ? uidFromToken(qt) : uidFromCookie(req.headers.cookie)).catch(() => undefined);
    wss.handleUpgrade(req, sock, head, (ws: Sock) => {
      ws.uid = s?.uid;
      ws.alive = true;
      socks.add(ws);
      ws.on('pong', () => { ws.alive = true; });
      ws.on('close', () => socks.delete(ws));
      ws.on('error', () => socks.delete(ws));
      ws.on('message', (m) => { if (String(m) === 'ping') send(ws, '{"t":"pong"}'); });
      send(ws, {t: 'hello', online: online(), opened: openedTotal(), drops: ring.filter((d) => d.at <= Date.now()), battles: battlesView(), cfg: publicCfg(), cv: catalogVersion(), now: Date.now()});
    });
  });
  setInterval(() => {
    for (const w of socks) {
      if (!w.alive) { w.terminate(); socks.delete(w); continue; }
      w.alive = false;
      try { w.ping(); } catch {}
    }
  }, 30000);
}
