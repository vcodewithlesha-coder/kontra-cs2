import React from 'react';
import {Link} from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="wrap nf">
      <img src="brand/emblem.webp" alt="" />
      <span className="stamp" style={{'--sc': 'var(--rd)'} as any}>Груз не найден</span>
      <h1 className="disp">404</h1>
      <p className="mu">Этот контейнер списали или он никогда не приходил в порт.</p>
      <Link to="/" className="btn btn-or btn-lg">На главную</Link>
    </div>
  );
}
