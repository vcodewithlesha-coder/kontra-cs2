const STEAM_BASE = 76561197960265728n;
const rnd = (a: number, b: number) => Math.floor(a + Math.random() * (b - a + 1));
export function genSteam() {
  const account = rnd(60_000_000, 1_400_000_000);
  const id64 = (STEAM_BASE + BigInt(account)).toString();
  const abc = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_';
  const token = Array.from({length: 8}, () => abc[rnd(0, abc.length - 1)]).join('');
  return {id64, account, trade: `https://steamcommunity.com/tradeoffer/new/?partner=${account}&token=${token}`};
}
const NICKS = ['kot_vasya', 'ZXC_ghoul', 'mama_ya_v_tv', 'Sanya_AWP', 'kraken.exe', 'nobrain', 'vitalik1337', 'Хромой_Енот', 'deagle_only', 'tilted_af', 'Peach', 'ozon671games', 'faze_up', 'Bratishka', 'GoGoGadget', 'Seryoga', 'low_ping', 'Лёха с района', 'shrimp_god', 'dmitry.k', 'n0_scope', 'sweaty_hands', 'babushka_rush', 'Kirill2009', 'evening_tea', 'ak_mama', 'Kot_Vasya', 'silver4ever', 'hugo_boss', 'drill', 'PRIZRAK', 'monaco', 'ssshhh', 'krutoy_paren', 'Tyoma', 'lazy_cat', 'h1ghfly', 'ZEUS_ONLY', 'oleg.dev', 'Rumyanets'];
export const randomNick = () => NICKS[rnd(0, NICKS.length - 1)] + (Math.random() < 0.4 ? rnd(1, 99) : '');
export const NICK_POOL = NICKS;
