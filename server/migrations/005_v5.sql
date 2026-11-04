-- KONTRA v5: демо-вход через Steam, баннеры и ивенты, сезонный пропуск, лидерборды

-- «устройство» для демо-входа через Steam: тот же браузер снова получает тот же аккаунт
create table if not exists demo_devices (
  token      text primary key,
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  last_at    timestamptz not null default now()
);
create index if not exists demo_dev_user_idx on demo_devices(user_id);

-- баннеры для карусели на главной (редактируются в админке)
create table if not exists banners (
  id         bigserial primary key,
  title      text not null,
  sub        text not null default '',
  img        text not null default '',
  link       text not null default '',
  btn        text not null default '',
  color      text not null default '#ff5a1f',
  sort       int not null default 0,
  active     boolean not null default true,
  starts_at  timestamptz,
  ends_at    timestamptz,
  created_at timestamptz not null default now()
);

-- сезонный пропуск: опыт сезона, премиум-трек, открытые награды (рамки/обложки/значки)
alter table users add column if not exists season_id text;
alter table users add column if not exists season_xp bigint not null default 0;
alter table users add column if not exists season_prem text;               -- id сезона, на который куплен премиум
alter table users add column if not exists unlocks text[] not null default '{}';
create table if not exists season_claims (
  user_id    bigint not null references users(id) on delete cascade,
  season_id  text not null,
  tier       int not null,
  track      text not null,                                     -- free | prem
  created_at timestamptz not null default now(),
  primary key (user_id, season_id, tier, track)
);

-- лидерборды считаются по истории за период
create index if not exists items_time_idx on items(created_at);
create index if not exists upg_time_idx on upgrades(created_at);
create index if not exists users_season_idx on users(season_id, season_xp desc);

insert into settings(key, value) values ('steam_mode', '"demo"') on conflict do nothing;
