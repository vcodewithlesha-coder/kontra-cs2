import React, {useRef, useState} from 'react';
import {AnimatePresence} from 'framer-motion';
import clsx from 'clsx';
import {useUI} from '../../store';
import {I} from '../../components/Icons';
import {Modal} from '../../components/ui';
import {errToast} from '../../lib/api';
import {apiUrl, creds, headers} from '../../lib/net';
import {rub, num, dateTime, ago} from '../../lib/format';
import {act, post, del, useAdm, H, Loading, Empty} from './kit';

/* Вкладка «Цены и бэкапы»: автообновление цен скинов со Skinport + резервные копии базы */
type Mover = {id: string; name: string; from: number; to: number};
type Report = {up: Mover[]; down: Mover[]; outliers: Mover[]; official: Mover[]; economy: {id: string; name: string; rtp: number; want: number}[]; missing: number; total: number};
type Run = {id: number; at: number; ms: number; source: string; ok: boolean | null; fetched: number; matched: number; changed: number; skipped: number; official: number; error: string | null};
type PricesD = {hours: number; maxJump: number; running: boolean; okAt: number; next: number; report: Report | null; reportId: number; runs: Run[]};
type BFile = {name: string; size: number; at: number; encrypted: boolean};
type BLog = {id: number; at: number; kind: string; source: string; name: string; size: number; rows: number; files: number; ms: number; ok: boolean; error: string | null; offsite: string | null};
type BackD = {dir: string; hours: number; keep: number; encrypted: boolean; telegram: boolean; busy: boolean; files: BFile[]; log: BLog[]};

const SRC: Record<string, string> = {auto: 'Авто', admin: 'Админ', cli: 'Консоль', 'pre-restore': 'Страховочная', upload: 'Загружена'};
const size = (b: number) => (b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' МБ' : Math.max(1, Math.round(b / 1024)) + ' КБ');
const pct = (m: Mover) => { const p = (m.to / m.from - 1) * 100; return (p > 0 ? '+' : '') + (Math.abs(p) >= 100 ? Math.round(p) : p.toFixed(1).replace('.', ',')) + '%'; };
const srcOf = (name: string) => name.match(/^kontra-[\d-]+-([a-z-]+)\.json/)?.[1] || '';
const toast = (t: string, k: 'ok' | 'gold' = 'ok') => useUI.getState().toast(t, k);

export function Data() {
  return <div className="dt"><Prices /><Backups /></div>;
}

/* ---------------------------------- цены ---------------------------------- */
function Movers({t, list, c}: {t: string; list: Mover[]; c: string}) {
  return (
    <div className="panel glass dt-mv">
      <b className="hud">{t}</b>
      {!list.length && <span className="mu">Нет</span>}
      {list.map((m) => (
        <div key={m.id} className="dt-mvr"><span className="grow" title={m.name}>{m.name}</span><span className="mu hud">{rub(m.from)} → {rub(m.to)}</span><b className={clsx('hud', c)}>{pct(m)}</b></div>
      ))}
    </div>
  );
}
function Prices() {
  const {data: d, err, reload} = useAdm<PricesD>('/admin/prices', 15000);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<'' | 'sync' | 'force'>('');
  const sync = async (force: boolean) => {
    setBusy(force ? 'force' : 'sync');
    try {
      await act(async () => {
        const r = await post('/admin/prices/sync', {force}) as any;
        toast(`Цены обновлены: изменено ${num(r.changed)} из ${num(r.matched)}${r.skipped ? `, выбросов ${r.skipped}` : ''}${r.official ? `, кейсов пересчитано ${r.official}` : ''}`);
      });
    } finally { setBusy(''); reload(); }
  };
  const head = <H t="Цены скинов" s={d ? `Skinport · ${d.hours ? `каждые ${d.hours} ч` : 'автообновление выключено (PRICE_SYNC_HOURS=0)'}` : undefined}>
    <button className="btn btn-or btn-sm" disabled={!!busy || d?.running} onClick={() => sync(false)}>{busy === 'sync' || d?.running ? <span className="spin" /> : <I.refresh className="ico" />}Обновить цены сейчас</button>
  </H>;
  if (!d) return <>{head}<Loading err={err} /></>;
  const last = d.runs.find((r) => r.ok), rep = d.report;
  const kpi = [
    {l: 'Последнее обновление', v: d.okAt ? ago(d.okAt) : 'ещё не было', s: d.okAt ? dateTime(d.okAt) : '', c: 'var(--gn)'},
    {l: 'Следующее', v: !d.hours ? 'выключено' : d.next <= Date.now() + 60_000 ? 'скоро' : dateTime(d.next).replace(/^.*?,\s*/, ''), s: d.hours ? dateTime(d.next) : '', c: 'var(--or)'},
    {l: 'Изменено цен', v: last ? num(last.changed) : '—', s: last ? `совпало ${num(last.matched)} из ${num(last.fetched)} лотов Skinport` : '', c: '#66c0f4'},
    {l: 'Выбросы', v: last ? num(last.skipped) : '—', s: `скачок больше ×${d.maxJump} — не применён`, c: last?.skipped ? 'var(--gd)' : 'var(--tx)'},
  ];
  return (
    <>
      {head}
      <div className="adm-kpi dt-kpi">
        {kpi.map((k) => <div key={k.l} className="panel glass kpi" style={{'--kc': k.c} as any}><small>{k.l}</small><b>{k.v}</b>{k.s && <span className="mu kpi-s">{k.s}</span>}</div>)}
      </div>
      {rep && (
        <>
          <div className="adm-2 dt-2">
            <Movers t="Сильнее всего подорожали" list={rep.up.slice(0, 8)} c="gn" />
            <Movers t="Сильнее всего подешевели" list={rep.down.slice(0, 8)} c="rd" />
          </div>
          {!!rep.outliers.length && (
            <div className="panel glass dt-mv dt-out">
              <div className="row"><b className="hud">Выбросы — цены не изменены</b><span className="sp" /><button className="btn btn-sm btn-line" disabled={!!busy || d.running} onClick={() => sync(true)}>{busy === 'force' ? <span className="spin" /> : <I.check className="ico" />}Принять выбросы</button></div>
              <small className="mu">Цена на Skinport отличается больше чем в {d.maxJump} раза — обычно это единичный лот по странной цене. Проверьте и при необходимости примите (обновление без проверки скачков).</small>
              {rep.outliers.map((m) => <div key={m.id} className="dt-mvr"><span className="grow" title={m.name}>{m.name}</span><span className="mu hud">{rub(m.from)} → {rub(m.to)}</span><b className="hud gd">{(m.to / m.from).toFixed(1).replace('.', ',')}×</b></div>)}
            </div>
          )}
          {(!!rep.official.length || !!rep.economy.length) && (
            <div className="adm-2 dt-2">
              <div className="panel glass dt-mv">
                <b className="hud">Цены официальных кейсов</b>
                <small className="mu">Пересчитываются автоматически, чтобы RTP оставался заданным. Цены ваших кейсов не трогаются.</small>
                {!rep.official.length && <span className="mu">Без изменений</span>}
                {rep.official.slice(0, all ? 99 : 8).map((m) => <div key={m.id} className="dt-mvr"><span className="grow">{m.name}</span><span className="mu hud">{rub(m.from)} → {rub(m.to)}</span><b className={clsx('hud', m.to > m.from ? 'gn' : 'rd')}>{pct(m)}</b></div>)}
                {rep.official.length > 8 && <button className="chip dt-more" onClick={() => setAll(!all)}>{all ? 'Свернуть' : `Показать все ${rep.official.length}`}</button>}
              </div>
              <div className="panel glass dt-mv">
                <b className="hud">Проверка экономики</b>
                {!rep.economy.length ? <span className="gn">Все кейсы в пределах ±3% от RTP</span> : <small className="mu">RTP отличается от заданного больше чем на 3% (из-за округления цены или дорогих предметов) — проверьте во вкладке «Кейсы».</small>}
                {rep.economy.map((e) => <div key={e.id} className="dt-mvr"><span className="grow">{e.name}</span><span className="mu hud">нужно {(e.want * 100).toFixed(1)}%</span><b className="hud gd">{(e.rtp * 100).toFixed(1)}%</b></div>)}
              </div>
            </div>
          )}
        </>
      )}
      <div className="panel glass tblw">
        <table className="tbl">
          <thead><tr><th>Когда</th><th>Запуск</th><th>Результат</th><th>Лотов</th><th>Совпало</th><th>Изменено</th><th>Выбросов</th><th>Кейсов</th><th>Время</th></tr></thead>
          <tbody>
            {!d.runs.length && <Empty cols={9} t="Обновлений ещё не было" />}
            {d.runs.map((r) => (
              <tr key={r.id}>
                <td className="mu" title={dateTime(r.at)}>{ago(r.at)}</td><td>{SRC[r.source] || r.source}</td>
                <td>{r.ok === null ? <span className="chip">идёт…</span> : r.ok ? <span className="chip gn">готово</span> : <span className="chip rd" title={r.error || ''}>ошибка</span>}{!r.ok && r.error && <small className="rd dt-err">{r.error}</small>}</td>
                <td className="hud">{num(r.fetched)}</td><td className="hud">{num(r.matched)}</td><td className="hud">{num(r.changed)}</td><td className="hud">{num(r.skipped)}</td><td className="hud">{num(r.official)}</td>
                <td className="mu hud">{r.ms ? (r.ms / 1000).toFixed(1).replace('.', ',') + ' с' : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

/* ---------------------------------- резервные копии ---------------------------------- */
async function download(name: string) {
  const r = await fetch(apiUrl('/admin/backups/' + encodeURIComponent(name)), {credentials: creds, headers: headers(false)});
  if (!r.ok) throw new Error((await r.json().catch(() => null))?.error || 'Не удалось скачать файл');
  const url = URL.createObjectURL(await r.blob());
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
function Backups() {
  const {data: d, err, reload} = useAdm<BackD>('/admin/backups', 20000);
  const [busy, setBusy] = useState('');
  const [rest, setRest] = useState<BFile | null>(null);
  const [up, setUp] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const run = async (k: string, fn: () => Promise<unknown>, ok?: string) => { setBusy(k); try { await act(fn, ok); } finally { setBusy(''); reload(); } };
  const head = <H t="Резервные копии" s={d ? `${d.hours ? `каждые ${d.hours} ч` : 'автокопии выключены (BACKUP_HOURS=0)'} · хранится ${d.keep}` : undefined}>
    <input ref={fileRef} type="file" accept=".gz,.enc" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setUp(f); }} />
    <button className="btn btn-sm btn-ghost" disabled={!!busy || d?.busy} onClick={() => fileRef.current?.click()}><I.box className="ico" />Загрузить файл</button>
    <button className="btn btn-or btn-sm" disabled={!!busy || d?.busy} onClick={() => run('make', async () => { const b = await post('/admin/backups', {}) as any; toast(`Копия создана: ${num(b.rows)} строк, ${size(b.size)}${b.offsite ? ' · ' + b.offsite : d?.telegram ? ' · отправлена в Telegram' : ''}`); })}>
      {busy === 'make' ? <span className="spin" /> : <I.shield className="ico" />}Создать копию</button>
  </H>;
  if (!d) return <>{head}<Loading err={err} /></>;
  return (
    <>
      {head}
      <div className="panel glass adm-row dt-info">
        <span className="chip"><I.box className="ico" />Папка: {d.dir}</span>
        <span className={clsx('chip', d.encrypted ? 'gn' : 'or')} title="Переменная BACKUP_PASSWORD"><I.lock className="ico" />{d.encrypted ? 'Шифрование AES-256: вкл' : 'Без шифрования (BACKUP_PASSWORD)'}</span>
        <span className={clsx('chip', d.telegram ? 'gn' : 'or')} title="BACKUP_TG_TOKEN + BACKUP_TG_CHAT"><I.send className="ico" />{d.telegram ? 'Копия в Telegram: вкл' : 'Telegram не настроен'}</span>
        <small className="mu">Сессии в копию не попадают. Храните копии вне сервера: скачивайте или включите отправку в Telegram — на бесплатном хостинге диск может очищаться.</small>
      </div>
      <div className="panel glass tblw">
        <table className="tbl">
          <thead><tr><th>Файл</th><th>Тип</th><th>Размер</th><th>Создан</th><th /></tr></thead>
          <tbody>
            {!d.files.length && <Empty cols={5} t="Копий пока нет" />}
            {d.files.map((f) => (
              <tr key={f.name}>
                <td className="hud dt-fn" title={f.name}>{f.encrypted && <I.lock className="ico gn" />}{f.name}</td>
                <td>{SRC[srcOf(f.name)] || '—'}</td>
                <td className="hud">{size(f.size)}</td>
                <td className="mu" title={dateTime(f.at)}>{ago(f.at)}</td>
                <td><div className="row dt-act">
                  <button className="btn btn-sm btn-ghost" disabled={busy === 'dl' + f.name} onClick={() => run('dl' + f.name, () => download(f.name))}>{busy === 'dl' + f.name ? <span className="spin" /> : <I.arrow className="ico dt-dl" />}Скачать</button>
                  <button className="btn btn-sm btn-line" disabled={!!busy || d.busy} onClick={() => setRest(f)}><I.refresh className="ico" />Восстановить</button>
                  <button className="iconbtn" title="Удалить" disabled={!!busy} onClick={() => confirm(`Удалить копию ${f.name}?`) && run('rm', () => del('/admin/backups/' + encodeURIComponent(f.name)), 'Копия удалена')}><I.trash className="ico" /></button>
                </div></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="panel glass tblw">
        <table className="tbl">
          <thead><tr><th>Когда</th><th>Действие</th><th>Запуск</th><th>Файл</th><th>Строк</th><th>Размер</th><th>Время</th><th>Статус</th></tr></thead>
          <tbody>
            {!d.log.length && <Empty cols={8} t="Журнал пуст" />}
            {d.log.map((l) => (
              <tr key={l.id}>
                <td className="mu" title={dateTime(l.at)}>{ago(l.at)}</td>
                <td><b>{l.kind === 'restore' ? 'Восстановление' : 'Копия'}</b></td><td>{SRC[l.source] || l.source}</td>
                <td className="hud mu dt-fn" title={l.name}>{l.name || '—'}</td>
                <td className="hud">{l.rows ? num(l.rows) : '—'}</td><td className="hud">{l.size ? size(l.size) : '—'}</td><td className="mu hud">{(l.ms / 1000).toFixed(1).replace('.', ',')} с</td>
                <td>{l.ok ? <span className="chip gn">ок</span> : <span className="chip rd" title={l.error || ''}>ошибка</span>}{(l.error || l.offsite) && <small className={clsx('dt-err', l.ok ? 'mu' : 'rd')}>{l.error || l.offsite}</small>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AnimatePresence>
        {rest && <Restore key="r" f={rest} onClose={() => setRest(null)} />}
        {up && <UploadB key="u" f={up} onClose={() => setUp(null)} onDone={reload} />}
      </AnimatePresence>
    </>
  );
}

function Restore({f, onClose}: {f: BFile; onClose: () => void}) {
  const [word, setWord] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = word.trim().toUpperCase() === 'ВОССТАНОВИТЬ';
  const go = async () => {
    setBusy(true);
    try {
      const r = await post('/admin/backups/' + encodeURIComponent(f.name) + '/restore', {confirm: word, password: pw || undefined}) as any;
      toast(`База восстановлена: ${num(r.rows)} строк. Все сессии сброшены — войдите заново`, 'gold');
      setTimeout(() => location.assign('/'), 2200);
    } catch (e) { errToast(e); setBusy(false); }
  };
  return (
    <Modal onClose={busy ? () => {} : onClose} w={560} className="dt-m" hz="#ff3b3b">
      <h3>Восстановить базу</h3>
      <p className="mu">Все текущие данные — игроки, балансы, инвентари, выводы, кейсы и настройки — будут заменены данными из копии <b className="hud">{f.name}</b> ({dateTime(f.at)}).</p>
      <ul className="dt-ul mu">
        <li>Файл сначала полностью проверяется — повреждённая копия не применится.</li>
        <li>Перед восстановлением создаётся страховочная копия текущей базы.</li>
        <li>Всё выполняется одной транзакцией: при ошибке база останется как была.</li>
        <li>Все игроки и вы будете разлогинены.</li>
      </ul>
      {f.encrypted && <input className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Пароль копии (пусто — BACKUP_PASSWORD сервера)" autoComplete="off" />}
      <input className="field" value={word} onChange={(e) => setWord(e.target.value)} placeholder="Введите слово ВОССТАНОВИТЬ" autoFocus onKeyDown={(e) => e.key === 'Enter' && ok && !busy && go()} />
      <div className="row dt-mb">
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Отмена</button>
        <button className="btn btn-red" disabled={!ok || busy} onClick={go}>{busy ? <span className="spin" /> : <I.refresh className="ico" />}Восстановить</button>
      </div>
    </Modal>
  );
}

function UploadB({f, onClose, onDone}: {f: File; onClose: () => void; onDone: () => void}) {
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const enc = /\.enc$/i.test(f.name);
  const go = async () => {
    setBusy(true);
    try {
      const h = {...headers(false), 'content-type': 'application/octet-stream'} as Record<string, string>;
      if (pw) h['x-backup-password'] = pw;
      const r = await fetch(apiUrl('/admin/backups/upload'), {method: 'POST', credentials: creds, headers: h, body: f});
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error || 'Не удалось загрузить файл');
      toast(`Копия загружена и проверена: ${num(j.check.rows)} строк от ${dateTime(j.check.at)}. Теперь её можно восстановить`);
      onDone(); onClose();
    } catch (e) { errToast(e); setBusy(false); }
  };
  return (
    <Modal onClose={busy ? () => {} : onClose} w={520} className="dt-m">
      <h3>Загрузить копию</h3>
      <p className="mu"><b className="hud">{f.name}</b> · {size(f.size)}</p>
      <p className="mu">Файл будет сохранён на сервере и полностью проверен (целостность, версия схемы). Сама база при загрузке не меняется.</p>
      {enc && <input className="field" type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Пароль копии (пусто — BACKUP_PASSWORD сервера)" autoComplete="off" />}
      <div className="row dt-mb">
        <button className="btn btn-ghost" onClick={onClose} disabled={busy}>Отмена</button>
        <button className="btn btn-or" disabled={busy} onClick={go}>{busy ? <span className="spin" /> : <I.box className="ico" />}Загрузить и проверить</button>
      </div>
    </Modal>
  );
}
