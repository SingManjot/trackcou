-- Trackcou: tables, security rules and couple linking.
--
-- The rule everywhere: you can change only your own rows, your partner can read
-- the ones that are not private, and nobody else can see anything.

create schema if not exists private;

-- ---------------------------------------------------------------- tables

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(btrim(display_name)) between 1 and 40), -- null until chosen
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 64),
  created_at timestamptz not null default now()
);

create table public.couples (
  id uuid primary key default gen_random_uuid(),
  reward text not null default 'Date night' check (char_length(btrim(reward)) between 1 and 60),
  created_at timestamptz not null default now()
);

-- Two slots per couple and one couple per person, so a third member is impossible.
create table public.couple_members (
  couple_id uuid not null references public.couples (id) on delete cascade,
  slot smallint not null check (slot in (0, 1)),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (couple_id, slot)
);

-- Only a hash of the code is stored. The app never reads this table directly.
create table public.couple_invites (
  couple_id uuid primary key references public.couples (id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null
);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  is_private boolean not null default false,
  is_once boolean not null default false,
  starts_on date not null,
  ends_on date, -- first day the routine no longer applies
  created_at timestamptz not null default now(),
  check (ends_on is null or (not is_once and ends_on >= starts_on))
);
create index tasks_owner_idx on public.tasks (owner_id);

-- Repeat days from a given date on, so changing them never rewrites past scores.
-- days: 0 is Sunday to 6 is Saturday. Null, or no row at all, means every day.
create table public.task_schedules (
  task_id uuid not null references public.tasks (id) on delete cascade,
  effective_from date not null,
  days smallint[] check (
    days is null
    or (cardinality(days) between 1 and 7
        and array_position(days, null) is null
        and days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[])
  ),
  primary key (task_id, effective_from)
);

create table public.completions (
  task_id uuid not null references public.tasks (id) on delete cascade,
  done_on date not null,
  created_at timestamptz not null default now(),
  primary key (task_id, done_on)
);

create table public.rest_days (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  period text not null check (period in ('monthly', 'long')),
  kind text not null check (kind in ('check', 'count', 'steps')),
  target integer not null default 1 check (target between 1 and 9999),
  is_private boolean not null default false,
  created_at timestamptz not null default now()
);
create index goals_owner_idx on public.goals (owner_id);

create table public.goal_steps (
  id uuid primary key default gen_random_uuid(),
  goal_id uuid not null references public.goals (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  position integer not null default 0
);
create index goal_steps_goal_idx on public.goal_steps (goal_id);

-- period_key is a month such as 2026-12, or 'all' for long-term goals.
create table public.goal_progress (
  goal_id uuid not null references public.goals (id) on delete cascade,
  period_key text not null check (period_key ~ '^(all|[0-9]{4}-(0[1-9]|1[0-2]))$'),
  count integer not null default 0 check (count between 0 and 99999),
  primary key (goal_id, period_key)
);

create table public.goal_step_completions (
  step_id uuid not null references public.goal_steps (id) on delete cascade,
  period_key text not null check (period_key ~ '^(all|[0-9]{4}-(0[1-9]|1[0-2]))$'),
  primary key (step_id, period_key)
);

-- --------------------------------------------------------------- helpers
-- These read couple_members without its own rules, which would otherwise loop.

create function private.my_couple_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select couple_id from public.couple_members where user_id = auth.uid()
$$;

create function private.my_partner_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select them.user_id
  from public.couple_members me
  join public.couple_members them on them.couple_id = me.couple_id and them.user_id <> me.user_id
  where me.user_id = auth.uid()
$$;

-- -------------------------------------------------------------- triggers

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'display_name'), 40)), ''));
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
for each row execute function private.handle_new_user();

create function private.remove_empty_couple() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.couples c
  where c.id = old.couple_id
    and not exists (select 1 from public.couple_members m where m.couple_id = c.id);
  return null;
end $$;

create trigger on_member_removed after delete on public.couple_members
for each row execute function private.remove_empty_couple();

-- -------------------------------------------------------- linking couples

-- Returns a one-time code to share. Starts a couple if you are not in one yet.
-- A new code replaces the old one.
create function public.create_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_couple uuid := private.my_couple_id();
  v_code text := upper(left(replace(gen_random_uuid()::text, '-', ''), 12));
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if private.my_partner_id() is not null then raise exception 'couple_full'; end if;
  if v_couple is null then
    insert into public.couples default values returning id into v_couple;
    insert into public.couple_members (couple_id, slot, user_id) values (v_couple, 0, auth.uid());
  end if;
  insert into public.couple_invites (couple_id, code_hash, expires_at)
  values (v_couple, sha256(convert_to(v_code, 'UTF8')), now() + interval '24 hours')
  on conflict (couple_id) do update set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return v_code;
end $$;

create function public.join_couple(code text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_couple uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in'; end if;
  if private.my_partner_id() is not null then raise exception 'already_in_couple'; end if;
  -- Deleting the invite claims it, so two people cannot use the same code.
  delete from public.couple_invites i
  where i.code_hash = sha256(convert_to(upper(regexp_replace(code, '[^0-9A-Za-z]', '', 'g')), 'UTF8'))
    and i.expires_at > now()
  returning i.couple_id into v_couple;
  if v_couple is null then raise exception 'invalid_code'; end if;
  if v_couple = private.my_couple_id() then raise exception 'own_code'; end if;
  -- Drop an unused invite of your own, so whoever types a code first wins.
  delete from public.couple_members where user_id = auth.uid();
  insert into public.couple_members (couple_id, slot, user_id)
  select v_couple, s.slot, auth.uid()
  from (values (0::smallint), (1::smallint)) s (slot)
  where not exists (select 1 from public.couple_members m where m.couple_id = v_couple and m.slot = s.slot)
  order by s.slot limit 1;
  if not found then raise exception 'couple_full'; end if;
  return v_couple;
end $$;

-- Sharing stops at once for both people. Each keeps their own data.
create function public.leave_couple() returns void
language sql security definer set search_path = '' as $$
  delete from public.couple_members where user_id = auth.uid()
$$;

-- ---------------------------------------------------- row level security

alter table public.profiles enable row level security;
alter table public.couples enable row level security;
alter table public.couple_members enable row level security;
alter table public.couple_invites enable row level security; -- no rules: closed to the app
alter table public.tasks enable row level security;
alter table public.task_schedules enable row level security;
alter table public.completions enable row level security;
alter table public.rest_days enable row level security;
alter table public.goals enable row level security;
alter table public.goal_steps enable row level security;
alter table public.goal_progress enable row level security;
alter table public.goal_step_completions enable row level security;

create policy "read own and partner" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or id = (select private.my_partner_id()));
create policy "change own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "read own couple" on public.couples for select to authenticated
  using (id = (select private.my_couple_id()));
create policy "change own couple" on public.couples for update to authenticated
  using (id = (select private.my_couple_id())) with check (id = (select private.my_couple_id()));

create policy "read own couple" on public.couple_members for select to authenticated
  using (couple_id = (select private.my_couple_id()));

create policy "read own and shared" on public.tasks for select to authenticated
  using (owner_id = (select auth.uid()) or (not is_private and owner_id = (select private.my_partner_id())));
create policy "add own" on public.tasks for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own" on public.tasks for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own" on public.tasks for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "read own and shared" on public.goals for select to authenticated
  using (owner_id = (select auth.uid()) or (not is_private and owner_id = (select private.my_partner_id())));
create policy "add own" on public.goals for insert to authenticated
  with check (owner_id = (select auth.uid()));
create policy "change own" on public.goals for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "delete own" on public.goals for delete to authenticated
  using (owner_id = (select auth.uid()));

create policy "read own and partner" on public.rest_days for select to authenticated
  using (user_id = (select auth.uid()) or user_id = (select private.my_partner_id()));
create policy "add own" on public.rest_days for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "delete own" on public.rest_days for delete to authenticated
  using (user_id = (select auth.uid()));

-- Child rows. Reading follows the parent's own rules, since the parent lookup
-- is filtered by them. Writing needs you to own the parent.
create policy "read with task" on public.task_schedules for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
create policy "write own" on public.task_schedules for all to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.tasks t where t.id = task_id and t.owner_id = (select auth.uid())));

create policy "read with task" on public.completions for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
create policy "write own" on public.completions for all to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.tasks t where t.id = task_id and t.owner_id = (select auth.uid())));

create policy "read with goal" on public.goal_steps for select to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id));
create policy "write own" on public.goal_steps for all to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id and g.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.goals g where g.id = goal_id and g.owner_id = (select auth.uid())));

create policy "read with goal" on public.goal_progress for select to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id));
create policy "write own" on public.goal_progress for all to authenticated
  using (exists (select 1 from public.goals g where g.id = goal_id and g.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.goals g where g.id = goal_id and g.owner_id = (select auth.uid())));

create policy "read with step" on public.goal_step_completions for select to authenticated
  using (exists (select 1 from public.goal_steps s where s.id = step_id));
create policy "write own" on public.goal_step_completions for all to authenticated
  using (exists (select 1 from public.goal_steps s join public.goals g on g.id = s.goal_id
                 where s.id = step_id and g.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.goal_steps s join public.goals g on g.id = s.goal_id
                      where s.id = step_id and g.owner_id = (select auth.uid())));

-- ---------------------------------------------------------------- grants
-- Start from nothing, then allow exactly what the app needs. Signed-out
-- visitors get no access at all.

revoke all on all tables in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;

grant usage on schema public, private to authenticated;
grant execute on function private.my_couple_id(), private.my_partner_id() to authenticated;
grant execute on function public.create_invite(), public.join_couple(text), public.leave_couple() to authenticated;

grant select on public.profiles, public.couples, public.couple_members to authenticated;
grant update (display_name, time_zone) on public.profiles to authenticated;
grant update (reward) on public.couples to authenticated;

grant select, delete on public.tasks, public.goals to authenticated;
grant insert (id, title, is_private, is_once, starts_on, ends_on) on public.tasks to authenticated;
grant update (title, is_private, is_once, starts_on, ends_on) on public.tasks to authenticated;
grant insert (id, title, period, kind, target, is_private) on public.goals to authenticated;
grant update (title, kind, target, is_private) on public.goals to authenticated;

grant select, insert, delete on public.rest_days, public.completions, public.goal_step_completions to authenticated;
grant select, insert, update, delete on public.task_schedules, public.goal_steps, public.goal_progress to authenticated;
