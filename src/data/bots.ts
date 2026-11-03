import {NICK_POOL} from '../lib/steam';

export type Bot = {id: string; name: string; avatar: string; level: number; steam: string; joined: number};
const seedRand = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const r = seedRand(424242);
export const AVATARS = Array.from({length: 18}, (_, i) => `avatars/a${String(i + 1).padStart(2, '0')}.webp`);
export const BOTS: Bot[] = NICK_POOL.map((name, i) => ({
  id: 'b' + i,
  name,
  avatar: AVATARS[i % AVATARS.length],
  level: 3 + Math.floor(r() * 48),
  steam: (76561198000000000n + BigInt(Math.floor(r() * 900000000))).toString(),
  joined: Date.now() - Math.floor(r() * 400) * 86400000,
}));
export const BOT: Record<string, Bot> = Object.fromEntries(BOTS.map((b) => [b.id, b]));
export const randomBot = (exclude: string[] = []) => {
  const pool = BOTS.filter((b) => !exclude.includes(b.id));
  return pool[Math.floor(Math.random() * pool.length)];
};
