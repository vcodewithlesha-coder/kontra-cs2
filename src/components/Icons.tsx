import React from 'react';
type P = React.SVGProps<SVGSVGElement>;
const S = (d: React.ReactNode, vb = '0 0 24 24') => (p: P) => (
  <svg viewBox={vb} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...p}>{d}</svg>
);
export const I = {
  crate: S(<><path d="M3 8.5 12 4l9 4.5v7L12 20l-9-4.5z" /><path d="M3 8.5 12 13l9-4.5M12 13v7" /><path d="m7.5 6.2 9 4.6" opacity=".5" /></>),
  swords: S(<><path d="M14.5 17.5 3 6V3h3l11.5 11.5" /><path d="m13 19 6-6M16 16l4 4M19 21l2-2" /><path d="M14.5 6.5 18 3h3v3l-3.5 3.5M5 14l-2 2 5 5 2-2" /></>),
  dial: S(<><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="3" /><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" /><path d="m12 9 0-5.5" stroke="var(--or)" /></>),
  contract: S(<><path d="M6 3h9l4 4v14H6z" /><path d="M15 3v4h4M9 12h6M9 16h4" /><path d="m14 18 1.5 1.5L19 16" /></>),
  market: S(<><path d="M3.5 4h2l2.3 10.5h10.4L20.5 7H7" /><circle cx="9.5" cy="19" r="1.4" /><circle cx="17" cy="19" r="1.4" /></>),
  gift: S(<><rect x="3.5" y="8" width="17" height="4" /><path d="M5 12v8.5h14V12M12 8v12.5M12 8C10 4 6.5 4.5 7 7c.3 1 2 1 5 1Zm0 0c2-4 5.5-3.5 5-1-.3 1-2 1-5 1Z" /></>),
  plus: S(<path d="M12 5v14M5 12h14" strokeWidth={2.4} />),
  minus: S(<path d="M5 12h14" strokeWidth={2.4} />),
  x: S(<path d="M6 6l12 12M18 6 6 18" strokeWidth={2.2} />),
  check: S(<path d="m5 12.5 4.5 4.5L19 7" strokeWidth={2.4} />),
  copy: S(<><rect x="8" y="8" width="12" height="12" /><path d="M16 8V4H4v12h4" /></>),
  soundOn: S(<><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" /><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /></>),
  soundOff: S(<><path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z" /><path d="m16 9.5 5 5M21 9.5l-5 5" /></>),
  user: S(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1-4.5 4-6.5 8-6.5s7 2 8 6.5" /></>),
  box: S(<><path d="M4 7.5h16v13H4z" /><path d="M2.5 3.5h19v4h-19zM10 11.5h4" /></>),
  logout: S(<><path d="M14 4H5v16h9" /><path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5" /></>),
  shield: S(<><path d="M12 3 4.5 6v6c0 4.5 3.2 7.8 7.5 9 4.3-1.2 7.5-4.5 7.5-9V6z" /><path d="m9 12 2 2 4-4" /></>),
  help: S(<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 4M12 17.3v.2" /></>),
  wallet: S(<><path d="M4 7h15v12H4z" /><path d="M4 7 15 3.5V7M15 13h4" /></>),
  clock: S(<><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>),
  fire: S(<path d="M12 21c-4 0-6.5-2.6-6.5-6.2 0-3.2 2.4-5 3.4-7.8.6 1.5 1.5 2.3 2.4 2.6C11 6.5 12.6 4 15 3c-.4 2.4.6 4.3 1.9 6 1 1.4 1.6 3 1.6 4.8 0 4-2.6 7.2-6.5 7.2Z" />),
  star: S(<path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 16.9l-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" />),
  lock: S(<><rect x="5" y="10.5" width="14" height="10" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>),
  trophy: S(<><path d="M7 4h10v5a5 5 0 0 1-10 0z" /><path d="M7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 14v3.5M8 21h8l-1-3.5H9z" /></>),
  arrow: S(<path d="M5 12h14M13 6l6 6-6 6" />),
  back: S(<path d="M19 12H5M11 6l-6 6 6 6" />),
  bolt: S(<path d="M13 3 5 13.5h6L10 21l9-11h-6z" />),
  refresh: S(<><path d="M20 12a8 8 0 1 1-2.3-5.6" /><path d="M20 4v4.5h-4.5" /></>),
  send: S(<path d="m4 12 16-8-5.5 16-3-6.5z" />),
  steamTrade: S(<><path d="M4 8h13l-3-3M20 16H7l3 3" /></>),
  eye: S(<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>),
  chart: S(<><path d="M4 20V4M4 20h16" /><path d="m7 15 4-4 3 3 5-6" /></>),
  users: S(<><circle cx="9" cy="8.5" r="3.5" /><path d="M2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 5.2a3.5 3.5 0 0 1 0 6.6M18 14.8c1.8.7 3 2.4 3.5 5.2" /></>),
  ticket: S(<><path d="M3.5 7h17v3.2a2 2 0 0 0 0 3.6V17h-17v-3.2a2 2 0 0 0 0-3.6z" /><path d="M14 7v10" strokeDasharray="2 2" /></>),
  gear: S(<><circle cx="12" cy="12" r="3" /><path d="M12 2.8v2.6M12 18.6v2.6M4.2 7.5l2.3 1.3M17.5 15.2l2.3 1.3M4.2 16.5l2.3-1.3M17.5 8.8l2.3-1.3" /><circle cx="12" cy="12" r="6.5" /></>),
  film: S(<><rect x="3" y="5" width="18" height="14" /><path d="M7 5v14M17 5v14M3 9h4M3 15h4M17 9h4M17 15h4" /></>),
  chat: S(<path d="M4 5h16v11H9l-5 4z" />),
  link: S(<><path d="M10 14a4 4 0 0 0 5.6 0l3.2-3.2a4 4 0 0 0-5.6-5.6L12 6.4" /><path d="M14 10a4 4 0 0 0-5.6 0l-3.2 3.2a4 4 0 0 0 5.6 5.6l1.2-1.2" /></>),
  pen: S(<><path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z" /><path d="m14 6.5 3.5 3.5M4 20h7" /></>),
  userPlus: S(<><circle cx="10" cy="8" r="4" /><path d="M3 21c1-4.5 3.8-6.5 7-6.5 1.6 0 3 .4 4.2 1.3M18 14v6M15 17h6" /></>),
  medal: S(<><path d="M8 3h8l-2 6h-4z" /><circle cx="12" cy="15" r="6" /><path d="m12 12 1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5L11 14z" /></>),
  image: S(<><rect x="3.5" y="4.5" width="17" height="15" /><circle cx="9" cy="10" r="1.8" /><path d="m4 18 5.5-5 4 3.5 2.5-2 4 3.5" /></>),
  trash: S(<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" /><path d="M10 11v6M14 11v6" /></>),
  stamp: S(<><path d="M9 3h6v5l-1.5 2v3H20v4H4v-4h6.5v-3L9 8z" /><path d="M5 20.5h14" /></>),
  search: S(<><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>),
  sort: S(<path d="M7 4v16M3.5 16.5 7 20l3.5-3.5M17 20V4M13.5 7.5 17 4l3.5 3.5" />),
};
export const SteamLogo = (p: P) => (
  <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M11.98 1C6.2 1 1.46 5.45 1 11.12l5.9 2.44a3.1 3.1 0 0 1 1.76-.54l2.63-3.8v-.06a4.15 4.15 0 1 1 4.15 4.15h-.1l-3.74 2.67.01.2a3.12 3.12 0 0 1-6.18.6L1.21 15.2A11 11 0 1 0 11.98 1Zm-4.9 16.69-1.35-.56a2.33 2.33 0 1 0 1.27-3.2l1.4.58a1.72 1.72 0 1 1-1.32 3.18Zm10.42-8.32a2.77 2.77 0 1 0-2.77 2.77 2.77 2.77 0 0 0 2.77-2.77Zm-4.84 0a2.08 2.08 0 1 1 2.08 2.08 2.08 2.08 0 0 1-2.08-2.08Z" /></svg>
);
export const Social = {
  tg: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M21.4 4.3 2.9 11.4c-1.2.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.9.8.4 0 .6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.5-1.8ZM8.6 14l9.4-6c.4-.3.9-.1.5.2l-7.9 7.2-.3 3.3z" /></svg>,
  vk: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M12.8 18c-6.3 0-9.9-4.3-10-11.5h3.2c.1 5.3 2.4 7.5 4.3 8V6.5h3v4.5c1.8-.2 3.8-2.3 4.4-4.5h3a8.8 8.8 0 0 1-4 5.7 9.2 9.2 0 0 1 4.8 5.8h-3.3a5.8 5.8 0 0 0-4.9-4.2V18z" /></svg>,
  ds: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M19.3 5.3A16.6 16.6 0 0 0 15.2 4l-.5 1a15.4 15.4 0 0 0-5.4 0L8.8 4a16.6 16.6 0 0 0-4.1 1.3C2.1 9.2 1.4 13 1.8 16.7A16.7 16.7 0 0 0 6.8 19.3l1-1.7a10.8 10.8 0 0 1-1.7-.8l.4-.3a11.9 11.9 0 0 0 11 0l.4.3a10.8 10.8 0 0 1-1.7.8l1 1.7a16.6 16.6 0 0 0 5-2.6c.5-4.3-.7-8-2.9-11.4ZM8.7 14.5c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Zm6.6 0c-1 0-1.8-.9-1.8-2s.8-2 1.8-2 1.8.9 1.8 2-.8 2-1.8 2Z" /></svg>,
  yt: (p: P) => <svg viewBox="0 0 24 24" fill="currentColor" {...p}><path d="M22 8.2a3 3 0 0 0-2-2.1C18.2 5.6 12 5.6 12 5.6s-6.2 0-8 .5a3 3 0 0 0-2 2.1A31 31 0 0 0 1.6 12a31 31 0 0 0 .4 3.8 3 3 0 0 0 2 2.1c1.8.5 8 .5 8 .5s6.2 0 8-.5a3 3 0 0 0 2-2.1 31 31 0 0 0 .4-3.8 31 31 0 0 0-.4-3.8ZM10 15.2V8.8l5.3 3.2z" /></svg>,
};
