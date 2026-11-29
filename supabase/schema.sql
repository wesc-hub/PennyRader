-- Penny Radar database
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run.
-- It is safe to run more than once.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Admins (you). Add yourself after you sign in once — see LAUNCH.md.
-- ---------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.admins enable row level security;
drop policy if exists "admins can see admins" on public.admins;
create policy "admins can see admins" on public.admins for select using (user_id = auth.uid());

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------------------------------------------------------------
-- Penny list (filled by the hourly GitHub job) + small settings table
-- ---------------------------------------------------------------
create table if not exists public.penny_items (
  sku        text primary key check (sku ~ '^\d{6,10}$'),
  name       text not null,
  brand      text,
  cat        text,
  last_seen  timestamptz,
  reports    int default 0,
  nstates    int default 0,
  states     jsonb default '[]'::jsonb,
  orig       numeric,
  upc        text,
  image      text,
  updated_at timestamptz default now()
);
alter table public.penny_items enable row level security;
drop policy if exists "anyone can read the penny list" on public.penny_items;
create policy "anyone can read the penny list" on public.penny_items for select using (true);
-- (no insert/update policy: only the job, using the secret service key, can write)

create table if not exists public.meta (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz default now()
);
alter table public.meta enable row level security;
drop policy if exists "anyone can read meta" on public.meta;
create policy "anyone can read meta" on public.meta for select using (true);
drop policy if exists "admins edit meta" on public.meta;
create policy "admins edit meta" on public.meta for all using (public.is_admin()) with check (public.is_admin());

-- ---------------------------------------------------------------
-- People: display names for the leaderboard
-- ---------------------------------------------------------------
create table if not exists public.profiles (
  user_id      uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  display_name text check (char_length(display_name) between 2 and 30),
  created_at   timestamptz default now()
);
alter table public.profiles enable row level security;
drop policy if exists "anyone can read names" on public.profiles;
create policy "anyone can read names" on public.profiles for select using (true);
drop policy if exists "you write your own name" on public.profiles;
create policy "you write your own name" on public.profiles for insert with check (user_id = auth.uid());
drop policy if exists "you update your own name" on public.profiles;
create policy "you update your own name" on public.profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------
-- Penny finds people add
-- ---------------------------------------------------------------
create table if not exists public.reports (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  sku        text not null check (sku ~ '^\d{6,10}$'),
  name       text check (char_length(name) <= 140),
  store_id   text not null check (store_id ~ '^\d{1,5}$'),
  city       text check (char_length(city) <= 60),
  st         text check (st ~ '^[A-Z]{2}$'),
  zip        text check (zip ~ '^\d{5}$'),
  day        date not null default current_date,
  created_at timestamptz not null default now(),
  unique (user_id, sku, store_id, day)
);
create index if not exists reports_created on public.reports (created_at desc);

-- About to penny / not a penny / shared deals
create table if not exists public.signals (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind       text not null check (kind in ('soon','notpenny','deal')),
  sku        text not null check (sku ~ '^\d{6,10}$'),
  name       text check (char_length(name) <= 140),
  price      numeric check (price >= 0 and price < 100000),
  orig       numeric check (orig >= 0 and orig < 100000),
  store_id   text not null check (store_id ~ '^\d{1,5}$'),
  city       text check (char_length(city) <= 60),
  st         text check (st ~ '^[A-Z]{2}$'),
  zip        text check (zip ~ '^\d{5}$'),
  day        date not null default current_date,
  created_at timestamptz not null default now(),
  unique (user_id, kind, sku, store_id, day)
);
create index if not exists signals_created on public.signals (created_at desc);

-- Flags on bad reports (only admins and the flagger can see them)
create table if not exists public.flags (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  target_table text not null check (target_table in ('reports','signals')),
  target_id    uuid not null,
  created_at   timestamptz default now(),
  unique (user_id, target_table, target_id)
);
alter table public.flags enable row level security;

create or replace function public.flag_count(t text, i uuid) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.flags where target_table = t and target_id = i;
$$;

alter table public.reports enable row level security;
alter table public.signals enable row level security;

-- Everyone can read reports, except ones 2+ people flagged (admins still see them)
drop policy if exists "read reports" on public.reports;
create policy "read reports" on public.reports for select
  using (public.flag_count('reports', id) < 2 or public.is_admin() or user_id = auth.uid());
drop policy if exists "read signals" on public.signals;
create policy "read signals" on public.signals for select
  using (public.flag_count('signals', id) < 2 or public.is_admin() or user_id = auth.uid());

-- Signed-in people add their own; only they or an admin can delete
drop policy if exists "add own report" on public.reports;
create policy "add own report" on public.reports for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "delete own report" on public.reports;
create policy "delete own report" on public.reports for delete using (user_id = auth.uid() or public.is_admin());
drop policy if exists "add own signal" on public.signals;
create policy "add own signal" on public.signals for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "delete own signal" on public.signals;
create policy "delete own signal" on public.signals for delete using (user_id = auth.uid() or public.is_admin());
-- (no update policies: reports can't be edited, only deleted and re-added)

drop policy if exists "see flags" on public.flags;
create policy "see flags" on public.flags for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "add own flag" on public.flags;
create policy "add own flag" on public.flags for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "remove flags" on public.flags;
create policy "remove flags" on public.flags for delete using (user_id = auth.uid() or public.is_admin());

-- Spam limit: at most 40 reports + 40 signals + 60 flags per person per day
create or replace function public.daily_limit() returns trigger
language plpgsql security definer set search_path = public as $$
declare n int; lim int;
begin
  if tg_table_name = 'reports' then
    select count(*) into n from public.reports where user_id = new.user_id and created_at > now() - interval '1 day'; lim := 40;
  elsif tg_table_name = 'signals' then
    select count(*) into n from public.signals where user_id = new.user_id and created_at > now() - interval '1 day'; lim := 40;
  else
    select count(*) into n from public.flags where user_id = new.user_id and created_at > now() - interval '1 day'; lim := 60;
  end if;
  if n >= lim then raise exception 'Daily limit reached. Try again tomorrow.'; end if;
  return new;
end $$;
drop trigger if exists reports_limit on public.reports;
create trigger reports_limit before insert on public.reports for each row execute function public.daily_limit();
drop trigger if exists signals_limit on public.signals;
create trigger signals_limit before insert on public.signals for each row execute function public.daily_limit();
drop trigger if exists flags_limit on public.flags;
create trigger flags_limit before insert on public.flags for each row execute function public.daily_limit();

-- ---------------------------------------------------------------
-- Watch lists (private to each person)
-- ---------------------------------------------------------------
create table if not exists public.watch (
  user_id    uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  skus       text[] not null default '{}',
  seen       jsonb not null default '{}'::jsonb,
  updated_at timestamptz default now()
);
alter table public.watch enable row level security;
drop policy if exists "own watch list" on public.watch;
create policy "own watch list" on public.watch for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------
-- Live updates for new finds
-- ---------------------------------------------------------------
do $$ begin
  begin alter publication supabase_realtime add table public.reports; exception when others then null; end;
  begin alter publication supabase_realtime add table public.signals; exception when others then null; end;
end $$;
