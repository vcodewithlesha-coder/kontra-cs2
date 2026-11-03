import React, {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {I} from './Icons';
import {useStore, useUI} from '../store';
import {api} from '../lib/api';
import {sfx} from '../lib/sound';

type M = {me?: boolean; text: string; at: number};
const OP = {name: 'Енот Саня', avatar: 'avatars/a01.webp'};
const QUICK = ['Не пришёл вывод', 'Как пополнить баланс?', 'Не работает промокод', 'Что такое золотая пломба?', 'Позвать оператора'];

const answer = (q: string): string => {
  const t = q.toLowerCase();
  if (/вывод|трейд|обмен|бот/.test(t)) return 'Выводы идут через наших трейд-ботов. Обычно обмен приходит за 1–3 минуты.\n\nПроверьте, что в профиле указана актуальная трейд-ссылка и инвентарь Steam открыт. Если обмен висит дольше 15 минут — напишите номер вывода, разберёмся.';
  if (/попол|оплат|карт|сбп|деньг/.test(t)) return 'Нажмите «+» рядом с балансом. Доступны СБП, карты МИР, Visa/Mastercard, ЮMoney и крипта.\n\nПри пополнении от 1 000 ₽ — +5% сверху, а по промокоду KONTRA ещё +15%.';
  if (/промо|код|бонус/.test(t)) return 'Промокод вводится на странице «Бонусы» или прямо в окне пополнения. Один промокод — одна активация на аккаунт. Действующие: KONTRA (+15% к депозиту), START50 (+50 ₽).';
  if (/пломб|золот|контейнер/.test(t)) return 'Золотая пломба может выпасть в любом платном кейсе вместо предмета (шанс указан на странице кейса). Она вскрывает Золотой контейнер — внутри только ★ ножи и перчатки.';
  if (/честн|шанс|подкрут|fair/.test(t)) return 'Каждое открытие проверяется: результат = HMAC-SHA256(server seed, client seed:nonce). Хэш server seed виден заранее, сам seed раскрывается после смены. Подробнее — раздел «Честная игра».';
  if (/акк|бан|блок/.test(t)) return 'Пришлите, пожалуйста, ваш SteamID64 из профиля — проверю статус аккаунта.';
  return 'Понял вас. Уточните, пожалуйста, детали — номер вывода или операции из профиля, если есть. Если нужно, позову дежурного оператора.';
};

export default function SupportWidget() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<M[]>([{text: 'Привет! Я Саня, дежурный по порту KONTRA. Чем помочь?', at: Date.now()}]);
  const [typing, setTyping] = useState(false);
  const [v, setV] = useState('');
  const body = useRef<HTMLDivElement>(null);
  const user = useStore((s) => s.user);
  const tickets = useStore((s) => s.tickets);
  // ответы операторов на обращения приходят сюда (и тостом), один раз на каждый ответ
  useEffect(() => {
    let seen: string[] = [];
    try { seen = JSON.parse(localStorage.getItem('kontra-replies') || '[]'); } catch {}
    const fresh = tickets.filter((t) => t.reply && !seen.includes(t.id));
    if (!fresh.length) return;
    setMsgs((m) => [...m, ...fresh.map((t) => ({text: `Ответ по обращению ${t.id}:\n\n${t.reply}`, at: Date.now()}))]);
    useUI.getState().toast(`Поддержка ответила на обращение ${fresh[0].id}`, 'info');
    localStorage.setItem('kontra-replies', JSON.stringify([...seen, ...fresh.map((t) => t.id)].slice(-100)));
  }, [tickets]);

  useEffect(() => { body.current?.scrollTo({top: 99999, behavior: 'smooth'}); }, [msgs, typing, open]);
  useEffect(() => {
    const h = () => setOpen(true);
    addEventListener('kontra:support', h);
    return () => removeEventListener('kontra:support', h);
  }, []);

  const reply = (text: string, delay = 900 + Math.random() * 900) => {
    setTyping(true);
    setTimeout(() => { setTyping(false); setMsgs((m) => [...m, {text, at: Date.now()}]); sfx.coin(); }, delay);
  };
  const send = (q: string) => {
    const t = q.trim();
    if (!t) return;
    setMsgs((m) => [...m, {me: true, text: t, at: Date.now()}]);
    setV('');
    if (/оператор|человек|живой/i.test(t)) {
      if (!user) { reply('Чтобы позвать оператора, войдите в аккаунт — обращение привяжется к нему.'); return; }
      const hist = msgs.filter((m) => m.me).map((m) => m.text).slice(-5).join('\n');
      api<{id: string}>('/tickets', {topic: 'Чат поддержки', text: [hist, t].filter(Boolean).join('\n')})
        .then((r) => reply(`Создал обращение ${r.id}. Оператор ответит здесь и в разделе «Поддержка» — можно закрыть чат.`))
        .catch((e) => reply('Не получилось создать обращение: ' + e.message));
    } else reply(answer(t));
  };
  const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', {hour: '2-digit', minute: '2-digit'});

  return (
    <>
      <button className="sup-btn" onClick={() => { sfx.click(); setOpen(!open); }} aria-label="Поддержка">
        <img src="brand/emblem.webp" alt="" />
        {!open && <i />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div className="sup" initial={{opacity: 0, y: 24, scale: 0.96}} animate={{opacity: 1, y: 0, scale: 1}} exit={{opacity: 0, y: 16, scale: 0.97}} transition={{type: 'spring', stiffness: 340, damping: 28}}>
            <div className="panel glass">
              <div className="sup-h">
                <img src={OP.avatar} alt="" />
                <div className="grow"><b>{OP.name}</b><small>● на связи · отвечает ~1 мин</small></div>
                <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Свернуть"><I.x className="ico" /></button>
              </div>
              <div className="sup-body" ref={body}>
                {msgs.map((m, i) => (
                  <motion.div key={i} className={'msg' + (m.me ? ' me' : '')} initial={{opacity: 0, y: 8}} animate={{opacity: 1, y: 0}}>
                    {m.text}<small>{time(m.at)}</small>
                  </motion.div>
                ))}
                {typing && <div className="typing"><i /><i /><i /></div>}
              </div>
              <div className="quick">{QUICK.map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}</div>
              <form className="sup-in" onSubmit={(e) => { e.preventDefault(); send(v); }}>
                <input className="field" value={v} onChange={(e) => setV(e.target.value)} placeholder="Напишите сообщение…" />
                <button className="btn btn-or" style={{padding: '0 16px'}} aria-label="Отправить"><I.send className="ico" /></button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
