const nf = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0});
const nf2 = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 2, minimumFractionDigits: 0});
export const rub = (n: number) => (Math.abs(n) < 100 && Math.abs(n - Math.round(n)) > 0.004 ? nf2.format(Math.round(n * 100) / 100) : nf.format(Math.round(n))).replace(/\u00A0/g, '\u202F') + '\u202F₽';
export const num = (n: number) => nf.format(Math.round(n)).replace(/\u00A0/g, '\u202F');
export const rub2 = (n: number) => nf2.format(n).replace(/\u00A0/g, '\u202F') + '\u202F₽';
export const pct = (p: number) => (p >= 10 ? p.toFixed(1) : p >= 1 ? p.toFixed(2) : p >= 0.1 ? p.toFixed(3) : p.toFixed(4)) + '%';
export const ago = (t: number) => {
  const s = Math.max(1, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return s + ' сек назад';
  const m = Math.floor(s / 60);
  if (m < 60) return m + ' мин назад';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' ч назад';
  return Math.floor(h / 24) + ' дн назад';
};
export const dateRu = (t: number) => new Date(t).toLocaleDateString('ru-RU', {day: 'numeric', month: 'long', year: 'numeric'});
export const dateTime = (t: number) => new Date(t).toLocaleString('ru-RU', {day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'});
export const uid = (p = '') => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
export const plural = (n: number, a: string, b: string, c: string) => {
  const m10 = n % 10, m100 = n % 100;
  return m10 === 1 && m100 !== 11 ? a : m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20) ? b : c;
};
