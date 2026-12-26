import { readdirSync, readFileSync } from 'node:fs'
import { PGlite, type Transaction } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'

// Runs the real migrations on an in-process Postgres, with stand-ins for the
// parts Supabase provides: its roles, auth.users, auth.uid() and the broad
// default grants that the migration has to take away.
const SUPABASE = `
  create role anon nologin; create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, raw_user_meta_data jsonb);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema realtime;
  create table realtime.messages (id serial, topic text, event text, extension text, private boolean, payload jsonb);
  alter table realtime.messages enable row level security;
  create function realtime.topic() returns text language sql stable as $$ select current_setting('realtime.topic', true) $$;
  create function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void language sql as
    $$ insert into realtime.messages (topic, event, extension, private, payload) values (topic, event, 'broadcast', private, payload) $$;
  grant usage on schema realtime to authenticated;
  grant select, insert on realtime.messages to authenticated;
  grant usage on sequence realtime.messages_id_seq to authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
`
const ALEX = '00000000-0000-4000-8000-00000000000a'
const MIA = '00000000-0000-4000-8000-00000000000b'
const EVE = '00000000-0000-4000-8000-00000000000e' // a stranger
const id = (n: number) => `10000000-0000-4000-8000-00000000000${n}`
const SHARED = id(1), SECRET = id(2), GOAL = id(3), SECRET_GOAL = id(4), STEP = id(5), SECRET_STEP = id(6)

let db: PGlite

/** Runs queries as a signed-in person, or signed out with null. */
const as = <T>(user: string | null, run: (tx: Transaction) => Promise<T>) =>
  db.transaction(async (tx) => {
    await tx.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? ''])
    await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`)
    return run(tx)
  })
const rows = (user: string | null, sql: string, args: unknown[] = []) =>
  as(user, async (tx) => (await tx.query<Record<string, unknown>>(sql, args)).rows)
const changed = (user: string, sql: string, args: unknown[] = []) =>
  as(user, async (tx) => (await tx.query(sql, args)).affectedRows)
const invite = async (user: string) => (await rows(user, 'select create_invite() as code'))[0]!.code as string

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  for (const f of readdirSync('supabase/migrations').sort())
    await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'))
})

beforeEach(async () => {
  await db.exec('delete from auth.users')
  for (const [user, name] of [[ALEX, 'Alex'], [MIA, 'Mia'], [EVE, 'Eve']])
    await db.query('insert into auth.users values ($1, $2)', [user, { display_name: name }])
  await rows(MIA, 'select join_couple($1)', [await invite(ALEX)])
  await as(MIA, async (tx) => {
    await tx.exec(`
      insert into tasks (id, title, is_private, starts_on) values
        ('${SHARED}', 'Stretch', false, '2026-12-01'), ('${SECRET}', 'Plan surprise', true, '2026-12-01');
      insert into task_schedules values ('${SHARED}', '2026-12-01', '{1,3}'), ('${SECRET}', '2026-12-01', null);
      insert into completions (task_id, done_on) values ('${SHARED}', '2026-12-02'), ('${SECRET}', '2026-12-02');
      insert into goals (id, title, period, kind, is_private) values
        ('${GOAL}', 'Pottery', 'long', 'steps', false), ('${SECRET_GOAL}', 'Ring', 'long', 'steps', true);
      insert into goal_steps (id, goal_id, title) values ('${STEP}', '${GOAL}', 'One'), ('${SECRET_STEP}', '${SECRET_GOAL}', 'Two');
      insert into goal_progress values ('${GOAL}', 'all', 1), ('${SECRET_GOAL}', 'all', 1);
      insert into goal_step_completions values ('${STEP}', 'all'), ('${SECRET_STEP}', 'all');
      insert into rest_days (day) values ('2026-12-03');`)
  })
})

const DATA = ['tasks', 'task_schedules', 'completions', 'goals', 'goal_steps', 'goal_progress', 'goal_step_completions']
const count = async (user: string, table: string) => (await rows(user, `select * from ${table}`)).length

describe('reading', () => {
  it.each(DATA)('%s: owner sees both rows, partner only the shared one, a stranger nothing', async (table) => {
    expect([await count(MIA, table), await count(ALEX, table), await count(EVE, table)]).toEqual([2, 1, 0])
  })
  it('shares profiles and rest days inside the couple only', async () => {
    expect((await rows(ALEX, 'select display_name from profiles order by 1')).map((r) => r.display_name)).toEqual(['Alex', 'Mia'])
    expect(await count(EVE, 'profiles')).toBe(1)
    expect([await count(ALEX, 'rest_days'), await count(EVE, 'rest_days')]).toEqual([1, 0])
    expect([await count(EVE, 'couples'), await count(EVE, 'couple_members')]).toEqual([0, 0])
  })
  it('hides a task and its history as soon as it is made private', async () => {
    await changed(MIA, 'update tasks set is_private = true')
    expect([await count(ALEX, 'tasks'), await count(ALEX, 'completions')]).toEqual([0, 0])
  })
  it('gives signed-out visitors nothing', async () => {
    const all = await db.query<{ tablename: string }>(`select tablename from pg_tables where schemaname = 'public'`)
    expect(all.rows.length).toBe(12)
    for (const t of all.rows) await expect(rows(null, `select * from ${t.tablename}`)).rejects.toThrow(/permission denied/)
    await expect(rows(null, 'select create_invite()')).rejects.toThrow(/permission denied/)
  })
  it('has row level security on every table', async () => {
    const off = await db.query(`select relname from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`)
    expect(off.rows).toEqual([])
  })
})

describe('changing a partner\'s data', () => {
  it.each([
    ['rename a task', `update tasks set title = 'x'`],
    ['delete a task', 'delete from tasks'],
    ['untick a task', 'delete from completions'],
    ['change repeat days', 'update task_schedules set days = null'],
    ['delete repeat days', 'delete from task_schedules'],
    ['rename a goal', `update goals set title = 'x'`],
    ['delete a goal', 'delete from goals'],
    ['change a step', `update goal_steps set title = 'x'`],
    ['delete a step', 'delete from goal_steps'],
    ['change a count', 'update goal_progress set count = 0'],
    ['untick a step', 'delete from goal_step_completions'],
    ['cancel a rest day', 'delete from rest_days'],
    ['rename the partner', `update profiles set display_name = 'x' where id = '${MIA}'`],
  ])('cannot %s, though the owner can', async (_, sql) => {
    expect(await changed(ALEX, sql)).toBe(0)
    expect(await changed(MIA, sql)).toBeGreaterThan(0)
  })
  it.each([
    ['tick a task', `insert into completions (task_id, done_on) values ('${SHARED}', '2026-12-09')`],
    ['tick a private task', `insert into completions (task_id, done_on) values ('${SECRET}', '2026-12-09')`],
    ['add repeat days', `insert into task_schedules values ('${SHARED}', '2026-12-09', null)`],
    ['add a step', `insert into goal_steps (goal_id, title) values ('${GOAL}', 'x')`],
    ['add a count', `insert into goal_progress values ('${GOAL}', '2026-12', 5)`],
    ['tick a step', `insert into goal_step_completions values ('${STEP}', '2026-12')`],
    ['add a rest day', `insert into rest_days values ('${MIA}', '2026-12-09')`],
  ])('cannot %s, though the owner can', async (_, sql) => {
    await expect(rows(ALEX, sql)).rejects.toThrow(/row-level security/)
    expect(await changed(MIA, sql)).toBe(1)
  })
  it('cannot add a task in their name or hand one over', async () => {
    await expect(rows(ALEX, `insert into tasks (owner_id, title, starts_on) values ('${MIA}', 'x', '2026-12-01')`)).rejects.toThrow(/permission denied/)
    await expect(rows(MIA, `update tasks set owner_id = '${ALEX}'`)).rejects.toThrow(/permission denied/)
  })
  it('cannot move an own tick onto a partner\'s step list', async () => {
    await rows(ALEX, `insert into goals (id, title, period, kind) values ('${id(7)}', 'Mine', 'long', 'steps')`)
    await rows(ALEX, `insert into goal_steps (id, goal_id, title) values ('${id(8)}', '${id(7)}', 'x')`)
    await expect(rows(ALEX, `update goal_steps set goal_id = '${GOAL}' where id = '${id(8)}'`)).rejects.toThrow(/row-level security/)
  })
})

describe('linking a couple', () => {
  it('stores no readable code and keeps invites closed to the app', async () => {
    await expect(rows(ALEX, 'select * from couple_invites')).rejects.toThrow(/permission denied/)
  })
  it('refuses a third person', async () => {
    await expect(rows(ALEX, 'select create_invite()')).rejects.toThrow(/couple_full/)
    await expect(rows(EVE, `insert into couple_members select couple_id, 1, '${EVE}' from couple_members`)).rejects.toThrow(/permission denied/)
  })
  it('accepts a code once, typed loosely, and not after it expires', async () => {
    await rows(MIA, 'select leave_couple()')
    const expired = await invite(ALEX)
    await db.exec(`update couple_invites set expires_at = now() - interval '1 minute'`)
    await expect(rows(EVE, 'select join_couple($1)', [expired])).rejects.toThrow(/invalid_code/)
    const old = await invite(ALEX), code = await invite(ALEX)
    await expect(rows(EVE, 'select join_couple($1)', [old])).rejects.toThrow(/invalid_code/)
    await rows(EVE, 'select join_couple($1)', [` ${code.slice(0, 4)}-${code.slice(4).toLowerCase()} `])
    await expect(rows(MIA, 'select join_couple($1)', [code])).rejects.toThrow(/invalid_code/)
  })
  it('lets someone with an unused invite of their own join a partner instead', async () => {
    await rows(MIA, 'select leave_couple()')
    await invite(MIA)
    await rows(MIA, 'select join_couple($1)', [await invite(ALEX)])
    expect((await db.query('select * from couples')).rows.length).toBe(1)
    expect(await count(ALEX, 'profiles')).toBe(2)
  })
  it('refuses joining while already in a couple, and refuses your own code', async () => {
    const code = await invite(EVE)
    await expect(rows(ALEX, 'select join_couple($1)', [code])).rejects.toThrow(/already_in_couple/)
    await expect(rows(EVE, 'select join_couple($1)', [code])).rejects.toThrow(/own_code/)
  })
  it('stops sharing when someone leaves, keeps their data and clears an empty couple', async () => {
    await rows(ALEX, 'select leave_couple()')
    expect([await count(ALEX, 'tasks'), await count(MIA, 'tasks'), await count(MIA, 'profiles')]).toEqual([0, 2, 1])
    await rows(MIA, 'select leave_couple()')
    expect((await db.query('select * from couples')).rows).toEqual([])
  })
  it('lets either partner set the reward, and nobody else', async () => {
    expect(await changed(ALEX, `update couples set reward = 'Sushi'`)).toBe(1)
    expect(await changed(EVE, `update couples set reward = 'x'`)).toBe(0)
  })
})

describe('deleting an account', () => {
  it('erases only the caller, unlinks and tells the partner, and leaves them their data', async () => {
    await rows(ALEX, `insert into tasks (title, starts_on) values ('Mine', '2026-12-01')`)
    await db.exec('delete from realtime.messages')
    await rows(MIA, 'select delete_account()')
    expect((await db.query<{ id: string }>('select id from auth.users order by id')).rows.map((r) => r.id)).toEqual([ALEX, EVE])
    for (const t of DATA.filter((t) => t !== 'tasks')) expect((await db.query(`select * from ${t}`)).rows).toEqual([])
    expect((await db.query('select title from tasks')).rows).toEqual([{ title: 'Mine' }])
    expect([await count(ALEX, 'profiles'), await count(ALEX, 'couple_members')]).toEqual([1, 1])
    expect((await db.query(`select * from realtime.messages where topic = 'user:${ALEX}'`)).rows.length).toBeGreaterThan(0)
    await rows(EVE, 'select join_couple($1)', [await invite(ALEX)]) // the one left behind can link up again
  })
  it('clears the couple when the last one goes, and refuses signed-out visitors', async () => {
    await rows(MIA, 'select delete_account()')
    await rows(ALEX, 'select delete_account()')
    expect((await db.query('select * from couples')).rows).toEqual([])
    await expect(rows(null, 'select delete_account()')).rejects.toThrow(/permission denied/)
  })
  it('leaves a still-open session unable to do anything', async () => {
    await rows(MIA, 'select delete_account()')
    await expect(rows(MIA, `insert into tasks (title, starts_on) values ('x', '2026-12-01')`)).rejects.toThrow(/foreign key/)
    await expect(rows(MIA, 'select create_invite()')).rejects.toThrow(/foreign key/)
    expect(await count(MIA, 'profiles')).toBe(0)
  })
})

describe('sign-up and data checks', () => {
  it('creates a profile even with a missing, blank or very long name', async () => {
    const names = [null, {}, { display_name: '  ' }, { display_name: 'x'.repeat(99) }]
    for (const [i, meta] of names.entries()) await db.query('insert into auth.users values ($1, $2)', [`20000000-0000-4000-8000-00000000000${i}`, meta])
    expect((await db.query<{ display_name: string | null }>(`select display_name from profiles where id::text like '2%' order by id`)).rows.map((r) => r.display_name)).toEqual([null, null, null, 'x'.repeat(40)])
  })
  it('deletes all of a person\'s data with their account', async () => {
    await db.query('delete from auth.users where id = $1', [MIA])
    for (const t of DATA) expect((await db.query(`select * from ${t}`)).rows).toEqual([])
  })
  it.each([
    `insert into task_schedules values ('${SHARED}', '2026-12-09', '{7}')`,
    `insert into task_schedules values ('${SHARED}', '2026-12-09', '{}')`,
    `insert into goal_progress values ('${GOAL}', '2026-13', 1)`,
    `insert into tasks (title, starts_on) values ('   ', '2026-12-01')`,
  ])('rejects bad values: %s', async (sql) => {
    await expect(rows(MIA, sql)).rejects.toThrow(/check constraint/)
  })
})

describe('saving a task', () => {
  const save = (user: string | null, args: { id?: string; title?: string; priv?: boolean; once?: boolean; days?: number[] | null; day?: string; today?: string }) =>
    rows(user, 'select save_task($1, $2, $3, $4, $5::smallint[], $6, $7) as id',
      [args.id ?? null, args.title ?? 'Gym', args.priv ?? false, args.once ?? false, args.days ?? null, args.day ?? '2026-12-26', args.today ?? '2026-12-26'])
      .then((r) => r[0]!.id as string)
  const stored = async (task: string) => (await db.query(`
    select title, is_once, starts_on::text, (select json_agg(json_build_array(effective_from, days) order by effective_from)
    from task_schedules where task_id = t.id) as plan from tasks t where id = $1`, [task])).rows[0]

  it('adds a one-off on the chosen day, and routines from today', async () => {
    expect(await stored(await save(ALEX, { title: ' Parcel ', once: true, day: '2026-12-24' }))).toEqual({ title: 'Parcel', is_once: true, starts_on: '2026-12-24', plan: null })
    expect(await stored(await save(ALEX, { day: '2026-12-24' }))).toMatchObject({ starts_on: '2026-12-26', plan: null })
    expect(await stored(await save(ALEX, { days: [1, 3] }))).toMatchObject({ plan: [['2026-12-26', [1, 3]]] })
  })
  it('keeps past repeat days when they change, and adds nothing when they do not', async () => {
    const task = await save(ALEX, { days: [1, 3], today: '2026-12-01' })
    await save(ALEX, { id: task, title: 'Gym!', days: [1, 3] })
    expect(await stored(task)).toMatchObject({ title: 'Gym!', plan: [['2026-12-01', [1, 3]]] })
    await save(ALEX, { id: task, days: null })
    await save(ALEX, { id: task, days: [5] })
    expect(await stored(task)).toMatchObject({ plan: [['2026-12-01', [1, 3]], ['2026-12-26', [5]]] })
  })
  it('only lets a one-off become a routine from today on, and never the reverse', async () => {
    const fresh = await save(ALEX, { once: true }), past = await save(ALEX, { once: true, day: '2026-12-24' })
    await save(ALEX, { id: fresh, days: [6] })
    expect(await stored(fresh)).toMatchObject({ is_once: false, plan: [['2026-12-26', [6]]] })
    await expect(save(ALEX, { id: past })).rejects.toThrow(/cannot_change_repeat/)
    await expect(save(ALEX, { id: fresh, once: true })).rejects.toThrow(/cannot_change_repeat/)
  })
  it('refuses a partner, a stranger and signed-out visitors', async () => {
    await expect(save(ALEX, { id: SHARED })).rejects.toThrow(/task_missing/)
    await expect(save(EVE, { id: SHARED })).rejects.toThrow(/task_missing/)
    await expect(save(null, {})).rejects.toThrow(/permission denied/)
  })
})

describe('saving a goal', () => {
  type Step = { id: string | null; title: string }
  const save = (user: string | null, a: { id?: string; title?: string; period?: string; kind?: string; target?: number; steps?: Step[] }) =>
    rows(user, 'select save_goal($1, $2, false, $3, $4, $5, $6) as id',
      [a.id ?? null, a.title ?? 'Goal', a.period ?? 'monthly', a.kind ?? 'steps', a.target ?? 1, JSON.stringify(a.steps ?? [])]).then((r) => r[0]!.id as string)
  const steps = async (goal: string) =>
    (await db.query<{ id: string; title: string }>('select id, title from goal_steps where goal_id = $1 order by position', [goal])).rows

  it('renames, reorders, adds and removes steps while keeping their ticks', async () => {
    const goal = await save(ALEX, { steps: [{ id: null, title: 'A' }, { id: null, title: 'B' }, { id: null, title: 'C' }] })
    const [a, b, c] = await steps(goal)
    await rows(ALEX, `insert into goal_step_completions values ('${a!.id}', '2026-12'), ('${b!.id}', '2026-12')`)
    await save(ALEX, { id: goal, steps: [{ id: c!.id, title: 'C' }, { id: a!.id, title: ' A2 ' }, { id: null, title: 'D' }] })
    expect((await steps(goal)).map((s) => s.title)).toEqual(['C', 'A2', 'D'])
    expect((await db.query('select step_id from goal_step_completions where period_key = $1', ['2026-12'])).rows).toEqual([{ step_id: a!.id }])
  })
  it('keeps the period and kind of an existing goal, and only counts have a target', async () => {
    const goal = await save(ALEX, { kind: 'count', target: 8 })
    await save(ALEX, { id: goal, kind: 'check', period: 'long', target: 9, title: 'New' })
    expect((await db.query('select title, kind, period, target from goals where id = $1', [goal])).rows).toEqual([{ title: 'New', kind: 'count', period: 'monthly', target: 9 }])
  })
  it('refuses no steps, too many steps and blank ones, saving nothing', async () => {
    await expect(save(ALEX, {})).rejects.toThrow(/bad_steps/)
    await expect(save(ALEX, { steps: Array.from({ length: 31 }, () => ({ id: null, title: 'x' })) })).rejects.toThrow(/bad_steps/)
    await expect(save(ALEX, { steps: [{ id: null, title: ' ' }] })).rejects.toThrow(/check constraint/)
    expect((await db.query('select * from goals where owner_id = $1', [ALEX])).rows).toEqual([])
  })
  it('cannot touch a partner\'s goal or take one of their steps', async () => {
    await expect(save(ALEX, { id: GOAL, steps: [{ id: STEP, title: 'x' }] })).rejects.toThrow(/goal_missing/)
    await expect(save(null, {})).rejects.toThrow(/permission denied/)
    await save(ALEX, { steps: [{ id: STEP, title: 'Mine' }] })
    expect(await steps(GOAL)).toEqual([{ id: STEP, title: 'One' }])
  })
  it('counts up and down without going below zero, for the owner only', async () => {
    const bump = (user: string | null, by: number, goal = GOAL) => rows(user, `select bump_goal($1, '2026-12', $2)`, [goal, by])
    const now = async () => (await db.query<{ count: number }>(`select count from goal_progress where goal_id = $1 and period_key = '2026-12'`, [GOAL])).rows[0]!.count
    await bump(MIA, -1); expect(await now()).toBe(0)
    await bump(MIA, 1); await bump(MIA, 1); expect(await now()).toBe(2)
    await bump(MIA, -5); expect(await now()).toBe(0)
    for (const goal of [GOAL, SECRET_GOAL]) await expect(bump(ALEX, 1, goal)).rejects.toThrow(/row-level security/)
    await expect(bump(null, 1)).rejects.toThrow(/permission denied/)
  })
})

describe('live updates', () => {
  const who: Record<string, string> = { [`user:${ALEX}`]: 'Alex', [`user:${MIA}`]: 'Mia', [`user:${EVE}`]: 'Eve' }
  const nudged = async (user: string, sql: string) => {
    await db.exec('delete from realtime.messages')
    await rows(user, sql)
    const sent = (await db.query<{ topic: string; private: boolean; payload: object }>('select * from realtime.messages')).rows
    for (const m of sent) expect([m.private, m.payload]).toEqual([true, {}])
    return [...new Set(sent.map((m) => who[m.topic]))].sort()
  }
  it.each([
    ['ticking', `insert into completions (task_id, done_on) values ('${SHARED}', '2026-12-09')`],
    ['unticking', `delete from completions where task_id = '${SHARED}'`],
    ['renaming', `update tasks set title = 'x' where id = '${SHARED}'`],
    ['deleting', `delete from tasks where id = '${SHARED}'`],
    ['making private', `update tasks set is_private = true where id = '${SHARED}'`],
    ['making shared', `update tasks set is_private = false where id = '${SECRET}'`],
    ['counting', `select bump_goal('${GOAL}', 'all', 1)`],
    ['ticking a step', `delete from goal_step_completions where step_id = '${STEP}'`],
    ['renaming a step', `update goal_steps set title = 'x' where id = '${STEP}'`],
    ['deleting a goal', `delete from goals where id = '${GOAL}'`],
    ['making a goal private', `update goals set is_private = true where id = '${GOAL}'`],
    ['a rest day', `insert into rest_days (day) values ('2026-12-09')`],
    ['a new name', `update profiles set display_name = 'M' where id = '${MIA}'`],
    ['leaving', 'select leave_couple()'],
  ])('%s reaches both people and nobody else', async (_, sql) => {
    expect(await nudged(MIA, sql)).toEqual(['Alex', 'Mia'])
  })
  it.each([
    ['ticking', `insert into completions (task_id, done_on) values ('${SECRET}', '2026-12-09')`],
    ['renaming', `update tasks set title = 'x' where id = '${SECRET}'`],
    ['changing days of', `update task_schedules set days = '{1}' where task_id = '${SECRET}'`],
    ['deleting', `delete from tasks where id = '${SECRET}'`],
    ['adding', `insert into tasks (title, is_private, starts_on) values ('x', true, '2026-12-09')`],
    ['counting for a private goal', `select bump_goal('${SECRET_GOAL}', 'all', 1)`],
    ['ticking a step of a private goal', `delete from goal_step_completions where step_id = '${SECRET_STEP}'`],
    ['renaming a step of a private goal', `update goal_steps set title = 'x' where id = '${SECRET_STEP}'`],
    ['deleting a private goal', `delete from goals where id = '${SECRET_GOAL}'`],
  ])('%s: private items stay with their owner', async (_, sql) => {
    expect(await nudged(MIA, sql)).toEqual(['Mia'])
  })
  it('lets you listen to your own channel only, and never send', async () => {
    await nudged(MIA, `update tasks set title = 'x' where id = '${SHARED}'`)
    const heard = (user: string, topic: string) => as(user, async (tx) => {
      await tx.query(`select set_config('realtime.topic', $1, true)`, [topic])
      return (await tx.query('select * from realtime.messages')).rows.length > 0
    })
    expect([await heard(ALEX, `user:${ALEX}`), await heard(ALEX, `user:${MIA}`), await heard(EVE, `user:${ALEX}`)]).toEqual([true, false, false])
    await expect(rows(ALEX, `insert into realtime.messages (topic, extension) values ('user:${MIA}', 'broadcast')`)).rejects.toThrow(/row-level security/)
  })
})
