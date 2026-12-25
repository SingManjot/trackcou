-- Support for the Today screen: saving a task with its repeat days in one step,
-- and nudging phones to refresh when something changes.

-- ----------------------------------------------------------- saving tasks
-- Runs with the caller's own rights, so the row rules still decide what is allowed.
-- p_days null means every day. p_today is the date where the person is.

create function public.save_task(
  p_id uuid, p_title text, p_private boolean, p_once boolean, p_days smallint[], p_day date, p_today date
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_task public.tasks;
  v_current smallint[];
begin
  if p_id is null then
    insert into public.tasks (title, is_private, is_once, starts_on)
    values (btrim(p_title), p_private, p_once, case when p_once then p_day else p_today end)
    returning * into v_task;
    if not p_once and p_days is not null then
      insert into public.task_schedules (task_id, effective_from, days) values (v_task.id, v_task.starts_on, p_days);
    end if;
    return v_task.id;
  end if;

  select * into v_task from public.tasks where id = p_id and owner_id = auth.uid();
  if not found then raise exception 'task_missing'; end if;
  -- Turning a past one-off into a routine, or a routine into a one-off, would
  -- change days that are already scored.
  if (p_once and not v_task.is_once) or (not p_once and v_task.is_once and v_task.starts_on < p_today) then
    raise exception 'cannot_change_repeat';
  end if;
  update public.tasks set title = btrim(p_title), is_private = p_private, is_once = p_once where id = p_id;
  if not p_once then
    select s.days into v_current from public.task_schedules s
    where s.task_id = p_id order by s.effective_from desc limit 1;
    if v_current is distinct from p_days then
      insert into public.task_schedules (task_id, effective_from, days)
      values (p_id, greatest(p_today, v_task.starts_on), p_days)
      on conflict (task_id, effective_from) do update set days = excluded.days;
    end if;
  end if;
  return p_id;
end $$;

-- ---------------------------------------------------------- live updates
-- Each person has one private channel, user:<id>. A nudge is empty: the phone
-- then reads the data again under the normal rules. Changes to private tasks
-- nudge only their owner, so a partner cannot even tell that one exists.

create function private.nudge(p_user uuid, p_shared boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null then return; end if;
  perform realtime.send('{}'::jsonb, 'changed', 'user:' || p_user, true);
  if p_shared then
    perform realtime.send('{}'::jsonb, 'changed', 'user:' || them.user_id, true)
    from public.couple_members me
    join public.couple_members them on them.couple_id = me.couple_id and them.user_id <> me.user_id
    where me.user_id = p_user;
  end if;
end $$;

create function private.nudge_task() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.nudge(old.owner_id, not old.is_private);
  elsif tg_op = 'INSERT' then
    perform private.nudge(new.owner_id, not new.is_private);
  else -- also when it has just become private, so it disappears at once
    perform private.nudge(new.owner_id, not new.is_private or not old.is_private);
  end if;
  return null;
end $$;

create function private.nudge_task_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.task_id else new.task_id end;
begin
  -- Finds nothing when the task itself is being deleted, which nudges by itself.
  perform private.nudge(t.owner_id, not t.is_private) from public.tasks t where t.id = v_id;
  return null;
end $$;

create function private.nudge_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'profiles' then perform private.nudge(new.id, true);
  elsif tg_op = 'DELETE' then perform private.nudge(old.user_id, true);
  else perform private.nudge(new.user_id, true);
  end if;
  return null;
end $$;

create function private.nudge_left() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.nudge(old.user_id, false);
  perform private.nudge(m.user_id, false) from public.couple_members m where m.couple_id = old.couple_id;
  return null;
end $$;

create trigger nudge after insert or update or delete on public.tasks
for each row execute function private.nudge_task();
create trigger nudge after insert or update or delete on public.task_schedules
for each row execute function private.nudge_task_child();
create trigger nudge after insert or delete on public.completions
for each row execute function private.nudge_task_child();
create trigger nudge after insert or delete on public.rest_days
for each row execute function private.nudge_person();
create trigger nudge after update on public.profiles
for each row execute function private.nudge_person();
create trigger nudge_joined after insert on public.couple_members
for each row execute function private.nudge_person();
create trigger nudge_left after delete on public.couple_members
for each row execute function private.nudge_left();

-- You can listen to your own channel only. No rule allows sending, so only the
-- database can.
create policy "listen to own nudges" on realtime.messages for select to authenticated
  using (extension = 'broadcast' and (select realtime.topic()) = 'user:' || (select auth.uid())::text);

revoke all on function public.save_task(uuid, text, boolean, boolean, smallint[], date, date) from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.my_couple_id(), private.my_partner_id() to authenticated;
grant execute on function public.save_task(uuid, text, boolean, boolean, smallint[], date, date) to authenticated;
