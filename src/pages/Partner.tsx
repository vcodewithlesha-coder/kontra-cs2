import React, {useEffect, useState} from 'react';
import {Link, useNavigate, useParams} from 'react-router-dom';
import clsx from 'clsx';
import {useStore, useUI} from '../store';
import {api, errToast} from '../lib/api';
import {REF_CODE_RE} from '../lib/rules';
import {I, Social as SI} from '../components/Icons';
import {Counter, copy} from '../components/ui';
import {Avatar} from '../components/Social';
import {saveRef} from '../components/Modals';
import {rub, num, dateRu, ago} from '../lib/format';
import {sfx} from '../lib/sound';
import {apiUrl, creds, siteUrl} from '../lib/net';

type Ref = {code: string; clicks: number; refs: number; active: number; deposits: number; earned: number; month: number; balance: number; pct: number; custom: boolean; partner: boolean;
  tiers: {n: number; pct: number}[]; list: {id: string; name: string; avatar: string; level: number; joined: number; deposited: number; brought: number}[];
  recent: {amount: number; pct: number; at: number; name: string}[]};

/** Партнёрская программа: реферальная ссылка, уровни, начисления */
export default function Partner() {
  const user = useStore((s) => s.user);
  const refBonus = useStore((s) => s.cfg.refBonus);
  const at = useStore((s) => s.at);
  const [d, setD] = useState<Ref | null>(null);
  const [edit, setEdit] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (user) api<Ref>('/ref').then((r) => { setD(r); setCode(r.code); }, errToast); }, [user, at]);

  if (!user) {
    return (
      <div className="wrap pt">
        <PtHero refBonus={refBonus} />
        <div className="empty"><p className="mu">Войдите, чтобы получить свою реферальную ссылку.</p><br /><button className="btn btn-or btn-lg" onClick={() => useUI.getState().open('login')}>Войти</button></div>
      </div>
    );
  }
  if (!d) return <div className="wrap"><div className="empty"><span className="spin" /> Загружаем партнёрку…</div></div>;
  const link = siteUrl('/r/' + d.code);
  const next = d.tiers.find((t) => t.n > d.active);
  const saveCode = async () => {
    if (!REF_CODE_RE.test(code)) { useUI.getState().toast('Код — 3–16 символов: латиница, цифры, _ и -', 'err'); return; }
    setBusy(true);
    try { await api('/ref/code', {code}); setEdit(false); useUI.getState().toast('Код изменён — старая ссылка больше не работает', 'ok'); } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  const claim = async () => {
    setBusy(true);
    try { const r = await api<{got: number}>('/ref/claim', {}); sfx.coin(); useUI.getState().toast(`${rub(r.got)} зачислено на баланс`, 'ok'); } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  return (
    <div className="wrap pt">
      <PtHero refBonus={refBonus} partner={d.partner} />
      <div className="pt-grid">
        <section className="panel glass pt-link">
          <div className="label">Ваша ссылка</div>
          <div className="pt-url">
            <span className="hud">{location.host}/r/<b>{edit ? '' : d.code}</b></span>
            {edit ? <input className="field" value={code} autoFocus onChange={(e) => setCode(e.target.value.replace(/[^\w-]/g, '').slice(0, 16))} onKeyDown={(e) => e.key === 'Enter' && saveCode()} /> : null}
            {edit ? <><button className="btn btn-or btn-sm" disabled={busy} onClick={saveCode}>Сохранить</button><button className="btn btn-ghost btn-sm" onClick={() => { setEdit(false); setCode(d.code); }}>Отмена</button></>
              : <><button className="btn btn-or btn-sm" onClick={() => { copy(link); sfx.click(); useUI.getState().toast('Ссылка скопирована', 'ok'); }}><I.copy className="ico" />Копировать</button>
                <button className="iconbtn" title="Изменить код" onClick={() => setEdit(true)}><I.pen className="ico" /></button></>}
          </div>
          <div className="pt-share">
            <span className="mu">Код для ввода вручную: <b className="tx hud">{d.code}</b></span>
            <a className="iconbtn" href={'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('Залетай на KONTRA — бонус к первому пополнению')} target="_blank" rel="noreferrer" title="Telegram"><SI.tg className="ico" /></a>
            <a className="iconbtn" href={'https://vk.com/share.php?url=' + encodeURIComponent(link)} target="_blank" rel="noreferrer" title="ВКонтакте"><SI.vk className="ico" /></a>
          </div>
        </section>
        <section className="panel glass pt-bal">
          <div className="label">К выводу на баланс</div>
          <b className="disp"><Counter value={d.balance} /></b>
          <button className="btn btn-or" disabled={busy || d.balance < 1} onClick={claim}>Забрать на баланс</button>
          <small className="mu">Всего заработано {rub(d.earned)} · за 30 дней {rub(d.month)}</small>
        </section>
      </div>

      <div className="pt-kpi">
        <div className="panel glass"><small>Переходов</small><b>{num(d.clicks)}</b></div>
        <div className="panel glass"><small>Регистраций</small><b>{num(d.refs)}</b></div>
        <div className="panel glass"><small>Пополнили</small><b>{num(d.active)}</b></div>
        <div className="panel glass"><small>Их пополнения</small><b>{rub(d.deposits)}</b></div>
        <div className="panel glass hl"><small>Ваш процент</small><b>{d.pct}%</b></div>
      </div>

      <section className="panel glass pt-tiers">
        <h4>Уровни {d.custom && <span className="chip" style={{'--cc': '#d32ce6'} as any}>Индивидуальный % партнёра</span>}</h4>
        <div className="pt-ladder">
          {d.tiers.map((t, i) => {
            const on = !d.custom && d.active >= t.n && (!d.tiers[i + 1] || d.active < d.tiers[i + 1].n);
            return <div key={t.n} className={clsx('pt-step', d.active >= t.n && 'got', on && 'on')}><b>{t.pct}%</b><small>{t.n ? `от ${t.n} пополнивших` : 'Старт'}</small></div>;
          })}
        </div>
        {!d.custom && next && <p className="mu">До {next.pct}% осталось пригласить ещё <b className="tx">{next.n - d.active}</b> игроков, которые пополнят баланс.</p>}
      </section>

      <div className="pt-grid">
        <section className="panel glass pt-list">
          <h4>Приглашённые <small className="mu">{d.list.length}</small></h4>
          {d.list.length ? (
            <table className="tbl">
              <thead><tr><th>Игрок</th><th>С нами</th><th>Пополнил</th><th style={{textAlign: 'right'}}>Принёс вам</th></tr></thead>
              <tbody>{d.list.map((r) => (
                <tr key={r.id}>
                  <td><Link to={'/user/' + r.id} className="row"><Avatar src={r.avatar} size={30} /><b>{r.name}</b><small className="mu">ур. {r.level}</small></Link></td>
                  <td className="mu">{dateRu(r.joined)}</td><td className="hud">{rub(r.deposited)}</td><td className="hud gn" style={{textAlign: 'right'}}>+{rub(r.brought)}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="mu">Пока никого. Отправьте ссылку друзьям — после регистрации они появятся здесь.</p>}
        </section>
        <section className="panel glass pt-rec">
          <h4>Последние начисления</h4>
          {d.recent.length ? d.recent.map((r, i) => <div key={i} className="pt-r"><span><b>{r.name}</b><small className="mu">{ago(r.at)} · {r.pct}%</small></span><b className="gn hud">+{rub(r.amount)}</b></div>)
            : <p className="mu">Начисления появятся, когда приглашённые пополнят баланс.</p>}
        </section>
      </div>
    </div>
  );
}

function PtHero({refBonus, partner}: {refBonus: number; partner?: boolean}) {
  return (
    <section className="pt-hero panel grain">
      <div className="pt-hb" />
      <div>
        <div className="label">{partner ? 'Медиа-партнёр KONTRA' : 'Партнёрская программа'}</div>
        <h1 className="disp">Приглашай друзей —<br />получай <span className="or">до 10%</span> с их пополнений</h1>
        <ul className="pt-how">
          <li><b>1</b><span>Скопируйте ссылку или код</span></li>
          <li><b>2</b><span>Друг регистрируется и получает <span className="gd">+{refBonus}%</span> к первому пополнению</span></li>
          <li><b>3</b><span>С каждого его пополнения вам начисляется процент — навсегда</span></li>
        </ul>
      </div>
      <img src="brand/emblem.webp" alt="" className="pt-emb" />
    </section>
  );
}

/** Переход по ссылке /r/КОД: запоминаем код (cookie на 30 дней), показываем, кто пригласил, открываем регистрацию */
export function RefLanding() {
  const {code = ''} = useParams();
  const nav = useNavigate();
  useEffect(() => {
    let alive = true;
    fetch(apiUrl('/ref/hit/' + encodeURIComponent(code)), {credentials: creds}).then((r) => r.json()).then((r: {ok: boolean; name?: string; partner?: boolean; invite?: boolean; bonus: number}) => {
      if (!alive) return;
      const ui = useUI.getState(), me = useStore.getState().user;
      if (!r.ok) { ui.toast('Ссылка приглашения недействительна', 'err'); nav('/', {replace: true}); return; }
      if (me) { ui.toast('Вы уже зарегистрированы — бонус по ссылке только для новых игроков', 'info'); nav('/', {replace: true}); return; }
      saveRef(code);
      ui.toast(r.invite ? 'Код приглашения сохранён — завершите регистрацию' : `Вас пригласил ${r.name}${r.partner ? ' (партнёр KONTRA)' : ''}: +${r.bonus}% к первому пополнению`, 'gold');
      nav('/', {replace: true});
      setTimeout(() => ui.open('login'), 400);
    }).catch(() => nav('/', {replace: true}));
    return () => { alive = false; };
  }, [code]);
  return <div className="wrap"><div className="empty"><span className="spin" /> Проверяем приглашение…</div></div>;
}
