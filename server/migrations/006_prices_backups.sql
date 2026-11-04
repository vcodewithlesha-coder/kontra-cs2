-- v5.1: автообновление цен скинов и резервные копии базы

-- запуски обновления цен (Skinport): итоги + отчёт (крупные изменения, пропущенные выбросы, проверка экономики кейсов)
create table price_syncs (
  id          bigserial primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  source      text not null,             -- auto | admin | cli
  ok          boolean,
  fetched     int not null default 0,    -- предметов пришло от Skinport
  matched     int not null default 0,    -- наших вариантов нашлось в ответе
  changed     int not null default 0,    -- цен обновлено
  skipped     int not null default 0,    -- выбросов пропущено (скачок больше лимита)
  official    int not null default 0,    -- официальных кейсов с пересчитанной ценой
  error       text,
  report      jsonb not null default '{}'::jsonb
);
create index price_syncs_started_idx on price_syncs(started_at desc);

-- журнал резервных копий и восстановлений (сам в копию не входит — его история не должна теряться при восстановлении)
create table backup_log (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  kind       text not null,               -- backup | restore
  source     text not null,               -- auto | admin | cli | pre-restore
  name       text not null default '',
  size       bigint not null default 0,
  rows       int not null default 0,
  files      int not null default 0,
  ms         int not null default 0,
  ok         boolean not null default true,
  error      text,
  offsite    text                          -- куда ещё отправлена копия (Telegram) или почему не отправлена
);
create index backup_log_created_idx on backup_log(created_at desc);
