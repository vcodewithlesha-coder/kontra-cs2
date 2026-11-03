import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

/* Фронтенд. В режиме разработки Vite (:5173) проксирует /api и /ws на сервер (:3000),
   поэтому `npm run dev` запускает оба. Сборка (`npm run build`) кладётся в dist/ и раздаётся самим сервером. */
const API = 'http://127.0.0.1:' + (process.env.PORT || 3000);
export default defineConfig({
  base: '/',
  plugins: [react()],
  build: {outDir: 'dist', chunkSizeWarningLimit: 1500},
  // 127.0.0.1 вместо localhost: обходит ошибку «localhost отказано в соединении» (IPv6 ::1 / прокси / антивирус)
  server: {
    host: '127.0.0.1', port: 5173, open: true,
    proxy: {'/api': {target: API, changeOrigin: false}, '/uploads': API, '/ws': {target: API, ws: true}},
  },
  preview: {host: '127.0.0.1', port: 4173, proxy: {'/api': API, '/uploads': API, '/ws': {target: API, ws: true}}},
});
