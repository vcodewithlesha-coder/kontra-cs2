import React, {useState} from 'react';
import {useStore, useUI} from '../store';
import {api, errToast} from '../lib/api';
import {rollOf, sha256} from '../lib/rng';
import {SecH, copy} from '../components/ui';
import {I} from '../components/Icons';
import {dateTime} from '../lib/format';

export default function Fair() {
  const fair = useStore((s) => s.fair);
  const [srv, setSrv] = useState(fair.prev?.server || '');
  const [cl, setCl] = useState(fair.prev?.client || fair.client);
  const [nn, setNn] = useState('0');
  const [out, setOut] = useState<{roll: number; hash: string} | null>(null);
  const verify = () => setOut({roll: rollOf(srv.trim(), cl.trim(), +nn || 0), hash: sha256(srv.trim())});
  const G: Record<string, string> = {upgrade: 'Апгрейд', contract: 'Контракт', battle: 'Батл', gold: 'Золотой контейнер'};
  return (
    <div className="wrap fair">
      <SecH title="Честная игра" sub="Provably fair: каждый результат можно проверить" />
      <div className="fair-grid">
        <div className="panel glass fair-b">
          <b className="disp">Текущая пара сидов</b>
          {!fair.hash && <p className="mu">Войдите, чтобы получить свою пару сидов: server seed хранится на сервере, вы видите только его хэш.</p>}
          <div className="fair-f"><span className="label">Хэш server seed (SHA-256)</span><code>{fair.hash || '—'}</code></div>
          <div className="fair-f"><span className="label">Client seed</span><code>{fair.client}</code></div>
          <div className="fair-f"><span className="label">Nonce (номер игры)</span><code>{fair.nonce}</code></div>
          <div className="row" style={{gap: 10, marginTop: 14, flexWrap: 'wrap'}}>
            <button className="btn btn-or" disabled={!fair.hash} onClick={() => api('/fair/rotate', {}).then(() => useUI.getState().toast('Server seed раскрыт, выдан новый', 'ok'), errToast)}><I.refresh className="ico" />Сменить server seed</button>
          </div>
          {fair.prev && (
            <div className="fair-prev">
              <span className="label">Предыдущий server seed (раскрыт)</span>
              <code>{fair.prev.server}</code>
              <small className="mu">Client {fair.prev.client} · сыграно {fair.prev.nonce} игр</small>
              <button className="btn btn-sm btn-ghost" onClick={() => { setSrv(fair.prev!.server); setCl(fair.prev!.client); copy(fair.prev!.server); }}>Подставить в проверку</button>
            </div>
          )}
        </div>
        <div className="panel glass fair-b">
          <b className="disp">Проверка результата</b>
          <p className="mu">roll = HMAC-SHA256(server seed, «client seed:nonce») → первые 13 hex-символов ÷ 2<sup>52</sup>. Число от 0 до 1 сопоставляется с таблицей шансов кейса.</p>
          <input className="field" placeholder="Server seed" value={srv} onChange={(e) => setSrv(e.target.value)} />
          <div className="row"><input className="field" placeholder="Client seed" value={cl} onChange={(e) => setCl(e.target.value)} /><input className="field" placeholder="Nonce" value={nn} onChange={(e) => setNn(e.target.value.replace(/\D/g, ''))} style={{width: 120}} /></div>
          <button className="btn btn-ghost" onClick={verify} disabled={!srv}>Проверить</button>
          {out && <div className="fair-out"><div><span className="label">Roll</span><b className="disp">{out.roll.toFixed(10)}</b></div><div><span className="label">SHA-256 сида</span><code>{out.hash}</code></div></div>}
        </div>
      </div>
      <div className="panel glass tblw" style={{marginTop: 22}}>
        <table className="tbl">
          <thead><tr><th>Nonce</th><th>Игра</th><th>Roll</th><th>Время</th></tr></thead>
          <tbody>
            {fair.log.length ? fair.log.map((l) => <tr key={l.n + l.game + l.at}><td className="hud">{l.n}</td><td>{l.game.startsWith('case:') ? 'Кейс · ' + l.game.slice(5) : G[l.game] || l.game}</td><td className="hud">{l.roll.toFixed(8)}</td><td className="mu">{dateTime(l.at)}</td></tr>) : <tr><td colSpan={4} className="mu" style={{textAlign: 'center', padding: 30}}>Игр на текущем сиде пока нет</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
