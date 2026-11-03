import zlib from 'node:zlib';
import {loadCatalog} from './catalog';
import {applyCatalog} from '../src/data/catalog';
import {resetOdds} from '../src/lib/chances';
import {broadcast} from './hub';

/* Текущий каталог для GET /api/catalog (JSON + gzip) и горячая перезагрузка после правок в админке */
let json = '', gz = Buffer.alloc(0), version = Date.now();
export const catalogJson = () => json;
export const catalogGz = () => gz;
export const catalogVersion = () => version;

export function setCatalog(R: unknown) {
  json = JSON.stringify(R);
  gz = zlib.gzipSync(json, {level: 9});
  version = Date.now();
}
/** Пересобрать каталог из БД, обновить его у сервера и разослать всем клиентам сигнал перезагрузить */
export async function refreshCatalog() {
  const R = await loadCatalog();
  (globalThis as any).__KONTRA_CAT__ = R;
  applyCatalog(R);
  resetOdds();
  setCatalog(R);
  broadcast({t: 'catalog', v: version});
}
