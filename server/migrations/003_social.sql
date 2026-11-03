-- ---------- аккаунты KONTRA (логин + пароль), рефералка и партнёрка ----------
alter table users add column if not exists login text;          -- логин в нижнем регистре (для входа без Steam)
create unique index if not exists users_login_uq on users(login) where login is not null;
alter table users add column if not exists ref_code text;
create unique index if not exists users_ref_uq on users(upper(ref_code)) where ref_code is not null;
alter table users add column if not exists referrer_id bigint references users(id);
create index if not exists users_referrer_idx on users(referrer_id);
alter table users add column if not exists ref_pct numeric(5,2);            -- индивидуальный % партнёра (null — по уровню)
alter table users add column if not exists ref_balance numeric(14,2) not null default 0;
alter table users add column if not exists ref_earned numeric(14,2) not null default 0;
alter table users add column if not exists ref_clicks int not null default 0;
alter table users add column if not exists partner boolean not null default false;  -- медиа-партнёр (стример, ютубер)
alter table users add column if not exists ref_first_bonus boolean not null default false; -- бонус приглашённому к первому депозиту уже выдан

-- начисления партнёрам: % с каждого пополнения приглашённого
create table if not exists ref_earnings (
  id         bigserial primary key,
  user_id    bigint not null references users(id),   -- кто получает
  from_id    bigint not null references users(id),   -- приглашённый
  deposit_id bigint references deposits(id),
  amount     numeric(14,2) not null,
  pct        numeric(5,2) not null,
  created_at timestamptz not null default now()
);
create index if not exists ref_earn_user_idx on ref_earnings(user_id, id desc);

-- пригласительные коды (если регистрация только по приглашениям)
create table if not exists invites (
  code       text primary key,
  created_by bigint references users(id),
  max_uses   int not null default 1,
  uses       int not null default 0,
  note       text not null default '',
  created_at timestamptz not null default now()
);
alter table users add column if not exists invite_code text;

-- ---------- профиль: кастомизация ----------
alter table users add column if not exists bio text not null default '';
alter table users add column if not exists cover text;
alter table users add column if not exists frame text;
alter table users add column if not exists accent text;
alter table users add column if not exists badges text[] not null default '{}';
alter table users add column if not exists showcase bigint[] not null default '{}';
alter table users add column if not exists private_inv boolean not null default false;

-- ---------- друзья ----------
-- заявка: строка (user → friend, pending). Дружба: две строки accepted
create table if not exists friends (
  user_id    bigint not null references users(id),
  friend_id  bigint not null references users(id),
  status     text not null default 'pending',
  created_at timestamptz not null default now(),
  primary key (user_id, friend_id)
);
create index if not exists friends_friend_idx on friends(friend_id);

-- ---------- свои кейсы и скины из админки ----------
alter table cases add column if not exists custom boolean not null default false;
alter table cases add column if not exists created_by bigint references users(id);
alter table skin_bases add column if not exists custom boolean not null default false;
alter table skin_bases add column if not exists img text;
alter table skins add column if not exists price_override numeric(14,2);

insert into settings(key, value) values ('invite_only', 'false'), ('ref_bonus', '10') on conflict do nothing;
