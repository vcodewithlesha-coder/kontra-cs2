import React, {useEffect, useState} from 'react';
import {Link} from 'react-router-dom';
import {AnimatePresence} from 'framer-motion';
import clsx from 'clsx';
import {CASE, SKIN, fullName} from '../../data/catalog';
import {goldEv, sealChance} from '../../lib/chances';
import {useStore, useUI, type ForceMode} from '../../store';
import {I} from '../../components/Icons';
import {Lever, Seg} from '../../components/ui';
import RareReveal from '../../components/RareReveal';
import GoldenSeal from '../../components/GoldenSeal';
import {rub, dateTime, ago} from '../../lib/format';
import {act, post, useAdm, H, Loading, Empty} from './kit';

/* ---------------------------------- настройки ---------------------------------- */
export function Sett() {
  const a = useStore((s) => s.cfg);
  const [loc, setLoc] = useState({rtp: a.rtp, seal: a.seal, notice: a.notice, refBonus: a.refBonus});
  useEffect(() => setLoc({rtp: a.rtp, seal: a.seal, notice: a.notice, refBonus: a.refBonus}), [a.rtp, a.seal, a.notice, a.refBonus]);
  const save = (b: Record<string, unknown>, ok = 'Сохранено') => act(() => post('/admin/settings', b), ok);
  const commit = (k: 'rtp' | 'seal' | 'refBonus') => () => { if (loc[k] !== a[k]) save({[k]: loc[k]}); };
  return (
    <>
      <H t="Настройки" s="применяются сразу для всех игроков" />
      <div className="panel glass adm-set">
        <div className="set-r"><div><b>RTP кейсов</b><small className="mu">Доля возврата игроку в среднем по всем кейсам</small></div><div className="row"><input type="range" min={75} max={100} value={Math.round(loc.rtp * 100)} onChange={(e) => setLoc({...loc, rtp: +e.target.value / 100})} onPointerUp={commit('rtp')} onKeyUp={commit('rtp')} /><b className="hud" style={{width: 50}}>{Math.round(loc.rtp * 100)}%</b></div></div>
        <div className="set-r"><div><b>Доля Золотой пломбы в RTP</b><small className="mu">Шанс = доля × RTP × цена / {rub(goldEv())}; например, кейс за 299 ₽ — {CASE.seal ? (sealChance(CASE.seal, 299, loc.rtp, loc.seal) * 100).toFixed(3) : '—'}%</small></div><div className="row"><input type="range" min={0} max={100} value={Math.round(loc.seal * 1000)} onChange={(e) => setLoc({...loc, seal: +e.target.value / 1000})} onPointerUp={commit('seal')} onKeyUp={commit('seal')} /><b className="hud" style={{width: 50}}>{(loc.seal * 100).toFixed(1)}%</b></div></div>
        <div className="set-r"><div><b>Ручная модерация выводов</b><small className="mu">Все выводы ждут одобрения администратора</small></div><Lever on={a.manualWd} onChange={(v) => save({manualWd: v})}>{a.manualWd ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Вход через Steam</b><small className="mu">{a.steamMode === 'demo' ? 'Демо: по кнопке «Войти через Steam» аккаунт со SteamID, ником и аватаром выдаётся сразу, без Steam' : 'Настоящий Steam OpenID: игрок входит на steamcommunity.com (нужен публичный адрес сайта)'}</small></div>
          <Seg value={a.steamMode} options={[{v: 'demo', l: 'Демо'}, {v: 'openid', l: 'Steam OpenID'}]} onChange={(v) => save({steamMode: v}, v === 'demo' ? 'Демо-вход включён' : 'Включён настоящий вход через Steam')} /></div>
        <div className="set-r"><div><b>Вход по логину и паролю</b><small className="mu">Регистрация без Steam. Выключите, чтобы оставить только Steam</small></div><Lever on={a.guestLogin} onChange={(v) => save({guestLogin: v})}>{a.guestLogin ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Регистрация только по приглашению</b><small className="mu">Нужен инвайт-код или реф-код игрока</small></div><Lever on={a.inviteOnly} onChange={(v) => save({inviteOnly: v})}>{a.inviteOnly ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r"><div><b>Бонус приглашённому к первому пополнению</b><small className="mu">Игрок, пришедший по реф-ссылке, получит +N% к первому депозиту</small></div><div className="row"><input type="range" min={0} max={50} value={loc.refBonus} onChange={(e) => setLoc({...loc, refBonus: +e.target.value})} onPointerUp={commit('refBonus')} onKeyUp={commit('refBonus')} /><b className="hud" style={{width: 50}}>+{loc.refBonus}%</b></div></div>
        <div className="set-r"><div><b>Фоновая активность</b><small className="mu">Боты в ленте дропов и батлах, чтобы сайт не выглядел пустым. На реальные деньги не влияет</small></div><Lever on={a.fake} onChange={(v) => save({fake: v})}>{a.fake ? 'Вкл' : 'Выкл'}</Lever></div>
        <div className="set-r col-r"><div><b>Объявление над сайтом</b><small className="mu">Пустое поле — без баннера</small></div><div className="row"><input className="field" value={loc.notice} onChange={(e) => setLoc({...loc, notice: e.target.value})} placeholder="Например: Технические работы с 03:00 до 03:30 МСК" /><button className="btn btn-or" disabled={loc.notice === a.notice} onClick={() => save({notice: loc.notice}, loc.notice ? 'Объявление опубликовано' : 'Объявление снято')}>Сохранить</button></div></div>
      </div>
    </>
  );
}

/* ---------------------------------- журнал ---------------------------------- */
const LOG_L: Record<string, string> = {user: 'Игрок', settings: 'Настройки', case: 'Кейс', 'case+': 'Новый кейс', 'case~': 'Кейс изменён', 'case-': 'Кейс удалён', withdrawal: 'Вывод', 'promo+': 'Промокод', 'promo-': 'Промокод удалён',
  'invite+': 'Инвайты', 'invite-': 'Инвайт удалён', skin$: 'Цена скина', 'skin+': 'Новый скин', 'skin-': 'Скин удалён', ticket: 'Обращение',
  prices: 'Обновление цен', 'backup+': 'Резервная копия', 'backup↓': 'Копия скачана', 'backup-': 'Копия удалена', 'backup↑': 'Копия загружена', restore: 'Восстановление базы'};
export function Log() {
  const {data, err} = useAdm<{list: {id: number; admin: string; action: string; data: any; at: number}[]}>('/admin/log');
  return (
    <>
      <H t="Журнал действий" s="кто из администраторов что менял" />
      {!data ? <Loading err={err} /> : (
        <div className="panel glass tblw">
          <table className="tbl">
            <thead><tr><th>Когда</th><th>Админ</th><th>Действие</th><th>Детали</th></tr></thead>
            <tbody>
              {!data.list.length && <Empty cols={4} />}
              {data.list.map((l) => <tr key={l.id}><td className="mu" title={dateTime(l.at)}>{ago(l.at)}</td><td>{l.admin}</td><td><b>{LOG_L[l.action] || l.action}</b></td><td className="hud mu adm-log">{JSON.stringify(l.data)}</td></tr>)}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/* ---------------------------------- тест ---------------------------------- */
export function Test() {
  const force = useStore((s) => s.force);
  const user = useStore((s) => s.user)!;
  const [rr, setRr] = useState<null | 'red' | 'gold'>(null);
  const [gs, setGs] = useState(false);
  const F: {v: ForceMode; l: string; d: string}[] = [
    {v: 'covert', l: 'Тайное', d: 'красная заставка'}, {v: 'gold', l: '★ Особый', d: 'золотая заставка'}, {v: 'seal', l: 'Золотая пломба', d: 'монета + контейнер'},
  ];
  return (
    <>
      <H t="Тест анимаций" s="подкрутка следующего открытия — только для вашего аккаунта" />
      <div className="adm-test">
        {F.map((x) => (
          <button key={x.v} className={clsx('panel glass tst', force === x.v && 'on')} onClick={() => act(() => post('/admin/force', {mode: force === x.v ? null : x.v}))}>
            <b>{x.l}</b><small className="mu">{x.d}</small><span className="chip">{force === x.v ? 'Сработает при следующем открытии' : 'Выключено'}</span>
          </button>
        ))}
      </div>
      <div className="row" style={{gap: 10, flexWrap: 'wrap', marginTop: 16}}>
        <button className="btn btn-red" onClick={() => setRr('red')}><I.film className="ico" />Видео «Код красный»</button>
        <button className="btn btn-gold" onClick={() => setRr('gold')}><I.film className="ico" />Видео «Код золотой»</button>
        <button className="btn btn-ghost" onClick={() => setGs(true)}>Анимация пломбы</button>
        <button className="btn btn-line" onClick={() => act(() => post('/admin/users/' + user.id.slice(1), {credit: 10000, note: 'Тестовое начисление'}), '+10 000 ₽')}>+10 000 ₽ на баланс</button>
        <Link to="/case/seal" className="btn btn-or">Открыть кейс</Link>
      </div>
      <AnimatePresence>
        {rr && <RareReveal key="rr" kind={rr} onDone={() => setRr(null)} />}
        {gs && <GoldenSeal key="gs" onDone={(s) => { setGs(false); useUI.getState().toast(`Из контейнера: ${fullName(SKIN[s])} (тест, не начислено)`, 'gold'); }} />}
      </AnimatePresence>
    </>
  );
}
