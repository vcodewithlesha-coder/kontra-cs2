import React, {useState} from 'react';
import {Link} from 'react-router-dom';
import {motion} from 'framer-motion';
import clsx from 'clsx';
import {levelInfo, requireAuth, useStore, useUI} from '../store';
import {LEVELS, QUESTS} from '../lib/rules';
import {api, errToast} from '../lib/api';
import {caseImg} from '../components/CaseCard';
import {I, Social} from '../components/Icons';
import {SecH, hms, useNow, sleep} from '../components/ui';
import {rub} from '../lib/format';
import {sfx} from '../lib/sound';
import {burstAt} from '../lib/fx';


export default function Bonus() {
  const user = useStore((s) => s.user);
  const xp = useStore((s) => s.xp);
  const daily = useStore((s) => s.daily);
  const stats = useStore((s) => s.stats);
  const claimed = useStore((s) => s.claimed);
  const now = useNow(1000);
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState<{ok: boolean; t: string} | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const li = levelInfo(xp);
  const cd = Math.max(0, 864e5 - (now - daily));

  const [busy, setBusy] = useState<string | null>(null);
  const claim = async (k: string, _r: number, _note: string, el?: HTMLElement | null) => {
    if (!requireAuth() || claimed[k] || busy) return;
    setBusy(k);
    try {
      const res = await api<{amount: number; note: string}>('/claim', {k});
      sfx.coin();
      burstAt(el || null, ['#ffc233', '#fff'], 40);
      useUI.getState().toast(`+${rub(res.amount)} — ${res.note}`, 'gold');
    } catch (e) { errToast(e); } finally { setBusy(null); }
  };
  const social = async (k: string, el: HTMLElement) => {
    if (!requireAuth() || claimed[k]) return;
    setChecking(k);
    await sleep(2200);
    setChecking(null);
    claim(k, 10, k === 'tg' ? 'Подписка на Telegram' : 'Подписка ВКонтакте', el);
  };
  const promo = async () => {
    if (!requireAuth() || !code.trim()) return;
    try {
      const r = await api<{ok: boolean; msg: string}>('/promo/activate', {code});
      setMsg({ok: r.ok, t: r.msg});
      if (r.ok) { sfx.coin(); setCode(''); } else sfx.lose();
    } catch (e) { errToast(e); }
  };

  return (
    <div className="wrap bonus">
      <SecH title="Бонусы" sub="Бесплатный кейс, промокоды, награды за уровень и задания" />
      <div className="bn-top">
        <Link to="/case/daily" className="bn-daily panel glass grain">
          <img src={caseImg('daily')} alt="" />
          <div>
            <b className="disp">Ежедневный кейс</b>
            <p className="mu">Бесплатно раз в 24 часа. Внутри — скины до 1 500 ₽.</p>
            {user && cd > 0 ? <span className="btn btn-ghost"><I.clock className="ico" />{hms(cd)}</span> : <span className="btn btn-or">Открыть бесплатно</span>}
          </div>
        </Link>
        <div className="bn-promo panel glass">
          <b className="disp">Промокод</b>
          <p className="mu">Промокоды на баланс начисляются сразу, на депозит — применяются к следующему пополнению.</p>
          <form className="row" onSubmit={(e) => { e.preventDefault(); promo(); }}>
            <input className="field" placeholder="Введите промокод" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} />
            <button className="btn btn-or">Активировать</button>
          </form>
          {msg && <motion.div initial={{opacity: 0, y: -6}} animate={{opacity: 1, y: 0}} className={clsx('bn-msg', msg.ok ? 'gn' : 'rd')}>{msg.t}</motion.div>}
          <div className="bn-codes"><span className="tape tape-new" style={{position: 'relative', '--r': '-2deg'} as any}>KONTRA · +15%</span><span className="tape tape-awp" style={{position: 'relative', '--r': '2deg'} as any}>START50</span></div>
        </div>
      </div>

      <section className="bn-lv panel glass">
        <div className="bn-lvh">
          <div className="bn-lvn"><span>Уровень</span><b>{li.level}</b></div>
          <div className="grow">
            <div className="row" style={{justifyContent: 'space-between'}}><b className="hud">До уровня {li.level + 1}</b><span className="mu hud">{Math.round(li.cur)} / {li.need} XP</span></div>
            <div className="pbar"><i style={{width: `${li.p * 100}%`}} /></div>
            <small className="mu">1 XP за каждый рубль, потраченный в кейсах, батлах и апгрейдах</small>
          </div>
        </div>
        <div className="bn-track">
          {LEVELS.map((x) => {
            const k = 'lv' + x.l, can = li.level >= x.l, got = claimed[k];
            return (
              <button key={k} className={clsx('bn-node', can && 'can', got && 'got')} onClick={(e) => can && claim(k, x.r, `Награда за ${x.l} уровень`, e.currentTarget)} disabled={!can || got}>
                <span className="bn-l">{x.l}</span>
                <b>{rub(x.r)}</b>
                <small>{got ? 'Получено' : can ? 'Забрать' : <I.lock />}</small>
              </button>
            );
          })}
        </div>
      </section>

      <div className="bn-grid">
        <section className="panel glass bn-q">
          <b className="disp">Задания</b>
          {QUESTS.map((q) => {
            const v = Math.min(q.need, stats[q.stat] || 0), done = v >= q.need, got = claimed[q.k];
            return (
              <div key={q.k} className={clsx('bn-qr', done && 'done')}>
                <div className="grow"><span>{q.t}</span><div className="pbar sm"><i style={{width: `${(v / q.need) * 100}%`}} /></div></div>
                <span className="hud mu">{q.stat === 'deposited' ? rub(v) : v}/{q.stat === 'deposited' ? rub(q.need) : q.need}</span>
                <button className="btn btn-sm btn-gold" disabled={!done || got} onClick={(e) => claim(q.k, q.r, q.t, e.currentTarget)}>{got ? 'Готово' : '+' + rub(q.r)}</button>
              </div>
            );
          })}
        </section>
        <section className="panel glass bn-soc">
          <b className="disp">Подписки</b>
          <p className="mu">Подпишитесь на наши каналы — там раздаём промокоды и анонсируем новые кейсы.</p>
          {[{k: 'tg', n: 'Telegram', i: Social.tg, c: '#2aabee'}, {k: 'vk', n: 'ВКонтакте', i: Social.vk, c: '#0077ff'}].map((s) => (
            <div key={s.k} className="bn-sr" style={{'--sc': s.c} as any}>
              <span className="bn-si"><s.i /></span>
              <div className="grow"><b>{s.n}</b><small className="mu">+10 ₽ за подписку</small></div>
              <button className="btn btn-sm btn-ghost" disabled={!!claimed[s.k] || checking === s.k} onClick={(e) => social(s.k, e.currentTarget)}>{claimed[s.k] ? 'Получено' : checking === s.k ? <><span className="spin" />Проверяем</> : 'Подписаться'}</button>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
