import React, {useEffect, useState} from 'react';
import {Link, useSearchParams} from 'react-router-dom';
import clsx from 'clsx';
import {AnimatePresence, motion} from 'framer-motion';
import {useStore} from '../store';
import {api} from '../lib/api';
import {I} from '../components/Icons';
import {Avatar} from '../components/Social';
import {Seg, SecH} from '../components/ui';
import {SKIN, RARITY, fullName} from '../data/catalog';
import {num, plural, rub} from '../lib/format';

/* Лидерборды: выигрыш, лучший дроп, апгрейды, кейсы, уровень и сезон — за день / неделю / месяц / всё время */

type By = 'won' | 'best' | 'upgrades' | 'opened' | 'xp' | 'season';
type Period = 'day' | 'week' | 'month' | 'all';
type Row = {rank: number; v: number; skin?: string; user: {id: string; name: string; avatar: string; frame: string; level: number; tier: number}};
type Res = {list: Row[]; mine: {rank: number; v: number} | null; season: {id: string; name: string}};

const BY: {v: By; l: string; i: keyof typeof I; d: string}[] = [
  {v: 'won', l: 'Выигрыш', i: 'chart', d: 'Сумма всех дропов из кейсов, апгрейдов, контрактов и батлов'},
  {v: 'best', l: 'Лучший дроп', i: 'star', d: 'Самый дорогой предмет, выбитый за период'},
  {v: 'upgrades', l: 'Апгрейды', i: 'dial', d: 'Количество успешных апгрейдов'},
  {v: 'opened', l: 'Кейсы', i: 'crate', d: 'Сколько кейсов открыто'},
  {v: 'season', l: 'Сезон', i: 'medal', d: 'Опыт текущего сезонного пропуска'},
  {v: 'xp', l: 'Уровень', i: 'trophy', d: 'Общий опыт аккаунта за всё время'},
];
const PER: {v: Period; l: string}[] = [{v: 'day', l: 'День'}, {v: 'week', l: 'Неделя'}, {v: 'month', l: 'Месяц'}, {v: 'all', l: 'Всё время'}];
const timeless = (b: By) => b === 'xp' || b === 'season';

function val(by: By, v: number) {
  if (by === 'won' || by === 'best') return rub(v);
  if (by === 'upgrades') return `${num(v)} ${plural(v, 'победа', 'победы', 'побед')}`;
  if (by === 'opened') return `${num(v)} ${plural(v, 'кейс', 'кейса', 'кейсов')}`;
  return num(v) + ' XP';
}

export default function Top() {
  const [sp, setSp] = useSearchParams();
  const by = (BY.some((b) => b.v === sp.get('by')) ? sp.get('by') : 'won') as By;
  const period = (PER.some((p) => p.v === sp.get('period')) ? sp.get('period') : 'week') as Period;
  const user = useStore((s) => s.user);
  const [d, setD] = useState<Res | null | undefined>(undefined);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); n.set(k, v); setSp(n, {replace: true}); };

  useEffect(() => {
    let live = true;
    setD(undefined);
    api<Res>(`/top?by=${by}&period=${timeless(by) ? 'all' : period}`).then((r) => live && setD(r), () => live && setD(null));
    return () => { live = false; };
  }, [by, period, user?.id]);

  const list = d?.list ?? [];
  const pod = [list[1], list[0], list[2]];
  const meIn = !!user && list.some((r) => r.user.id === user.id);
  const def = BY.find((b) => b.v === by)!;
  return (
    <div className="wrap top">
      <SecH title="Топ игроков" sub={def.d} more={<Link to="/season" className="btn btn-sm btn-ghost"><I.medal className="ico" />Сезонный пропуск</Link>} />
      <div className="top-ctl">
        <div className="top-by">
          {BY.map((b) => { const Ico = I[b.i] as any; return <button key={b.v} className={clsx('top-tab', by === b.v && 'on')} onClick={() => set('by', b.v)}><Ico />{b.l}</button>; })}
        </div>
        {!timeless(by) ? <Seg value={period} onChange={(v) => set('period', v)} options={PER} /> : <span className="chip">{by === 'season' ? d?.season.name || 'Текущий сезон' : 'За всё время'}</span>}
      </div>

      {d === undefined && <div className="empty"><span className="spin" /> Загружаем рейтинг…</div>}
      {d === null && <div className="empty">Не удалось загрузить рейтинг. Попробуйте обновить страницу</div>}
      {d && !list.length && <div className="empty panel glass"><I.trophy /><b>Пока пусто</b><span className="mu">За этот период ещё никто не попал в рейтинг — станьте первым!</span><Link to="/" className="btn btn-or btn-sm">Открыть кейс</Link></div>}

      <AnimatePresence mode="wait">
        {d && list.length > 0 && (
          <motion.div key={by + period} initial={{opacity: 0, y: 10}} animate={{opacity: 1, y: 0}} exit={{opacity: 0}} transition={{duration: 0.25}}>
            <div className="top-pod">
              {pod.map((r, i) => r ? (
                <Link key={r.user.id} to={'/user/' + r.user.id} className={clsx('tp', 'p' + r.rank, user?.id === r.user.id && 'me')}>
                  <span className="tp-medal disp">{r.rank}</span>
                  <Avatar src={r.user.avatar} frame={r.user.frame} size={r.rank === 1 ? 96 : 76} lv={r.user.level} />
                  <b className="tp-name">{r.user.name}</b>
                  {by === 'best' && r.skin && SKIN[r.skin] && <img className="tp-skin" src={SKIN[r.skin].img} alt="" style={{'--rc': RARITY[SKIN[r.skin].rarity].color} as any} />}
                  <span className="tp-v disp">{val(by, r.v)}</span>
                  {by === 'best' && r.skin && SKIN[r.skin] && <small className="mu tp-sk">{fullName(SKIN[r.skin])}</small>}
                  {by === 'season' && <small className="mu">Уровень сезона {r.user.tier}</small>}
                  <i className="tp-base" />
                </Link>
              ) : <span key={'e' + i} className="tp ghost" />)}
            </div>
            <div className="top-list panel glass">
              {list.slice(3).map((r) => (
                <Link key={r.user.id} to={'/user/' + r.user.id} className={clsx('tr', user?.id === r.user.id && 'me')}>
                  <span className="tr-n">{r.rank}</span>
                  <Avatar src={r.user.avatar} frame={r.user.frame} size={38} />
                  <span className="tr-u"><b>{r.user.name}</b><small className="mu">Ур. {r.user.level}{by === 'season' ? ` · сезон ${r.user.tier}` : ''}</small></span>
                  {by === 'best' && r.skin && SKIN[r.skin] && <span className="tr-sk"><img src={SKIN[r.skin].img} alt="" /><small className="mu">{fullName(SKIN[r.skin])}</small></span>}
                  <span className="tr-v">{val(by, r.v)}</span>
                </Link>
              ))}
              {list.length <= 3 && <div className="mu top-few">Остальные места пока свободны</div>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {d && user && !meIn && (
        <div className="top-me panel glass">
          <Avatar src={user.avatar} frame={useStore.getState().profile.frame} size={36} />
          {d.mine ? <span>Ваше место — <b>#{num(d.mine.rank)}</b> · {val(by, d.mine.v)}</span> : <span className="mu">Вас пока нет в этом рейтинге — сыграйте, чтобы попасть в таблицу</span>}
          <Link to={by === 'upgrades' ? '/upgrade' : '/'} className="btn btn-sm btn-or">Играть</Link>
        </div>
      )}
    </div>
  );
}
