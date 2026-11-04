import React, {useCallback, useEffect, useRef, useState} from 'react';
import {useUI} from '../../store';
import {api, errToast} from '../../lib/api';
import {I} from '../../components/Icons';

/* Общие помощники вкладок админки */
/** Загрузка данных вкладки + перезагрузка по требованию */
export function useAdm<T>(path: string | null, every = 0) {
  const [data, setData] = useState<T | null>(null);
  const [err, setErr] = useState('');
  const seq = useRef(0);
  const load = useCallback(async () => {
    if (!path) return;
    const n = ++seq.current;
    try { const r = await api<T>(path, undefined, {defer: true}); if (n === seq.current) { setData(r); setErr(''); } } catch (e: any) { if (n === seq.current) setErr(e.message || 'Ошибка'); }
  }, [path]);
  useEffect(() => {
    load();
    if (!every) return;
    const t = setInterval(() => document.visibilityState === 'visible' && load(), every);
    return () => clearInterval(t);
  }, [load, every]);
  return {data, err, reload: load};
}
export const act = async (fn: () => Promise<unknown>, ok?: string) => { try { await fn(); if (ok) useUI.getState().toast(ok, 'ok'); return true; } catch (e) { errToast(e); return false; } };
export const post = (p: string, b: unknown) => api(p, b, {defer: true});
export const del = (p: string) => api(p, undefined, {method: 'DELETE', defer: true});

export const H = ({t, s, children}: {t: string; s?: string; children?: React.ReactNode}) => <div className="adm-h"><h2 className="disp">{t}</h2>{s && <span className="mu">{s}</span>}<span className="sp" />{children}</div>;
export const Loading = ({err}: {err?: string}) => <div className="panel glass adm-row mu">{err ? <span className="rd">{err}</span> : <><span className="spin" />Загружаем…</>}</div>;
export const Empty = ({cols, t = 'Пусто'}: {cols: number; t?: string}) => <tr><td colSpan={cols} className="mu" style={{textAlign: 'center', padding: 30}}>{t}</td></tr>;


/** Загрузка картинки на сервер: файл → dataURL → /admin/upload → путь uploads/… */
async function uploadFile(f: File) {
  if (f.size > 2.5e6) throw new Error('Картинка больше 2,5 МБ');
  const data = await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(f); });
  const r = await api<{url: string}>('/admin/upload', {data}, {defer: true});
  return r.url;
}
export function Upload({onUrl, label = 'Загрузить'}: {onUrl: (u: string) => void; label?: string}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <input ref={ref} type="file" accept="image/png,image/webp,image/jpeg,image/gif" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true);
        try { onUrl(await uploadFile(f)); } catch (er) { errToast(er); } finally { setBusy(false); }
      }} />
      <button type="button" className="btn btn-sm btn-ghost" onClick={() => ref.current?.click()} disabled={busy}>{busy ? <span className="spin" /> : <I.image className="ico" />}{label}</button>
    </>
  );
}
