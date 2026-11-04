import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import express from 'express';
import {ROOT} from './db';
import {HttpError} from './util';
import {loadCfg} from './core';
import {authRoutes, csrf, session} from './auth';
import {setBattlesView, startHub} from './hub';
import {gameRoutes, startWithdrawWorker} from './game';
import {battleRoutes, startBattles, views} from './battles';
import {adminRoutes} from './admin';
import {socialRoutes} from './social';
import {seasonRoutes} from './season';
import {catalogGz, catalogJson, setCatalog} from './catalogLive';
import {startPriceSync} from './prices';
import {startBackups} from './backup';

export async function start() {
  await loadCfg();
  setCatalog((globalThis as any).__KONTRA_CAT__);

  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  // фронтенд на другом домене (GitHub Pages): разрешаем только перечисленные адреса. Cookie между доменами не нужны — там вход по токену
  const allow = new Set([...(process.env.CORS_ORIGINS || '').split(/[,\s]+/), process.env.FRONTEND_URL || ''].filter(Boolean).map((o) => { try { return new URL(o).origin; } catch { return ''; } }).filter(Boolean));
  if (allow.size) {
    app.use((req, res, next) => {
      const o = req.get('origin');
      if (o && allow.has(o)) {
        res.set({'access-control-allow-origin': o, vary: 'Origin', 'access-control-allow-headers': 'content-type, x-kontra, x-kontra-bearer, authorization',
          'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS', 'access-control-max-age': '600'});
        if (req.method === 'OPTIONS') return res.sendStatus(204);
      }
      next();
    });
    console.log('[kontra] CORS: фронтенд с', [...allow].join(', '));
  }
  // проверка живости для хостинга (Render, Docker healthcheck)
  app.get('/api/health', (_req, res) => { res.json({ok: true}); });
  app.use('/api/admin/upload', express.json({limit: '4mb'}));
  app.use(express.json({limit: '300kb'}));
  app.use('/api', session, csrf);
  app.use('/api', authRoutes(), gameRoutes(catalogGz, catalogJson), battleRoutes(), socialRoutes(), seasonRoutes(), adminRoutes());
  // картинки, загруженные в админке (свои кейсы и скины)
  app.use('/uploads', express.static(path.join(ROOT, 'data', 'uploads'), {maxAge: '7d', fallthrough: false}));
  app.use('/api', (_req, res) => { res.status(404).json({error: 'Не найдено'}); });

  // собранный фронтенд (npm run build). В dev-режиме фронтенд отдаёт Vite на :5173
  const dist = path.join(ROOT, 'dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, {index: false, maxAge: '1h'}));
    app.get(/^(?!\/api|\/ws|\/uploads).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  } else {
    app.get('/', (_req, res) => res.type('text/plain; charset=utf-8').send('KONTRA API работает. Фронтенд: npm run dev → http://127.0.0.1:5173 (или npm run build, затем npm start).'));
  }

  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof HttpError) return res.status(err.status).json({error: err.message});
    if (err?.type === 'entity.too.large') return res.status(413).json({error: 'Слишком большой запрос'});
    if (err?.code === '23514') return res.status(402).json({error: 'Недостаточно средств на балансе'});
    console.error('[api]', err);
    res.status(500).json({error: 'Ошибка сервера, попробуйте ещё раз'});
  });

  const server = http.createServer(app);
  await startHub(server);
  setBattlesView(views);
  await startBattles();
  startWithdrawWorker();
  startPriceSync();
  startBackups();

  const port = +(process.env.PORT || 3000);
  const host = process.env.HOST || '0.0.0.0';
  await new Promise<void>((ok) => server.listen(port, host, ok));
  const lan = Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\n[kontra] сервер запущен: http://127.0.0.1:${port}`);
  if (host === '0.0.0.0' && lan.length) console.log(`[kontra] для друзей в локальной сети / Radmin / Tailscale: ${lan.map((a) => `http://${a}:${port}`).join('  ')}`);
}
