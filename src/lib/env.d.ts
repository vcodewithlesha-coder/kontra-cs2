/* Переменные сборки Vite (VITE_*) — без зависимости от vite/client, чтобы файл понимал и tsc сервера */
interface ImportMetaEnv { readonly BASE_URL: string; readonly VITE_API_URL?: string; readonly [k: string]: string | boolean | undefined }
interface ImportMeta { readonly env: ImportMetaEnv }
