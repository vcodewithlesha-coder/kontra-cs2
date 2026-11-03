-- гостевой вход: ник + пароль (scrypt), чтобы чужой не мог зайти в аккаунт, просто введя ваш ник
alter table users add column if not exists pass_hash text;

-- ответы поддержки на тикеты
alter table tickets add column if not exists reply text;
alter table tickets add column if not exists replied_at timestamptz;

-- журнал действий администраторов (кто, что и когда менял)
create table if not exists admin_log (
  id bigserial primary key,
  admin_id bigint not null references users(id),
  action text not null,
  data jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists admin_log_created on admin_log(created_at desc);
