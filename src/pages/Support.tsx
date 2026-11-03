import {Link} from 'react-router-dom';
import React, {useEffect, useState} from 'react';
import {useLocation} from 'react-router-dom';
import {AnimatePresence, motion} from 'framer-motion';
import clsx from 'clsx';
import {useStore, useUI} from '../store';
import {api, errToast} from '../lib/api';
import {SecH} from '../components/ui';
import {I, Social} from '../components/Icons';
import {dateTime} from '../lib/format';

const FAQ = [
  ['Как вывести скин в Steam?', 'Откройте профиль → «Склад», нажмите на предмет и выберите «Вывести». Бот отправит предложение обмена на вашу трейд-ссылку. Сверьте код безопасности и примите обмен в Steam.'],
  ['Сколько идёт вывод?', 'Обычно 1–3 минуты. Дорогие предметы (от 50 000 ₽) проходят ручную проверку — до 15 минут. Если предмета нет у ботов, мы закупаем его на маркете — до 2 часов.'],
  ['Что такое Золотая пломба?', 'Особый дроп, который может выпасть в любом платном кейсе. Пломба вскрывает Золотой контейнер, внутри только ★ ножи и перчатки. Шанс указан на странице каждого кейса.'],
  ['Как устроены батлы?', 'Все участники по очереди открывают одинаковые кейсы. Побеждает тот, у кого суммарная стоимость дропа выше — он забирает все предметы. В безумном режиме — наоборот. В режиме 2×2 считается сумма команды.'],
  ['Как считается шанс апгрейда?', 'Шанс = (стоимость ставки ÷ стоимость цели) × 0,94, но не более 78%. Шанс виден до старта, а результат определяет сервер по provably fair — его можно проверить в разделе «Честная игра».'],
  ['Почему я не могу открыть ежедневный кейс?', 'Он доступен раз в 24 часа с момента последнего открытия. Таймер виден на карточке кейса и в разделе «Бонусы».'],
  ['Можно ли вернуть деньги?', 'Неиспользованный баланс можно вернуть тем же способом, которым он был внесён, в течение 14 дней. Напишите в поддержку с номером операции.'],
];
const DOCS = [
  {id: 'terms', t: 'Пользовательское соглашение', p: 'Используя сайт, вы подтверждаете, что вам исполнилось 18 лет, и соглашаетесь с правилами сервиса. Виртуальные предметы предоставляются «как есть». Запрещено использование нескольких аккаунтов, ботов и уязвимостей сервиса.'},
  {id: 'privacy', t: 'Политика конфиденциальности', p: 'Мы получаем от Steam только публичные данные профиля: SteamID, ник и аватар. Пароль от Steam нам недоступен. Платёжные данные обрабатывает платёжный партнёр, KONTRA их не хранит.'},
  {id: 'aml', t: 'AML и KYC', p: 'Для выводов на крупные суммы мы можем запросить подтверждение личности. Операции, похожие на отмывание средств, блокируются до выяснения обстоятельств.'},
  {id: 'responsible', t: 'Ответственная игра', p: 'Открытие кейсов — развлечение, а не способ заработка. Устанавливайте лимиты, делайте перерывы. По запросу в поддержку мы можем временно или навсегда ограничить доступ к аккаунту.'},
];

export default function Support() {
  const loc = useLocation();
  const [open, setOpen] = useState<number | null>(0);
  const [topic, setTopic] = useState('Вывод предметов');
  const [text, setText] = useState('');
  const tickets = useStore((s) => s.tickets);
  const user = useStore((s) => s.user);
  const [busy, setBusy] = useState(false);
  const [openT, setOpenT] = useState<string | null>(null);
  useEffect(() => {
    const h = loc.hash.replace('#', '');
    if (h) setTimeout(() => document.getElementById(h)?.scrollIntoView({behavior: 'smooth', block: 'start'}), 80);
  }, [loc]);
  const send = async () => {
    if (!user) { useUI.getState().open('login'); return; }
    if (text.trim().length < 10) { useUI.getState().toast('Опишите проблему подробнее', 'err'); return; }
    setBusy(true);
    try {
      const r = await api<{id: string}>('/tickets', {topic, text: text.trim()});
      useUI.getState().toast(`Обращение ${r.id} создано — ответ появится здесь`, 'ok');
      setText('');
    } catch (e) { errToast(e); } finally { setBusy(false); }
  };
  const ST: Record<string, [string, string]> = {open: ['В работе', 'var(--gd)'], answered: ['Есть ответ', 'var(--gn)'], closed: ['Закрыто', 'var(--mu)']};
  return (
    <div className="wrap sup-page">
      <SecH title="Поддержка" sub="Отвечаем 24/7, в среднем за 4 минуты" />
      <div className="sp-top">
        <button className="sp-card panel glass" onClick={() => dispatchEvent(new Event('kontra:support'))}><I.chat /><b>Онлайн-чат</b><small className="mu">Ответ за пару минут</small></button>
        <Link className="sp-card panel glass" to="/support"><Social.tg /><b>Telegram</b><small className="mu">@kontra_support</small></Link>
        <Link className="sp-card panel glass" to="/support"><Social.ds /><b>Discord</b><small className="mu">Сообщество и розыгрыши</small></Link>
      </div>
      <div className="sp-grid">
        <section id="faq">
          <h3 className="disp sp-h">Частые вопросы</h3>
          <div className="faq">
            {FAQ.map(([q, a], i) => (
              <div key={i} className={clsx('faq-i panel', open === i && 'on')}>
                <button onClick={() => setOpen(open === i ? null : i)}><span>{q}</span><I.plus className="ico" /></button>
                <AnimatePresence initial={false}>
                  {open === i && <motion.div initial={{height: 0, opacity: 0}} animate={{height: 'auto', opacity: 1}} exit={{height: 0, opacity: 0}} className="faq-a"><p>{a}</p></motion.div>}
                </AnimatePresence>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3 className="disp sp-h">Обращение</h3>
          <div className="panel glass sp-form">
            <label className="label">Тема</label>
            <select className="field sel" value={topic} onChange={(e) => setTopic(e.target.value)}>
              {['Вывод предметов', 'Пополнение баланса', 'Промокоды и бонусы', 'Батлы и апгрейды', 'Аккаунт', 'Другое'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <label className="label">Сообщение</label>
            <textarea className="field" rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Опишите проблему, укажите номер вывода или операции" />
            <button className="btn btn-or" onClick={send} disabled={busy}>{busy ? 'Отправляем…' : 'Отправить'}</button>
          </div>
          {tickets.length > 0 && (
            <div className="panel glass sp-t">
              {tickets.map((t) => (
                <div key={t.id} className={clsx('sp-ti', openT === t.id && 'on')}>
                  <button className="row" onClick={() => setOpenT(openT === t.id ? null : t.id)}><b className="hud">{t.id}</b><span className="grow">{t.topic}</span><small className="mu">{dateTime(t.at)}</small><span className="st" style={{color: ST[t.status]?.[1]}}>{ST[t.status]?.[0]}</span></button>
                  {openT === t.id && (
                    <div className="sp-tb">
                      {t.body && <p className="mu">{t.body}</p>}
                      {t.reply ? <p className="sp-rep"><b>Поддержка KONTRA:</b> {t.reply}</p> : <p className="mu"><small>Ответа пока нет — оператор ответит здесь.</small></p>}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
      <section className="docs">
        {DOCS.map((d) => (
          <article key={d.id} id={d.id} className="panel glass doc">
            <h4 className="disp">{d.t}</h4>
            <p className="mu">{d.p}</p>
          </article>
        ))}
      </section>
    </div>
  );
}
