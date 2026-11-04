import React from 'react';
import {useUI} from '../store';
import {BASE_PATH} from '../lib/net';

type P = {children: React.ReactNode; scope?: 'page' | 'modal'; resetKey?: string};
type St = {err: Error | null};

/** Ловит ошибки рендера, чтобы вместо чёрного экрана показать аккуратную заглушку. */
export default class ErrorBoundary extends React.Component<P, St> {
  state: St = {err: null};
  static getDerivedStateFromError(err: Error): St { return {err}; }
  componentDidCatch(err: Error, info: React.ErrorInfo) {
    console.warn('[KONTRA] ошибка интерфейса:', err.message, info.componentStack?.split('\n').slice(0, 4).join('\n'));
    if (this.props.scope === 'modal') {
      useUI.getState().close();
      useUI.getState().toast('Окно закрыто из-за ошибки — попробуйте ещё раз', 'err');
      setTimeout(() => this.setState({err: null}), 50);
    }
  }
  componentDidUpdate(prev: P) {
    if (this.state.err && prev.resetKey !== this.props.resetKey) this.setState({err: null});
  }
  render() {
    if (!this.state.err) return this.props.children;
    if (this.props.scope === 'modal') return null;
    return (
      <div className="wrap">
        <div className="crash panel glass grain">
          <img src="brand/emblem.webp" alt="" />
          <div>
            <h2 className="disp">Что-то сломалось</h2>
            <p className="mu">Страница не смогла отрисоваться. Баланс и инвентарь в порядке — попробуйте обновить страницу. Если ошибка повторяется, сбросьте настройки сайта в этом браузере.</p>
            <code className="crash-msg">{this.state.err.message}</code>
            <div className="row" style={{flexWrap: 'wrap', marginTop: 16}}>
              <button className="btn btn-or" onClick={() => location.reload()}>Обновить страницу</button>
              <button className="btn btn-ghost" onClick={() => { history.pushState(null, '', '/'); dispatchEvent(new PopStateEvent('popstate')); this.setState({err: null}); }}>На главную</button>
              <button className="btn btn-line" onClick={() => { localStorage.removeItem('kontra-settings'); location.href = BASE_PATH + '/'; }}>Сбросить настройки</button>
            </div>
          </div>
        </div>
      </div>
    );
  }
}
