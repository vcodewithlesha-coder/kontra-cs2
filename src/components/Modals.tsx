import React, {useEffect, useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Link, useNavigate} from 'react-router-dom';
import clsx from 'clsx';
import {Modal, Counter, Rays, copy, sleep, Ava} from './ui';
import {I, SteamLogo} from './Icons';
import ItemCard from './ItemCard';
import {BASE, CASE, CASES_OF, RARITY, SKIN, SKIN_CAT, WEARS, caseImg, fullName, variantOf, wearName} from '../data/catalog';
import {levelInfo, useStore, useUI, wdBlock, type Wd} from '../store';
import {api, errToast} from '../lib/api';
import {loginLocal, register, savedSteam, steamDemoLogin, steamLogin, type SavedSteam} from '../lib/session';
import {DEP_MAX, DEP_METHODS, OFFER_TTL, TRADE_RE, tierBonus} from '../lib/rules';
import {now} from '../lib/live';
import {pct, rub, uid, dateTime} from '../lib/format';
import {sfx} from '../lib/sound';
import {confetti, burst} from '../lib/fx';
import {siteUrl} from '../lib/net';

export default function Modals() {
  const modal = useUI((s) => s.modal);
  return (
    <AnimatePresence>
      {modal === 'login' && <LoginModal key="login" />}
      {modal === 'welcome' && <WelcomeModal key="welcome" />}
      {modal === 'deposit' && <DepositModal key="dep" />}
      {modal === 'withdraw' && <WithdrawModal key="wd" />}
      {modal === 'item' && <ItemModal key="item" />}
    </AnimatePresence>
  );
}

/* ============================== ВХОД: STEAM / ЛОГИН / РЕГИСТРАЦИЯ ============================== */
/** Шаги «рукопожатия» со Steam. Демо-режим: аккаунт выдаётся сразу; openid — дальше настоящий steamcommunity.com */
const HANDOFF = ['Открываем защищённое окно Steam', 'Steam подтверждает вход', 'Получаем профиль и SteamID', 'Синхронизируем инвентарь CS2', 'Создаём аккаунт KONTRA'];
const HANDOFF_BACK = [...HANDOFF.slice(0, 4), 'Восстанавливаем сессию'];
const HANDOFF_OPENID = ['Открываем защищённое окно Steam', 'Переходим на steamcommunity.com'];
/** Код приглашения из реферальной ссылки (/r/КОД) хранится в cookie — его прочитает сервер при регистрации через Steam */
export const savedRef = () => decodeURIComponent(document.cookie.match(/(?:^|; )kontra_ref=([^;]*)/)?.[1] || '');
export const saveRef = (code: string) => {
  document.cookie = code ? `kontra_ref=${encodeURIComponent(code)}; path=/; max-age=${30 * 86400}; samesite=lax` : 'kontra_ref=; path=/; max-age=0';
};

function AgeCheck({age, setAge, close}: {age: boolean; setAge: (v: boolean) => void; close: () => void}) {
  return (
    <label className={clsx('chk', age && 'on')}>
      <input type="checkbox" checked={age} onChange={(e) => setAge(e.target.checked)} />
      <i><I.check /></i>
      <span>Мне исполнилось 18 лет, я принимаю <Link to="/support#terms" onClick={close}>Пользовательское соглашение</Link></span>
    </label>
  );
}

function LoginModal() {
  const close = useUI((s) => s.close);
  const cfg = useStore((s) => s.cfg);
  const demo = cfg.steamMode !== 'openid';
  const [form, setForm] = useState<'login' | 'reg'>('login');
  const [step, setStep] = useState<'start' | 'hand' | 'done'>('start');
  const [age, setAge] = useState(true);
  const [hand, setHand] = useState(0);
  const [steps, setSteps] = useState<string[]>(HANDOFF);
  const [saved, setSaved] = useState<SavedSteam | null>(null);
  const [back, setBack] = useState(false);
  const [f, setF] = useState({login: '', name: '', pass: '', pass2: '', code: savedRef()});
  const [showCode, setShowCode] = useState(!!savedRef() || cfg.inviteOnly);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => { setF({...f, [k]: e.target.value}); setErr(''); };
  useEffect(() => { if (demo) savedSteam().then(setSaved, () => {}); }, [demo]);

  /** Анимация рукопожатия; в демо-режиме параллельно идёт запрос — ждём и то, и другое */
  const steam = async (fresh = false) => {
    if (!age) { setErr('Подтвердите, что вам есть 18 лет'); sfx.lose(); return; }
    const reuse = demo && !!saved && !fresh;
    if (cfg.inviteOnly && !reuse && !f.code.trim()) { setErr('Регистрация только по приглашениям — введите код'); setShowCode(true); return; }
    saveRef(f.code.trim());
    sfx.click();
    const list = !demo ? HANDOFF_OPENID : reuse ? HANDOFF_BACK : HANDOFF;
    setSteps(list); setHand(0); setStep('hand'); setErr('');
    const req = demo ? steamDemoLogin(f.code.trim(), fresh).then((r) => ({ok: true as const, r}), (e: any) => ({ok: false as const, e})) : null;
    for (let i = 0; i < list.length; i++) { setHand(i); sfx.tick(1.2); await sleep(demo ? 430 + Math.random() * 280 : 520); }
    if (!req) { steamLogin(); return; }
    const res = await req;
    if (!res.ok) { setStep('start'); setErr(res.e?.message || 'Не удалось войти'); sfx.lose(); return; }
    setHand(list.length);
    await sleep(250);
    useStore.getState().applyMe((res.r as any).me, true);
    saveRef('');
    setBack(!res.r.created);
    sfx.win(3);
    setStep('done');
    if (res.r.created) setTimeout(() => confetti(), 200);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (form === 'reg') {
      if (!age) { setErr('Подтвердите, что вам есть 18 лет'); return; }
      if (f.pass !== f.pass2) { setErr('Пароли не совпадают'); return; }
    }
    setBusy(true);
    try {
      if (form === 'login') {
        await loginLocal(f.login, f.pass);
        const me = useStore.getState().user;
        useUI.getState().toast(`С возвращением, ${me?.name}!`, 'ok');
        close();
      } else {
        await register(f.login, f.pass, f.name, f.code.trim());
        saveRef('');
        sfx.win(3);
        setBack(false);
        setStep('done');
        setTimeout(() => confetti(), 200);
      }
    } catch (e: any) { setErr(e.message); sfx.lose(); } finally { setBusy(false); }
  };
  const two = cfg.guestLogin;

  return (
    <Modal onClose={close} w={step === 'done' ? 520 : two ? 860 : 560} className="m-login m-auth" hz="#66c0f4">
      <AnimatePresence mode="wait">
        {step === 'start' && (
          <motion.div key="s" className="au" initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0, y: -10}}>
            <div className="lg-top">
              <img src="brand/emblem.webp" alt="" className="lg-emb" />
              <div>
                <h3>{saved ? 'С возвращением' : 'Вход и регистрация'}</h3>
                <p className="mu">{demo ? 'Нажмите «Войти через Steam» — аккаунт со SteamID, ником и аватаром создастся автоматически. Этот браузер запомнит его.' : 'Аккаунт создаётся при первом входе через Steam. Пароль от Steam вводится только на сайте Steam — мы его не видим.'}{two && ' Или войдите по логину и паролю.'}</p>
              </div>
            </div>
            <div className={clsx('au-grid', !two && 'one')}>
              <section className="au-steam">
                {saved ? (
                  <div className="lg-saved">
                    <Ava src={saved.avatar} size={46} />
                    <div className="grow"><b>{saved.name}</b><small className="mu">SteamID {saved.steam}</small></div>
                    <span className="chip" style={{'--cc': 'var(--gn)'} as any}>Последний вход</span>
                  </div>
                ) : (
                  <ul className="lg-perks">
                    <li><I.gift />Бесплатный кейс каждые 24 часа</li>
                    <li><I.ticket />Промокод START50 — 50 ₽ на баланс</li>
                    <li><I.steamTrade />Вывод скинов в Steam за пару минут</li>
                  </ul>
                )}
                {!saved && (showCode ? (
                  <div className="lg-code"><I.ticket className="ico" /><input className="field" value={f.code} onChange={set('code')} placeholder={cfg.inviteOnly ? 'Код приглашения (обязательно)' : 'Код приглашения или партнёра'} maxLength={32} /></div>
                ) : <button className="lg-link" onClick={() => setShowCode(true)}>Есть код приглашения?</button>)}
                <AgeCheck age={age} setAge={setAge} close={close} />
                {err && <div className="lg-err">{err}</div>}
                <button className="btn btn-steam btn-xl lg-btn" onClick={() => steam()} disabled={!age}><SteamLogo className="ico" style={{width: 26, height: 26}} />{saved ? 'Продолжить через Steam' : 'Войти через Steam'}</button>
                {saved && <button className="lg-link au-other" onClick={() => steam(true)}>Войти другим аккаунтом Steam</button>}
                <div className="lg-safe"><I.shield className="ico" />{demo ? 'Демо-вход: без пароля, аккаунт выдаётся за секунду' : 'Безопасный вход по протоколу Steam OpenID'}</div>
              </section>
              {two && <div className="au-or"><span>или</span></div>}
              {two && (
                <section className="au-form">
                  <div className="lg-tabs two">
                    {([['login', 'Вход'], ['reg', 'Регистрация']] as const).map(([k, l]) => <button key={k} className={clsx(form === k && 'on')} onClick={() => { setForm(k); setErr(''); sfx.click(); }}>{k === 'login' ? <I.user /> : <I.userPlus />}{l}</button>)}
                  </div>
                  <form className="lg-form" onSubmit={submit}>
                    <input className="field" value={f.login} onChange={set('login')} placeholder="Логин" autoComplete="username" maxLength={20} />
                    {form === 'reg' && <input className="field" value={f.name} onChange={set('name')} placeholder="Ник на сайте (можно потом сменить)" maxLength={24} />}
                    <input className="field" type="password" value={f.pass} onChange={set('pass')} placeholder="Пароль" autoComplete={form === 'reg' ? 'new-password' : 'current-password'} />
                    {form === 'reg' && <input className="field" type="password" value={f.pass2} onChange={set('pass2')} placeholder="Пароль ещё раз" autoComplete="new-password" />}
                    {form === 'reg' && <input className="field" value={f.code} onChange={set('code')} placeholder={cfg.inviteOnly ? 'Код приглашения (обязательно)' : 'Код приглашения (необязательно)'} maxLength={32} />}
                    <button className="btn btn-or btn-lg" disabled={busy}>{busy ? <span className="spin" /> : null}{form === 'reg' ? 'Создать аккаунт' : 'Войти'}</button>
                    <small className="mu">{form === 'login' ? <>Нет аккаунта? <button type="button" className="lg-link" onClick={() => setForm('reg')}>Зарегистрироваться</button></> : <>Уже есть аккаунт? <button type="button" className="lg-link" onClick={() => setForm('login')}>Войти</button></>}</small>
                  </form>
                </section>
              )}
            </div>
          </motion.div>
        )}
        {step === 'hand' && (
          <motion.div key="h" className="hand" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
            <div className="hand-row">
              <motion.div className="hand-node k" initial={{x: -40, opacity: 0}} animate={{x: 0, opacity: 1}}><img src="brand/emblem.webp" alt="" /></motion.div>
              <div className="hand-wire"><i /><i /><i /><i /><span className="hand-lock"><I.lock /></span></div>
              <motion.div className="hand-node s" initial={{x: 40, opacity: 0}} animate={{x: 0, opacity: 1}}><SteamLogo /></motion.div>
            </div>
            {!demo && <div className="hand-url"><I.lock className="ico" /><span>https://<b>steamcommunity.com</b>/openid/login</span></div>}
            <ul className="hand-steps">
              {steps.map((x, i) => <li key={x} className={clsx(i < hand && 'ok', i === hand && 'cur')}><span className="hs-i">{i < hand ? <I.check /> : i === hand ? <span className="spin" /> : null}</span>{x}</li>)}
            </ul>
            <div className="hand-bar"><i style={{width: `${(Math.min(hand, steps.length) / steps.length) * 100}%`}} /></div>
          </motion.div>
        )}
        {step === 'done' && <WelcomeBody key="d" back={back} />}
      </AnimatePresence>
    </Modal>
  );
}

/** Экран «Добро пожаловать / С возвращением»: SteamID, трейд-ссылка или логин, код приглашения, промокод START50 */
function WelcomeBody({back}: {back?: boolean}) {
  const close = useUI((s) => s.close);
  const user = useStore((s) => s.user);
  const social = useStore((s) => s.social);
  const usedPromos = useStore((s) => s.usedPromos);
  const refBonus = useStore((s) => s.cfg.refBonus);
  const [promo, setPromo] = useState<string | null>(null);
  if (!user) return null;
  const promoUsed = usedPromos.includes('START50');
  return (
    <motion.div className="welcome" initial={{opacity: 0, scale: 0.95}} animate={{opacity: 1, scale: 1}}>
      <Rays color="#ff5a1f" className="wl-rays" />
      <motion.div className="wl-ava" initial={{scale: 0, rotate: -20}} animate={{scale: 1, rotate: 0}} transition={{type: 'spring', delay: 0.1}}>
        <img src={user.avatar} alt="" />
      </motion.div>
      <h3>{back ? 'С возвращением,' : 'Добро пожаловать,'}<br /><span className="or">{user.name}</span></h3>
      <div className="wl-card">
        {user.guest ? <div><small>Логин</small><b>{social.login}</b></div> : <div><small>SteamID64</small><b>{user.steam}</b><button className="wl-cp" onClick={() => { copy(user.steam); useUI.getState().toast('SteamID скопирован', 'ok'); }}><I.copy /></button></div>}
        {!user.guest && user.trade && <div><small>Трейд-ссылка</small><b className="ell">{user.trade.replace('https://', '')}</b><button className="wl-cp" onClick={() => { copy(user.trade); useUI.getState().toast('Трейд-ссылка скопирована', 'ok'); }}><I.copy /></button></div>}
        <div><small>Ваш код приглашения</small><b>{social.refCode}</b><button className="wl-cp" onClick={() => { copy(siteUrl('/r/' + social.refCode)); useUI.getState().toast('Ссылка-приглашение скопирована', 'ok'); }}><I.copy /></button></div>
      </div>
      {social.refBonusLeft && <div className="wl-promo done"><I.gift className="ico or" />Вас пригласили: +{refBonus}% к первому пополнению</div>}
      {promoUsed && !promo ? null : !promo ? (
        <button className="wl-promo" onClick={() => api<{msg: string}>('/promo/activate', {code: 'START50'}).then((r) => { setPromo(r.msg); sfx.coin(); }, errToast)}>
          <span className="tape tape-new" style={{'--r': '-3deg', position: 'static'} as any}>START50</span>
          <span>Забрать 50 ₽ на баланс</span><I.arrow className="ico" />
        </button>
      ) : <div className="wl-promo done"><I.check className="ico gn" />{promo}</div>}
      <button className="btn btn-or btn-lg" style={{width: '100%'}} onClick={close}>К кейсам</button>
    </motion.div>
  );
}

function WelcomeModal() {
  const close = useUI((s) => s.close);
  useEffect(() => { const t = setTimeout(() => confetti(), 250); return () => clearTimeout(t); }, []);
  return (
    <Modal onClose={close} w={520} className="m-login" hz="#ff5a1f">
      <WelcomeBody />
    </Modal>
  );
}

/* ============================== ПОПОЛНЕНИЕ ============================== */
const LOOK: Record<string, {sub: string; cls: string; logo: string}> = {
  sbp: {sub: 'Мгновенно · 0%', cls: 'pm-sbp', logo: 'СБП'},
  mir: {sub: '1–2 минуты · 0%', cls: 'pm-mir', logo: 'МИР'},
  visa: {sub: 'Зарубежные карты · 4%', cls: 'pm-visa', logo: 'VISA'},
  ym: {sub: 'Мгновенно · 2%', cls: 'pm-ym', logo: 'ЮM'},
  usdt: {sub: '~5 минут · +5% бонус', cls: 'pm-usdt', logo: '₮'},
  btc: {sub: '~20 минут · 0%', cls: 'pm-btc', logo: '₿'},
  skins: {sub: 'Через трейд-бота', cls: 'pm-skins', logo: 'CS2'},
};
const METHODS = DEP_METHODS.map((m) => ({...m, ...(LOOK[m.id] || {sub: '', cls: '', logo: m.name.slice(0, 3)})}));
const PRESETS = [300, 500, 1000, 2500, 5000, 10000];
const PROC = ['Создаём счёт', 'Переход на платёжный шлюз', 'Ожидаем подтверждение банка', 'Зачисляем на баланс'];
type PromoCheck = {ok: boolean; used?: boolean; code?: string; kind?: 'deposit' | 'balance'; pct?: number; amount?: number};

function DepositModal() {
  const close = useUI((s) => s.close);
  const pre = useUI((s) => s.depositAmount);
  const balance = useStore((s) => s.balance);
  const depPromo = useStore((s) => s.depPromo);
  const refLeft = useStore((s) => s.social.refBonusLeft);
  const refBonus = useStore((s) => s.cfg.refBonus);
  const [m, setM] = useState(METHODS[0]);
  const [amount, setAmount] = useState(Math.max(pre ? Math.ceil(pre / 10) * 10 : 1000, 100));
  const [code, setCode] = useState(depPromo || '');
  const [p, setP] = useState<PromoCheck | null>(null);
  const [step, setStep] = useState<'form' | 'proc' | 'ok'>('form');
  const [k, setK] = useState(0);
  const [got, setGot] = useState(0);
  const inv = useMemo(() => 'KTR-' + Math.floor(1e6 + Math.random() * 9e6), []);
  // промокод проверяет сервер (с небольшой задержкой, пока пользователь печатает)
  useEffect(() => {
    setP(null);
    const c = code.trim();
    if (!c) return;
    const t = setTimeout(() => { api<PromoCheck>('/promo/check?code=' + encodeURIComponent(c), undefined, {defer: true}).then(setP).catch(() => setP({ok: false})); }, 350);
    return () => clearTimeout(t);
  }, [code]);
  const pb = p?.ok && p.kind === 'deposit' ? p.pct || 0 : 0;
  const tb = tierBonus(amount) + (m.bonus || 0);
  const rb = refLeft ? refBonus : 0;
  const total = Math.round(amount * (1 + (pb + tb + rb) / 100));
  const err = amount < m.min ? `Минимум ${rub(m.min)}` : amount > DEP_MAX ? 'Максимум 300 000 ₽' : '';

  const pay = async () => {
    if (err) { sfx.lose(); return; }
    sfx.click();
    setStep('proc');
    const req = api<{got: number}>('/deposit', {amount, method: m.id, promo: pb ? code.trim() : ''}, {defer: true});
    try {
      for (let i = 0; i < PROC.length - 1; i++) { setK(i); await sleep(600 + Math.random() * 400); }
      setK(PROC.length - 1);
      const r = await req;
      await sleep(400);
      useStore.getState().applyMe((r as any).me, true);
      setGot(r.got);
      setK(PROC.length);
      setStep('ok');
      sfx.coin(); sfx.win(4);
      confetti();
    } catch (e) { errToast(e); setStep('form'); }
  };

  return (
    <Modal onClose={close} w={step === 'form' ? 860 : 520} className="m-dep">
      <AnimatePresence mode="wait">
        {step === 'form' && (
          <motion.div key="f" className="dep" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
            <div className="dep-l">
              <h3>Пополнение</h3>
              <div className="label" style={{margin: '18px 0 10px'}}>Способ оплаты</div>
              <div className="pm-grid">
                {METHODS.map((x) => (
                  <button key={x.id} className={clsx('pm', m.id === x.id && 'on')} onClick={() => { sfx.click(); setM(x); }}>
                    <span className={'pm-logo ' + x.cls}>{x.logo}</span>
                    <span className="pm-t"><b>{x.name}</b><small>{x.sub}</small></span>
                  </button>
                ))}
              </div>
            </div>
            <div className="dep-r">
              <div className="label">Сумма</div>
              <div className="dep-amt">
                <input className="field" inputMode="numeric" value={amount} onChange={(e) => setAmount(Math.min(999999, +e.target.value.replace(/\D/g, '') || 0))} />
                <span>₽</span>
              </div>
              <div className="dep-pre">
                {PRESETS.map((v) => (
                  <button key={v} className={clsx(amount === v && 'on')} onClick={() => { sfx.click(); setAmount(v); }}>
                    {v.toLocaleString('ru-RU')}{tierBonus(v) > 0 && <i>+{tierBonus(v)}%</i>}
                  </button>
                ))}
              </div>
              <div className="label" style={{marginTop: 18}}>Промокод</div>
              <div className="row" style={{marginTop: 8}}>
                <input className="field" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="Например, KONTRA" />
                {code && p && (p.ok ? <span className="chip gn" style={{'--cc': 'var(--gn)'} as any}>{p.kind === 'deposit' ? `+${p.pct}%` : 'активируйте в бонусах'}</span> : <span className="chip rd" style={{'--cc': 'var(--rd)'} as any}>{p.used ? 'уже использован' : 'нет'}</span>)}
              </div>
              <div className="dep-sum">
                <div><span>К оплате</span><b>{rub(amount)}</b></div>
                {tb > 0 && <div><span>Бонус за сумму</span><b className="gn">+{tb}%</b></div>}
                {pb > 0 && <div><span>Промокод {p!.code}</span><b className="gn">+{pb}%</b></div>}
                {rb > 0 && <div><span>Бонус за приглашение</span><b className="gn">+{rb}%</b></div>}
                <div className="tot"><span>Получите на баланс</span><b><Counter value={total} dur={400} /></b></div>
              </div>
              {err && <div className="dep-err">{err}</div>}
              <button className="btn btn-or btn-lg" style={{width: '100%', marginTop: 14}} onClick={pay} disabled={!!err}>Оплатить {rub(amount)}</button>
              <p className="dep-note"><I.lock className="ico" />Оплата проходит на защищённой странице платёжного партнёра. Данные карты не передаются KONTRA.</p>
              <div className="dep-bal">Текущий баланс: <b>{rub(balance)}</b></div>
            </div>
          </motion.div>
        )}
        {step !== 'form' && (
          <motion.div key="p" className="proc" initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}}>
            <div className={clsx('proc-ring', step === 'ok' && 'ok')}>
              {step === 'ok' ? <motion.span initial={{scale: 0}} animate={{scale: 1}} transition={{type: 'spring'}}><I.check /></motion.span> : <span className={'pm-logo big ' + m.cls}>{m.logo}</span>}
            </div>
            {step === 'proc' ? <h3>Счёт {inv}</h3> : <h3 className="gn">+{rub(got)}</h3>}
            <p className="mu">{step === 'proc' ? `${m.name} · ${rub(amount)}` : 'Баланс пополнен. Удачных открытий!'}</p>
            <ul className="hand-steps">
              {PROC.map((s, i) => (
                <li key={s} className={clsx(i < k && 'ok', i === k && 'cur')}><span className="hs-i">{i < k ? <I.check /> : i === k ? <span className="spin" /> : null}</span>{s}</li>
              ))}
            </ul>
            {step === 'ok' && (
              <>
                <div className="proc-bal">Баланс: <b><Counter value={balance} /></b></div>
                <button className="btn btn-or btn-lg" style={{width: '100%'}} onClick={close}>Отлично</button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}

/* ============================== ВЫВОД В STEAM ============================== */
type WdStep = 'link' | 'check' | 'mod' | 'search' | 'sent' | 'acc' | 'done' | 'declined';
const stepOf = (w: Wd): WdStep => (w.status === 'moderation' ? 'mod' : w.status === 'searching' ? 'search' : w.status === 'sent' ? 'sent' : w.status === 'declined' ? 'declined' : 'done');

function WithdrawModal() {
  const close = useUI((s) => s.close);
  const nav = useNavigate();
  const [u] = useState(() => useUI.getState().wd);
  const user = useStore((s) => s.user);
  const block = useStore((s) => wdBlock(s));
  const wager = useStore((s) => s.wager);
  const inv = useStore((s) => s.inv);
  const wds = useStore((s) => s.wds);
  const item = inv.find((x) => x.uid === u);
  const existing = wds.find((w) => w.uid === u && w.status !== 'declined');
  const [wid, setWid] = useState<string | null>(existing?.id || null);
  const [link, setLink] = useState(useStore.getState().user?.trade || '');
  const [step, setStep] = useState<WdStep>(() => (existing ? stepOf(existing) : 'link'));
  const [scan, setScan] = useState(0);
  const [, tick] = useState(0);
  const s = item ? SKIN[item.skin] : null;
  // статус заявки ведёт сервер: модерация → поиск бота → обмен отправлен → принят
  const w = wid ? wds.find((x) => x.id === wid) || null : null;

  useEffect(() => {
    if (!w || step === 'acc' || step === 'check') return;
    const ns = stepOf(w);
    if (ns !== step) { setStep(ns); if (ns === 'sent') sfx.coin(); if (ns === 'declined') sfx.lose(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.status]);
  useEffect(() => {
    if (step !== 'search') return;
    const t = setInterval(() => setScan((x) => x + 1), 120);
    return () => clearInterval(t);
  }, [step]);
  useEffect(() => {
    if (step !== 'sent') return;
    const t = setInterval(() => tick((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [step]);

  if (!item || !s || !user) return null;
  const ok = TRADE_RE.test(link.trim());
  const left = w ? Math.max(0, Math.round((w.upd + OFFER_TTL - now()) / 1000)) : 0;
  const start = async () => {
    if (!ok) { sfx.lose(); return; }
    setStep('check');
    try {
      const [r] = await Promise.all([api<{id: string}>('/withdraw', {uid: item.uid, trade: link.trim()}), sleep(900)]);
      setWid(r.id);
      const nw = useStore.getState().wds.find((x) => x.id === r.id);
      setStep(nw ? stepOf(nw) : 'search');
    } catch (e) { setStep('link'); errToast(e); }
  };
  const accept = async () => {
    if (!w) return;
    setStep('acc');
    try {
      await Promise.all([api('/withdrawals/' + w.id + '/accept', {}), sleep(1200)]);
      setStep('done');
      sfx.win(4);
      confetti();
    } catch (e) { setStep(stepOf(w)); errToast(e); }
  };
  const ord = ['link', 'search', 'sent', 'done'];
  const cur = step === 'check' ? 0 : step === 'mod' ? 1 : step === 'acc' ? 2 : step === 'declined' ? 1 : ord.indexOf(step);

  return (
    <Modal onClose={close} w={620} className="m-wd" hz="#66c0f4">
      <h3>Вывод в Steam</h3>
      <div className="wd-steps">
        {['Трейд-ссылка', 'Поиск бота', 'Обмен', 'Готово'].map((x, i) => <span key={x} className={clsx(i < cur && 'ok', i === cur && 'cur')}><i>{i < cur ? <I.check /> : i + 1}</i>{x}</span>)}
      </div>
      <div className="wd-item" style={{'--rc': RARITY[s.rarity].color} as any}>
        <img src={s.img} alt="" />
        <div className="grow"><small className="mu">{s.st ? 'StatTrak™ ' : ''}{s.weapon} · {wearName(s)}</small><b>{s.name}</b><small className="dim">Float {item.float.toFixed(6)} · Паттерн {item.seed}</small></div>
        <b className="disp">{rub(s.price)}</b>
      </div>
      <AnimatePresence mode="wait">
        {step === 'link' && block && (
          <motion.div key="b" className="wd-mid" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
            <div className="wd-ic"><I.lock /></div>
            {block === 'deposit' ? (
              <>
                <b>Вывод откроется после первого пополнения</b>
                <p className="mu">Чтобы защитить сайт от мультиаккаунтов, вывод доступен после пополнения баланса на сумму от 100 ₽. Продать предмет на баланс можно в любой момент.</p>
                <button className="btn btn-or" onClick={() => useUI.getState().open('deposit', {depositAmount: 100})}><I.plus className="ico" />Пополнить от 100 ₽</button>
              </>
            ) : (
              <>
                <b>Сначала отыграйте бонус</b>
                <p className="mu">Бонусы и промокоды нужно прокрутить ×3: открывайте кейсы, играйте в апгрейд или батлы. Осталось поставить <b className="or">{rub(wager)}</b>.</p>
                <button className="btn btn-or" onClick={() => { close(); nav('/'); }}>К кейсам</button>
              </>
            )}
          </motion.div>
        )}
        {(step === 'link' || step === 'check') && !block && (
          <motion.div key="l" initial={{opacity: 0}} animate={{opacity: 1}} exit={{opacity: 0}}>
            <div className="label" style={{margin: '18px 0 8px'}}>Ваша трейд-ссылка Steam</div>
            <input className={clsx('field', link && !ok && 'bad')} value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://steamcommunity.com/tradeoffer/new/?partner=…&token=…" />
            <p className="mu" style={{fontSize: 12, marginTop: 8}}>Найти ссылку: Steam → Инвентарь → Предложения обмена → «Кто может отправлять мне предложения обмена?». Инвентарь должен быть открыт.</p>
            <button className="btn btn-steam btn-lg" style={{width: '100%', marginTop: 16}} onClick={start} disabled={!ok || step === 'check'}>{step === 'check' ? <><span className="spin" />Проверяем трейд-ссылку…</> : <><SteamLogo className="ico" />Вывести предмет</>}</button>
          </motion.div>
        )}
        {step === 'mod' && (
          <motion.div key="m" className="wd-mid" initial={{opacity: 0}} animate={{opacity: 1}}>
            <div className="wd-ic"><I.clock /></div>
            <b>Заявка на модерации</b>
            <p className="mu">Дорогие выводы проверяет оператор. Обычно это занимает до 15 минут — окно можно закрыть, статус обновится в профиле.</p>
            <button className="btn btn-ghost" onClick={close}>Понятно</button>
          </motion.div>
        )}
        {step === 'search' && (
          <motion.div key="s" className="wd-mid" initial={{opacity: 0}} animate={{opacity: 1}}>
            <div className="wd-scan">
              {Array.from({length: 8}, (_, i) => {
                const n = ((scan + i * 5) % 40) + 1;
                return <span key={i} className={clsx(i === scan % 8 && 'on')}>Bot #{String(n).padStart(2, '0')}<em>{(n * 37) % 900 + 100} шт</em></span>;
              })}
            </div>
            <b>Ищем бота с этим предметом…</b>
            <p className="mu">Проверяем {40} трейд-ботов и резервируем скин за вами</p>
          </motion.div>
        )}
        {(step === 'sent' || step === 'acc') && w && (
          <motion.div key="o" className="offer" initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}}>
            <div className="offer-h"><SteamLogo className="ico" /><span>Предложение обмена №{w.offer}</span><span className="sp" /><span className="mu">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span></div>
            <div className="offer-b">
              <img src="avatars/a07.webp" alt="" className="offer-bot" />
              <div className="grow"><b>{w.bot}</b><small className="mu">Уровень Steam 42 · В друзьях с KONTRA с 2021</small></div>
            </div>
            <div className="offer-code"><span>Код безопасности</span><b>{w.code}</b><small>Сверьте код в окне обмена Steam. Бот никогда не просит ничего взамен.</small></div>
            <button className="btn btn-green btn-lg" style={{width: '100%'}} onClick={accept} disabled={step === 'acc'}>{step === 'acc' ? <><span className="spin" />Подтверждаем в Steam Guard…</> : 'Принять обмен в Steam'}</button>
          </motion.div>
        )}
        {step === 'declined' && (
          <motion.div key="x" className="wd-mid" initial={{opacity: 0}} animate={{opacity: 1}}>
            <div className="wd-ic bad"><I.x /></div>
            <b>Вывод отклонён</b>
            <p className="mu">Предмет вернулся в инвентарь. Если причина непонятна — напишите в поддержку.</p>
            <button className="btn btn-ghost" onClick={() => { close(); nav('/support'); }}>В поддержку</button>
          </motion.div>
        )}
        {step === 'done' && (
          <motion.div key="d" className="wd-mid" initial={{opacity: 0, scale: 0.95}} animate={{opacity: 1, scale: 1}}>
            <div className="wd-ic ok"><I.check /></div>
            <b>Скин в вашем инвентаре Steam</b>
            <p className="mu">Обмен №{w?.offer} принят. Предмет появится в инвентаре CS2 после окончания трейд-холда Steam.</p>
            <button className="btn btn-or" onClick={close}>Готово</button>
          </motion.div>
        )}
      </AnimatePresence>
    </Modal>
  );
}

/* ============================== КАРТОЧКА ПРЕДМЕТА ============================== */
const hash = (s: string) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
function spark(id: string, price: number) {
  let x = hash(id);
  const rnd = () => ((x = Math.imul(x ^ (x >>> 15), 2246822507) >>> 0) % 10000) / 10000;
  const pts: number[] = [];
  let v = price * (0.82 + rnd() * 0.25);
  for (let i = 0; i < 30; i++) { v *= 1 + (rnd() - 0.47) * 0.06; pts.push(v); }
  pts[29] = price;
  return pts;
}
const SRC_LABEL: Record<string, string> = {case: 'Кейс', upgrade: 'Апгрейд', battle: 'Батл', contract: 'Контракт', market: 'Маркет', bonus: 'Бонус', gold: 'Золотая пломба'};

function ItemModal() {
  const close = useUI((s) => s.close);
  // payload фиксируем при открытии: во время анимации закрытия стор уже может быть пуст
  const [it] = useState(() => useUI.getState().item);
  const inv = useStore((s) => s.inv);
  const hidden = useStore((s) => s.cfg.hidden);
  const [busy, setBusy] = useState(false);
  const nav = useNavigate();
  const own = it?.uid ? inv.find((x) => x.uid === it.uid) : undefined;
  const first = own?.skin || it?.skin || '';
  const [vid, setVid] = useState(first);
  const s = SKIN[vid] || SKIN[first];
  const pts = useMemo(() => (s ? spark(s.id, s.price) : []), [s]);
  if (!it || !s) return null;
  const base = BASE[s.base];
  const r = RARITY[s.rarity];
  const mn = Math.min(...pts), mx = Math.max(...pts);
  const path = pts.map((v, i) => `${(i / 29) * 300},${70 - ((v - mn) / (mx - mn || 1)) * 60}`).join(' ');
  const ch = ((pts[29] - pts[0]) / pts[0]) * 100;
  const cases = (CASES_OF[s.base] || []).filter((c) => !hidden[c] && CASE[c]).slice(0, 10);
  const fl = own?.float ?? (s.minF + s.maxF) / 2;
  const showChance = it.chance !== undefined && s.id === first;
  const canPick = !own;
  // таблица цен по износу: обычный / StatTrak™
  const rows = WEARS.map((w) => ({w, n: variantOf(s.base, w.k, false), st: variantOf(s.base, w.k, true)})).filter((x) => x.n || x.st);
  const hasSt = rows.some((x) => x.st);

  const sell = async () => {
    if (!own || busy) return;
    setBusy(true);
    try {
      const r = await api<{sum: number}>('/items/sell', {uids: [own.uid]});
      sfx.coin();
      useUI.getState().toast(`Продано за ${rub(r.sum)}`, 'ok');
      close();
    } catch (e) { errToast(e); setBusy(false); }
  };
  const buy = async () => {
    const st = useStore.getState();
    if (!st.user) { useUI.getState().open('login'); return; }
    if (st.balance < s.price) { useUI.getState().open('deposit', {depositAmount: s.price - st.balance}); return; }
    if (busy) return;
    setBusy(true);
    try {
      await api('/market/buy', {skin: s.id});
      sfx.coin();
      burst({x: innerWidth / 2, y: innerHeight / 2, colors: [r.color, '#fff'], n: 70});
      useUI.getState().toast(`${fullName(s)} — в инвентаре`, 'ok');
      close();
    } catch (e) { errToast(e, s.price); setBusy(false); }
  };

  return (
    <Modal onClose={close} w={980} className="m-item" hz={r.color}>
      <div className="im" style={{'--rc': r.color} as any}>
        <div className={clsx('im-stage', 'r-' + s.rarity)}>
          <Rays color={r.color} />
          <div className="im-floor" />
          <motion.img key={s.base} src={s.img} alt="" initial={{scale: 0.6, rotate: -14, opacity: 0}} animate={{scale: 1, rotate: -6, opacity: 1}} transition={{type: 'spring', stiffness: 160, damping: 14}} />
          <div className="im-tags">
            <span className="chip" style={{'--cc': r.color} as any}>{r.label}</span>
            {s.st && <span className="chip or" style={{'--cc': 'var(--or)'} as any}>StatTrak™</span>}
            {showChance && <span className="chip">Шанс {pct(it.chance! * 100)}</span>}
          </div>
        </div>
        <div className="im-info">
          <small className="mu hud">{s.st ? 'StatTrak™ ' : ''}{s.weapon} · {SKIN_CAT[s.cat] || ''}</small>
          <h3 className={clsx(r.tier >= 6 && 'goldtx')}>{s.name}</h3>
          <div className="im-price"><b>{rub(s.price)}</b><span className={ch >= 0 ? 'gn' : 'rd'}>{ch >= 0 ? '▲' : '▼'} {Math.abs(ch).toFixed(1)}% за 30 дней</span></div>
          <svg className="im-spark" viewBox="0 0 300 74" preserveAspectRatio="none">
            <defs><linearGradient id="sg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={r.color} stopOpacity=".35" /><stop offset="1" stopColor={r.color} stopOpacity="0" /></linearGradient></defs>
            <polygon points={`0,74 ${path} 300,74`} fill="url(#sg)" />
            <polyline points={path} fill="none" stroke={r.color} strokeWidth="2" vectorEffect="non-scaling-stroke" />
          </svg>
          {s.wear !== 'VN' && (
            <div className="im-wear">
              <div className="row" style={{justifyContent: 'space-between'}}><span className="label">Износ</span><span className="hud">{wearName(s)}{own && <> · <b>{own.float.toFixed(6)}</b></>}</span></div>
              <div className="fbar">
                {WEARS.slice(0, 5).map((w) => <i key={w.k} style={{width: `${(w.max - w.min) * 100}%`}} className={clsx('fb-' + w.k, w.k === s.wear && 'on')}>{w.k}</i>)}
                {own ? <b style={{left: `${fl * 100}%`}} /> : <em style={{left: `${s.minF * 100}%`, width: `${(s.maxF - s.minF) * 100}%`}} />}
              </div>
            </div>
          )}
          {rows.length > 1 || hasSt ? (
            <div className="im-wt">
              <div className="im-wt-h"><span className="label">Цены по износу</span>{canPick && <small className="dim">нажмите, чтобы выбрать</small>}</div>
              <div className={clsx('im-wt-g', hasSt && 'wst')}>
                <span /><span className="dim">Обычный</span>{hasSt && <span className="or">StatTrak™</span>}
                {rows.map(({w, n, st}) => (
                  <React.Fragment key={w.k}>
                    <span className="hud">{w.k === 'VN' ? '★' : w.k}</span>
                    {[n, ...(hasSt ? [st] : [])].map((v, j) => v ? (
                      <button key={j} className={clsx('im-wt-c', v.id === s.id && 'on')} disabled={!canPick && v.id !== s.id} onClick={() => canPick && (sfx.click(), setVid(v.id))}>{rub(v.price)}</button>
                    ) : <span key={j} className="dim im-wt-c none">—</span>)}
                  </React.Fragment>
                ))}
              </div>
            </div>
          ) : null}
          <div className="im-meta">
            {own && <div><span>Паттерн</span><b>{own.seed}</b></div>}
            {own && <div><span>Получен</span><b>{SRC_LABEL[own.src.type]} · {dateTime(own.at)}</b></div>}
            {base && <div><span>Диапазон float</span><b>{base.minF.toFixed(2)} – {base.maxF.toFixed(2)}</b></div>}
            <div><span>Steam Market</span><b>≈ {rub(s.price * 1.15)}</b></div>
          </div>
          {cases.length > 0 && (
            <div className="im-cases">
              <span className="label">Встречается в кейсах</span>
              <div className="row" style={{flexWrap: 'wrap', marginTop: 8}}>
                {cases.map((c) => (
                  <button key={c} className="im-case" onClick={() => { close(); nav('/case/' + c); }} title={CASE[c].name}><img src={caseImg(c)} alt="" /><span>{CASE[c].name}</span></button>
                ))}
              </div>
            </div>
          )}
          <div className="im-act">
            {own && own.status === 'owned' && (
              <>
                <button className="btn btn-or" onClick={sell} disabled={busy}>Продать за {rub(s.price)}</button>
                <button className="btn btn-steam" onClick={() => useUI.getState().open('withdraw', {wd: own.uid})}><SteamLogo className="ico" />Вывести</button>
                <button className="btn btn-ghost" onClick={() => { close(); nav('/upgrade?from=' + own.uid); }}><I.dial className="ico" />Апгрейд</button>
              </>
            )}
            {own && own.status !== 'owned' && <span className="chip">{({sold: 'Продан', withdrawn: 'Выведен в Steam', withdrawing: 'Выводится', burned: 'Сгорел в апгрейде', used: 'Использован'} as any)[own.status]}</span>}
            {(it.buy || (canPick && s.id !== first)) && <button className="btn btn-or btn-lg" onClick={buy} disabled={busy}>Купить {s.wear !== 'VN' ? s.wear + ' ' : ''}за {rub(s.price)}</button>}
          </div>
        </div>
      </div>
    </Modal>
  );
}

export {METHODS};
