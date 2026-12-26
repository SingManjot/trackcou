-- Support for the Goals screen: saving a goal with its steps in one go, counting
-- up safely, and the same empty nudges that tasks send.

-- Runs with the caller's own rights, so the row rules still decide what is allowed.
-- p_steps is a list of {"id": uuid or null, "title": text} in order. Steps left
-- out are removed. How a goal is tracked, and its period, are fixed once it
-- exists, because its progress depends on them.
create function public.save_goal(
  p_id uuid, p_title text, p_private boolean, p_period text, p_kind text, p_target integer, p_steps jsonb
) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_id uuid;
  v_kind text;
  v_steps jsonb := coalesce(p_steps, '[]'::jsonb);
  v_kept uuid[];
  v_step record;
begin
  if p_id is null then
    insert into public.goals (title, is_private, period, kind, target)
    values (btrim(p_title), p_private, p_period, p_kind, case when p_kind = 'count' then p_target else 1 end)
    returning id, kind into v_id, v_kind;
  else
    update public.goals set title = btrim(p_title), is_private = p_private,
      target = case when kind = 'count' then p_target else target end
    where id = p_id and owner_id = auth.uid()
    returning id, kind into v_id, v_kind;
    if not found then raise exception 'goal_missing'; end if;
  end if;
  if v_kind <> 'steps' then return v_id; end if;

  if jsonb_typeof(v_steps) <> 'array' or jsonb_array_length(v_steps) not between 1 and 30 then
    raise exception 'bad_steps';
  end if;
  select coalesce(array_agg((s ->> 'id')::uuid) filter (where s ->> 'id' is not null), '{}') into v_kept
  from jsonb_array_elements(v_steps) s;
  delete from public.goal_steps where goal_id = v_id and id <> all (v_kept);
  for v_step in
    select (s ->> 'id')::uuid as id, btrim(s ->> 'title') as title, n::integer as position
    from jsonb_array_elements(v_steps) with ordinality e (s, n)
  loop
    update public.goal_steps set title = v_step.title, position = v_step.position
    where id = v_step.id and goal_id = v_id;
    if not found then
      insert into public.goal_steps (goal_id, title, position) values (v_id, v_step.title, v_step.position);
    end if;
  end loop;
  return v_id;
end $$;

-- Adds to a count in one step, so taps from two devices both land.
create function public.bump_goal(p_id uuid, p_key text, p_by integer) returns void
language sql set search_path = '' as $$
  insert into public.goal_progress as g (goal_id, period_key, count)
  values (p_id, p_key, least(greatest(p_by, 0), 99999))
  on conflict (goal_id, period_key) do update set count = least(greatest(g.count + p_by, 0), 99999)
$$;

-- ---------------------------------------------------------- live updates

create function private.nudge_goal_child() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  v_goal uuid := (v_row ->> 'goal_id')::uuid;
begin
  if v_goal is null then
    select s.goal_id into v_goal from public.goal_steps s where s.id = (v_row ->> 'step_id')::uuid;
  end if;
  -- Finds nothing when the goal itself is being deleted, which nudges by itself.
  perform private.nudge(g.owner_id, not g.is_private) from public.goals g where g.id = v_goal;
  return null;
end $$;

-- nudge_task only looks at the owner and the private switch, which goals share.
create trigger nudge after insert or update or delete on public.goals
for each row execute function private.nudge_task();
create trigger nudge after insert or update or delete on public.goal_steps
for each row execute function private.nudge_goal_child();
create trigger nudge after insert or update or delete on public.goal_progress
for each row execute function private.nudge_goal_child();
create trigger nudge after insert or delete on public.goal_step_completions
for each row execute function private.nudge_goal_child();

revoke all on function public.save_goal(uuid, text, boolean, text, text, integer, jsonb), public.bump_goal(uuid, text, integer),
  private.nudge_goal_child() from public, anon, authenticated;
grant execute on function public.save_goal(uuid, text, boolean, text, text, integer, jsonb), public.bump_goal(uuid, text, integer) to authenticated;
