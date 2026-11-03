const B = 'http://127.0.0.1:3000/api';
let cookie = '';
async function api(path, body, method) {
  const r = await fetch(B + path, {method: method || (body ? 'POST' : 'GET'), headers: {'content-type': 'application/json', 'x-kontra': '1', cookie}, body: body ? JSON.stringify(body) : undefined});
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { console.log('ERR', path, r.status, j.error); return j; }
  return j;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const LG = (process.argv[2] || 'tester') + Math.floor(Math.random() * 1e6);
let r = await api('/auth/register', {login: LG, pass: 'secret123', name: LG, code: process.argv[3] || ''});
if (!r.me) { console.log('register failed', r); process.exit(1); }
console.log('login', r.me.user, 'bal', r.me.balance);
r = await api('/deposit', {amount: 5000, method: 'sbp', promo: 'KONTRA'}); console.log('deposit got', r.got, 'bal', r.me.balance, 'wager', r.me.wager);
r = await api('/promo/activate', {code: 'START50'}); console.log('promo', r.ok, r.msg, r.me.balance);
r = await api('/promo/activate', {code: 'START50'}); console.log('promo again', r.ok, r.msg);
r = await api('/cases/kiosk/open', {n: 3, fast: true}); console.log('open', r.results, 'bal', r.me?.balance);
r = await api('/cases/daily/open', {n: 1}); console.log('daily', r.results?.[0]);
r = await api('/cases/daily/open', {n: 1});
const owned = r.me ? r.me.inv : (await api('/state')).me.inv;
const own = owned.filter((x) => x.status === 'owned');
console.log('inv', own.length);
r = await api('/upgrade', {items: [own[0].uid], balance: 10, target: null});
const st = (await api('/state')).me;
r = await api('/items/sell', {uids: [own[0].uid]}); console.log('sell', r.sum, r.me.balance);
r = await api('/contract', {items: own.slice(1, 4).map((x) => x.uid), signature: 'data:image/png;base64,' + 'A'.repeat(300)}); console.log('contract', r.skin, r.no);
r = await api('/market/buy', {skin: 'ak-47-redline.FT'}); console.log('buy', r.uid, r.me?.balance);
r = await api('/battles', {mode: '1v1', cases: ['kiosk', 'kiosk']}); const bid = r.battle?.id; console.log('battle', bid, r.battle?.cost);
r = await api(`/battles/${bid}/bot`, {all: true}); console.log('bot', r.battle?.status, r.battle?.startAt - r.battle?.now);
await sleep(14500);
r = await api(`/battles/${bid}`); console.log('battle after', r.battle.status, r.battle.round, r.battle.winners, r.battle.drops);
const me = (await api('/state')).me;
console.log('stats', me.stats, 'bal', me.balance, 'wager', me.wager, 'fair', me.fair.nonce, me.fair.log.length);
const it = me.inv.find((x) => x.status === 'owned');
r = await api('/withdraw', {uid: it.uid, trade: 'https://steamcommunity.com/tradeoffer/new/?partner=123456&token=abcdEFGH'}); console.log('wd', r.id || r.error);
await sleep(5000);
const m2 = (await api('/state')).me; console.log('wd status', m2.wds[0]?.status);
if (m2.wds[0]?.status === 'sent') { r = await api(`/withdrawals/${m2.wds[0].id}/accept`, {}); console.log('accepted', r.me?.wds[0].status, r.me?.stats.withdrawn); }
r = await api('/fair/client', {client: 'myseed'}); console.log('fair', r.me.fair.client, r.me.fair.prev?.nonce);
r = await api('/me', {name: 'Satoru', avatar: 'avatars/a03.webp'}, 'PATCH'); console.log('patch', r.me?.user.name, r.me?.user.avatar);
r = await api('/claim', {k: 'lv2'}); console.log('claim', r.amount, r.error);
r = await api('/admin/stats'); console.log('admin', r.depToday, r.opened, r.rtp, r.users);

// --- соц. функции и партнёрка ---
const myId = me.user.id;
r = await api('/me/profile', {bio: 'тестовый игрок', accent: '#3be38b', cover: 'g-ember', frame: 'steel', badges: ['opener'], showcase: [it?.uid].filter(Boolean)}, 'PATCH'); console.log('profile', r.me?.profile || r.error);
r = await api('/users/' + myId); console.log('pub', r.name, r.level, 'badges', r.badges?.map((b) => b.id + ':' + b.tier).join(','), 'shown', r.shown, 'rel', r.relation);
r = await api('/users/' + myId + '/history'); console.log('history', r.list?.length, r.list?.slice(0, 3).map((x) => x.type));
r = await api('/ref'); console.log('ref', r.code, r.pct, r.tiers?.length);
const code = r.code;
r = await api('/ref/code', {code: 'T' + LG.slice(-10)}); console.log('ref code', r.me?.social.refCode || r.error);
const savedCookie = cookie; cookie = '';
const LG2 = 'friend' + Math.floor(Math.random() * 1e6);
r = await api('/auth/register', {login: LG2, pass: 'secret123', name: LG2, code: 'T' + LG.slice(-10)}); console.log('ref reg', r.me?.social.referred, r.me?.social.refBonusLeft);
r = await api('/deposit', {amount: 1000, method: 'sbp'}); console.log('ref dep got', r.got);
const fid = r.me.user.id;
r = await api('/friends/' + myId, {action: 'add'}); console.log('friend add', r.relation);
const c2 = cookie; cookie = savedCookie;
r = await api('/state'); console.log('friendReqs', r.me.social.friendReqs, 'refBalance', r.me.social.refBalance);
r = await api('/friends'); console.log('incoming', r.incoming?.map((x) => x.name));
r = await api('/friends/' + fid, {action: 'accept'}); console.log('accept', r.relation);
r = await api('/ref'); console.log('ref after', r.refs, r.active, r.balance, r.list?.[0]?.brought);
if (r.balance >= 1) { r = await api('/ref/claim', {}); console.log('claim ref', r.got); }
r = await api('/users?q=' + LG2.slice(0, 8)); console.log('search', r.list?.length);
