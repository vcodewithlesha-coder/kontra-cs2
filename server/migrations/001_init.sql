-- KONTRA · начальная схема PostgreSQL
-- Деньги — numeric(14,2), время — timestamptz. Все изменения баланса идут через transactions (balance_after = аудит).

create table settings (
  key   text primary key,
  value jsonb not null
);

-- ---------- каталог ----------
create table skin_bases (
  id        text primary key,
  weapon    text not null,
  name      text not null,
  rarity    text not null,
  cat       text not null,
  min_float double precision not null,
  max_float double precision not null,
  hue       text
);

create table skins (
  id         text primary key,              -- `${base}.${wear}${st ? 's' : ''}`
  base_id    text not null references skin_bases(id),
  wear       text not null,                 -- FN MW FT WW BS VN
  stattrak   boolean not null default false,
  price      numeric(14,2) not null,
  updated_at timestamptz not null default now()
);
create index skins_base_idx on skins(base_id);
create index skins_price_idx on skins(price);

create table cases (
  id             text primary key,
  name           text not null,
  price          numeric(14,2) not null,    -- базовая цена из каталога
  price_override numeric(14,2),             -- цена из админки
  cat            text not null,
  accent         text,
  badge          text,
  descr          text not null default '',
  art            text,
  ev             numeric(14,2),
  rtp            double precision,
  risk           text,
  year           int,
  limit_total    int,
  limit_left     int,
  hidden         boolean not null default false,
  sort           int not null default 0
);

-- Тематические кейсы: item_id = вариант скина. Официальные: item_id = базовый скин, tier = группа редкости.
create table case_items (
  case_id text not null references cases(id) on delete cascade,
  pos     int not null,
  item_id text not null,
  tier    text,
  primary key (case_id, pos)
);

-- ---------- пользователи ----------
create table users (
  id              bigserial primary key,
  steam_id        text not null unique,
  name            text not null,
  avatar          text not null,
  steam_avatar    text,
  trade_url       text not null default '',
  role            text not null default 'user',     -- user | admin
  banned          boolean not null default false,
  is_guest        boolean not null default false,
  balance         numeric(14,2) not null default 0 check (balance >= 0),
  wager           numeric(14,2) not null default 0, -- сколько осталось прокрутить бонусов (×3)
  xp              bigint not null default 0,
  daily_at        timestamptz,
  dep_promo       text,                             -- промокод, ожидающий следующего пополнения
  force_mode      text,                             -- тест анимаций (только админ)
  st_opened       int not null default 0,
  st_spent        numeric(14,2) not null default 0,
  st_won          numeric(14,2) not null default 0,
  st_battles      int not null default 0,
  st_battles_won  int not null default 0,
  st_upgrades     int not null default 0,
  st_upgrades_won int not null default 0,
  st_contracts    int not null default 0,
  st_deposited    numeric(14,2) not null default 0,
  st_withdrawn    numeric(14,2) not null default 0,
  created_at      timestamptz not null default now(),
  last_seen       timestamptz not null default now()
);

create table sessions (
  token      text primary key,
  user_id    bigint not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  ip         text,
  ua         text
);
create index sessions_user_idx on sessions(user_id);

-- ---------- предметы и деньги ----------
create table items (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  skin_id    text not null references skins(id),
  float      double precision not null,
  pattern    int not null,
  status     text not null default 'owned',  -- owned sold withdrawing withdrawn burned used
  src_type   text not null,                  -- case gold upgrade battle contract market bonus
  src_id     text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index items_user_idx on items(user_id, status);

create table transactions (
  id            bigserial primary key,
  user_id       bigint not null references users(id),
  kind          text not null,                -- deposit sell buy open bonus promo upgrade battle contract withdraw admin
  amount        numeric(14,2) not null,
  balance_after numeric(14,2) not null,
  note          text not null default '',
  method        text,
  created_at    timestamptz not null default now()
);
create index tx_user_idx on transactions(user_id, id desc);

create table deposits (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  amount     numeric(14,2) not null,
  method     text not null,
  promo      text,
  bonus      numeric(14,2) not null default 0,
  status     text not null,                   -- pending paid failed
  created_at timestamptz not null default now(),
  paid_at    timestamptz
);

create table withdrawals (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  item_id    bigint not null references items(id),
  skin_id    text not null,
  price      numeric(14,2) not null,
  status     text not null,                   -- moderation searching sent done declined
  offer      text not null,
  bot        text not null,
  code       text not null,
  trade_url  text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index wd_user_idx on withdrawals(user_id, id desc);
create index wd_status_idx on withdrawals(status);

-- ---------- provably fair ----------
create table fair_seeds (
  id          bigserial primary key,
  user_id     bigint not null references users(id),
  server_seed text not null,
  hash        text not null,
  client_seed text not null,
  nonce       int not null default 0,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  revealed_at timestamptz
);
create index fair_user_idx on fair_seeds(user_id, id desc);

create table rolls (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  seed_id    bigint not null references fair_seeds(id),
  nonce      int not null,
  roll       double precision not null,
  game       text not null,
  created_at timestamptz not null default now()
);
create index rolls_seed_idx on rolls(seed_id, nonce desc);

-- ---------- игры ----------
create table case_opens (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  case_id    text not null,
  price      numeric(14,2) not null,
  skin_id    text not null,
  item_id    bigint,
  seal       boolean not null default false,
  roll       double precision,
  created_at timestamptz not null default now()
);
create index co_user_idx on case_opens(user_id);
create index co_case_idx on case_opens(case_id);
create index co_time_idx on case_opens(created_at);

create table upgrades (
  id           bigserial primary key,
  user_id      bigint not null references users(id),
  items        bigint[] not null,
  from_balance numeric(14,2) not null,
  stake        numeric(14,2) not null,
  target       text not null,
  chance       double precision not null,
  roll         double precision not null,
  win          boolean not null,
  item_id      bigint,
  created_at   timestamptz not null default now()
);

create table contracts (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  items      bigint[] not null,
  sum        numeric(14,2) not null,
  mult       double precision not null,
  roll       double precision not null,
  out_skin   text not null,
  item_id    bigint,
  signature  text,                            -- PNG (data URL) нарисованной подписи
  created_at timestamptz not null default now()
);

create table battles (
  id         text primary key,
  mode       text not null,
  crazy      boolean not null default false,
  cases      text[] not null,
  cost       numeric(14,2) not null,
  status     text not null,                   -- waiting running done cancelled
  creator_id bigint,
  created_at timestamptz not null default now(),
  start_at   timestamptz,
  done_at    timestamptz,
  winners    int[]
);
create index battles_status_idx on battles(status);

create table battle_players (
  battle_id text not null references battles(id) on delete cascade,
  slot      int not null,
  user_id   bigint references users(id),
  bot_id    text,
  name      text not null,
  avatar    text not null,
  level     int not null default 1,
  primary key (battle_id, slot)
);

create table battle_drops (
  battle_id text not null references battles(id) on delete cascade,
  round     int not null,
  slot      int not null,
  skin_id   text not null,
  roll      double precision,
  primary key (battle_id, round, slot)
);

-- ---------- бонусы ----------
create table promo_codes (
  code       text primary key,
  kind       text not null,                   -- deposit | balance
  pct        int not null default 0,
  amount     numeric(14,2) not null default 0,
  uses       int not null default 0,
  max_uses   int not null,
  created_at timestamptz not null default now()
);

create table promo_uses (
  code       text not null references promo_codes(code) on delete cascade,
  user_id    bigint not null references users(id),
  created_at timestamptz not null default now(),
  primary key (code, user_id)
);

create table claims (
  user_id    bigint not null references users(id),
  key        text not null,
  amount     numeric(14,2) not null,
  created_at timestamptz not null default now(),
  primary key (user_id, key)
);

-- ---------- лента и поддержка ----------
create table drops (
  id         bigserial primary key,
  user_id    bigint not null references users(id),
  skin_id    text not null,
  case_id    text,
  src        text not null,
  created_at timestamptz not null default now()
);
create index drops_time_idx on drops(id desc);
create index drops_user_idx on drops(user_id, id desc);

create table tickets (
  id         text primary key,
  user_id    bigint not null references users(id),
  topic      text not null,
  body       text not null default '',
  status     text not null default 'open',
  created_at timestamptz not null default now()
);

insert into settings(key, value) values
  ('rtp', '0.9'), ('seal', '0.04'), ('manual_wd', 'false'), ('notice', '""'),
  ('fake_activity', 'true'), ('guest_login', 'true');

insert into promo_codes(code, kind, pct, amount, max_uses) values
  ('KONTRA', 'deposit', 15, 0, 5000), ('ENOT', 'deposit', 10, 0, 1000), ('START50', 'balance', 0, 50, 2000);
