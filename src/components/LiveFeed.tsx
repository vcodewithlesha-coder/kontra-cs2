import React, {useState} from 'react';
import {useNavigate} from 'react-router-dom';
import clsx from 'clsx';
import {CASE, RARITY, SKIN, caseImg, fullName} from '../data/catalog';
import {useFeed} from '../store';
import {rub} from '../lib/format';

const SRC_LABEL: Record<string, string> = {upgrade: 'Апгрейд', battle: 'Батл', contract: 'Контракт', gold: 'Золотая пломба', market: 'Маркет', bonus: 'Бонус'};

export default function LiveFeed() {
  const drops = useFeed((s) => s.drops);
  const [f, setF] = useState<'all' | 'top'>('all');
  const nav = useNavigate();
  const list = (f === 'top' ? drops.filter((d) => SKIN[d.skin].price >= 4000 || RARITY[SKIN[d.skin].rarity].tier >= 5) : drops).slice(0, 26);
  return (
    <div className="feed">
      <div className="feed-l">
        <div className="live"><i className="dot" /><span>LIVE</span></div>
        <div className="ft">
          <button className={f === 'all' ? 'on' : ''} onClick={() => setF('all')}>Все</button>
          <button className={f === 'top' ? 'on' : ''} onClick={() => setF('top')}>Топ</button>
        </div>
      </div>
      <div className="feed-track">
        {list.map((d, i) => {
          const s = SKIN[d.skin];
          const r = RARITY[s.rarity];
          const c = CASE[d.caseId];
          const go = () => (d.src === 'upgrade' ? nav('/upgrade') : d.src === 'battle' ? nav('/battles') : d.src === 'contract' ? nav('/contracts') : nav('/case/' + d.caseId));
          return (
            <button key={d.id} className={clsx('fd', i === 0 && 'new', r.tier >= 5 && 'top', d.me && 'me')} style={{'--rc': r.color} as any} onClick={go} title={`${fullName(s)} (${s.wear})`}>
              <div className="fd-in">
                <div className="fd-f">
                  <img src={s.img} alt="" loading="lazy" />
                  <div className="n"><em>{s.weapon}</em>{s.name}</div>
                </div>
                <div className="fd-b">
                  {d.src === 'case' || d.src === 'gold' ? <img className="case" src={caseImg(d.src === 'gold' ? 'gold' : d.caseId)} alt="" loading="lazy" /> : <span className="fd-mode">{SRC_LABEL[d.src]}</span>}
                  <div className="fd-cn">{d.src === 'case' ? c?.name : d.src === 'gold' ? 'Золотой контейнер' : rub(s.price)}</div>
                  <div className="u"><img src={d.user.avatar} alt="" />{d.user.name}</div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
