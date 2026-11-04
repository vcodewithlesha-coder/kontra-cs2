import React from 'react';
import {Link} from 'react-router-dom';
import {Social} from './Icons';
import {useFeed} from '../store';
import {num} from '../lib/format';

export default function Footer() {
  const opened = useFeed((s) => s.opened);
  return (
    <footer className="ftr">
      <div className="hazard" />
      <div className="wrap ftr-in">
        <div className="brand">
          <img src="brand/logo-h.webp" alt="KONTRA" />
          <p>Кейсы CS2, батлы, апгрейды и контракты. Мгновенный вывод скинов в Steam через трейд-ботов 24/7.</p>
          <div className="socials">
            <Link to="/bonus" aria-label="Telegram"><Social.tg /></Link>
            <Link to="/bonus" aria-label="ВКонтакте"><Social.vk /></Link>
            <Link to="/support" aria-label="Discord"><Social.ds /></Link>
            <Link to="/bonus" aria-label="YouTube"><Social.yt /></Link>
          </div>
        </div>
        <div>
          <h5>Игры</h5>
          <ul>
            <li><Link to="/">Кейсы</Link></li>
            <li><Link to="/battles">Батлы</Link></li>
            <li><Link to="/upgrade">Апгрейд</Link></li>
            <li><Link to="/contracts">Контракты</Link></li>
            <li><Link to="/market">Маркет</Link></li>
            <li><Link to="/season">Сезонный пропуск</Link></li>
            <li><Link to="/top">Топ игроков</Link></li>
          </ul>
        </div>
        <div>
          <h5>Помощь</h5>
          <ul>
            <li><Link to="/support">Поддержка</Link></li>
            <li><Link to="/support#faq">Частые вопросы</Link></li>
            <li><Link to="/fair">Честная игра</Link></li>
            <li><Link to="/bonus">Бонусы и промокоды</Link></li>
            <li><Link to="/partner">Партнёрская программа</Link></li>
          </ul>
        </div>
        <div>
          <h5>Документы</h5>
          <ul>
            <li><Link to="/support#terms">Пользовательское соглашение</Link></li>
            <li><Link to="/support#privacy">Политика конфиденциальности</Link></li>
            <li><Link to="/support#aml">AML и KYC</Link></li>
            <li><Link to="/support#responsible">Ответственная игра</Link></li>
          </ul>
        </div>
        <div>
          <h5>Способы оплаты</h5>
          <div className="pays">
            <span className="pay">СБП</span><span className="pay">МИР</span><span className="pay">VISA</span><span className="pay">MASTERCARD</span><span className="pay">ЮMONEY</span><span className="pay">USDT</span><span className="pay">BTC</span>
          </div>
          <div className="ftr-cnt"><b>{num(opened)}</b> кейсов открыто</div>
        </div>
      </div>
      <div className="wrap ftr-b">
        <div className="row"><span className="age">18+</span><span>© 2025 KONTRA. Все права защищены. Сайт не связан с Valve Corporation. Counter-Strike и Steam — товарные знаки Valve Corporation.</span></div>
        <div className="row ftr-sup"><span className="dot" />Поддержка онлайн 24/7</div>
      </div>
    </footer>
  );
}
