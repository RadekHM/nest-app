// @vitest-environment node
//
// The notification queue: who gets an event, when it's ready, and the calm
// rules (bundling, quiet hours 00:00-10:00, 10 a day, the 10:00 and 22:00
// pushes, nothing while Nest is open). Time is passed in, so each test says
// what o'clock it is in Oslo.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let todos: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asSender = async <T>(fn: () => Promise<T>) => {
  await db.exec('set role service_role')
  try {
    return await fn()
  } finally {
    await db.exec('reset role')
  }
}

/** A moment in Oslo time, like '2026-12-01 12:00'. */
const oslo = (when: string) => `${when}:00 Europe/Oslo`

interface Waiting {
  recipient: string
  actor: string | null
  module: string
  kind: string
  topic: string
  mode: string
  data: Record<string, unknown>
}
const waiting = async () =>
  (
    await db.query<Waiting>(
      `select recipient, actor, module, kind, topic, mode, data from public.notification_events where taken_at is null order by id`,
    )
  ).rows

interface Push {
  log_id: number
  recipient: string
  push_kind: string
  topic: string
  events: { module: string; kind: string; actor: string | null; data: Record<string, unknown> }[]
}
/**
 * In the real thing "now" is the clock, so what take_notifications() plans
 * (the 10:00 lines) is made at the time it runs. Here the time is pretend, so
 * the events it makes get the pretend time too; otherwise they'd look like
 * they came after the run once the real date passes the tests' dates.
 */
async function atPretendTime<T>(when: string, run: () => Promise<T>): Promise<T> {
  await db.query(`alter table public.notification_events alter column created_at set default '${oslo(when)}'::timestamptz`)
  try {
    return await run()
  } finally {
    await db.query(`alter table public.notification_events alter column created_at set default now()`)
  }
}

const take = async (when: string) =>
  (await atPretendTime(when, () => asSender(() => db.query<Push>(`select * from public.take_notifications($1)`, [oslo(when)])))).rows
const due = async (when: string) =>
  (await db.query<{ due: boolean }>(`select public.notify_due($1) as due`, [oslo(when)])).rows[0].due

async function addJob(name: string, extra: Record<string, unknown> = {}, who = asRadek) {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const vals = [todos, name, ...Object.values(extra)]
  const { rows } = await who(() =>
    db.query<{ id: string }>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      vals,
    ),
  )
  return rows[0].id
}

/** Puts an event in the queue as a module's trigger would, made at an Oslo time. */
async function event(kind: string, mode: string, made: string, recipient = DIDEM, topic: string | null = null) {
  await db.query(`select public.notify($1, 'todos', $2, $3, '{}', $4, null, $5)`, [[recipient], kind, mode, topic, RADEK])
  await db.query(`update public.notification_events set created_at = $1 where id = (select max(id) from public.notification_events)`, [
    oslo(made),
  ])
}

const pref = (who: string, scope: string, level: string) =>
  db.query(`insert into public.notification_prefs (user_id, scope, level) values ($1, $2, $3)`, [who, scope, level])

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'didem@nest.home', '{"username":"didem","display_name":"Didem"}')`,
    [DIDEM],
  )
  home = (await db.query<{ id: string }>(`select id from public.households`)).rows[0].id
  todos = (await db.query<{ id: string }>(`select id from public.lists where kind = 'todos'`)).rows[0].id
  await db.query(`update public.household_modules set enabled = true where module_key = 'todos'`)
})

beforeEach(async () => {
  await db.exec(`
    delete from public.notification_events;
    delete from public.notification_log;
    delete from public.notification_runs;
    delete from public.notification_prefs;
    delete from public.app_presence;
    delete from public.list_items where list_id = '${todos}';
    update public.household_modules set enabled = true where module_key = 'todos';
  `)
})

describe('who hears about a job', () => {
  test('a job for Didem tells Didem right away, not Radek', async () => {
    await addJob('Call the dentist', { assigned_to: DIDEM, due_on: '2026-12-02' })
    expect(await waiting()).toEqual([
      {
        recipient: DIDEM,
        actor: RADEK,
        module: 'todos',
        kind: 'assigned',
        topic: 'todos.assigned',
        mode: 'now',
        data: expect.objectContaining({ name: 'Call the dentist', due_on: '2026-12-02' }),
      },
    ])
  })

  test('a job for yourself tells nobody', async () => {
    await addJob('Fix the shelf', { assigned_to: RADEK })
    expect(await waiting()).toEqual([])
  })

  test('a job for either of us tells the other person in the evening', async () => {
    await addJob('Clean the oven')
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'added', mode: 'summary' }])
  })

  test('moving a job to someone tells them right away', async () => {
    const id = await addJob('Water the plants')
    await db.exec('delete from public.notification_events')
    await asRadek(() => db.query(`update public.list_items set assigned_to = $1 where id = $2`, [DIDEM, id]))
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'assigned', mode: 'now' }])
  })

  test('the next turn on a take-turns chore tells whose turn it is', async () => {
    const id = await addJob('Bins', {
      assigned_to: RADEK,
      due_on: '2026-12-03',
      repeat_every: 1,
      repeat_unit: 'week',
      take_turns: true,
    })
    await asRadek(() =>
      db.query(`update public.list_items set assigned_to = $1, due_on = '2026-12-10' where id = $2`, [DIDEM, id]),
    )
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'turn', mode: 'now' }])
  })

  test('finishing a job someone added for you tells them in the evening', async () => {
    const id = await addJob('Fix the shelf', { assigned_to: DIDEM })
    await db.exec('delete from public.notification_events')
    await asDidem(() => db.query(`update public.list_items set got = 1 where id = $1`, [id]))
    expect(await waiting()).toMatchObject([{ recipient: RADEK, actor: DIDEM, kind: 'finished', mode: 'summary' }])
  })

  test('a job done, moved or removed before its push goes out is not sent', async () => {
    const done = await addJob('Call the dentist', { assigned_to: DIDEM })
    const moved = await addJob('Fix the shelf', { assigned_to: DIDEM })
    const removed = await addJob('Water the plants', { assigned_to: DIDEM })
    expect(await waiting()).toHaveLength(3)

    await asDidem(() => db.query(`update public.list_items set got = 1 where id = $1`, [done]))
    await asRadek(() => db.query(`update public.list_items set assigned_to = $1 where id = $2`, [RADEK, moved]))
    await asRadek(() => db.query(`delete from public.list_items where id = $1`, [removed]))
    // Only the evening note that Didem finished the dentist job is left.
    expect(await waiting()).toMatchObject([{ recipient: RADEK, kind: 'finished' }])
  })

  test('ticking your own job tells nobody', async () => {
    const id = await addJob('Fix the shelf', {}, asDidem)
    await db.exec('delete from public.notification_events')
    await asDidem(() => db.query(`update public.list_items set got = 1 where id = $1`, [id]))
    expect(await waiting()).toEqual([])
  })

  test('grocery items never make To-dos notifications', async () => {
    const groceries = (await db.query<{ id: string }>(`select id from public.lists where kind = 'groceries'`)).rows[0].id
    await asRadek(() => db.query(`insert into public.list_items (list_id, name) values ($1, 'Milk')`, [groceries]))
    expect(await waiting()).toEqual([])
  })
})

describe('your choices in Us', () => {
  test('switching a kind off stops it', async () => {
    await pref(DIDEM, 'todos.assigned', 'off')
    await addJob('Call the dentist', { assigned_to: DIDEM })
    expect(await waiting()).toEqual([])
  })

  test('switching the whole module off stops all of it', async () => {
    await pref(DIDEM, 'todos', 'off')
    await addJob('Call the dentist', { assigned_to: DIDEM })
    await addJob('Clean the oven')
    expect(await waiting()).toEqual([])
  })

  test('a kind choice wins over the module choice', async () => {
    await pref(DIDEM, 'todos', 'off')
    await pref(DIDEM, 'todos.assigned', 'on')
    await addJob('Call the dentist', { assigned_to: DIDEM })
    expect(await waiting()).toMatchObject([{ kind: 'assigned', mode: 'now' }])
  })

  test('Summary moves it to the evening, On brings a summary kind forward', async () => {
    await pref(DIDEM, 'todos.assigned', 'summary')
    await pref(DIDEM, 'todos.added', 'on')
    await addJob('Call the dentist', { assigned_to: DIDEM })
    await addJob('Clean the oven')
    expect((await waiting()).map((w) => [w.kind, w.mode])).toEqual([
      ['assigned', 'summary'],
      ['added', 'bundled'],
    ])
  })

  test('nothing is queued for a module the household switched off', async () => {
    await db.query(`update public.household_modules set enabled = false where module_key = 'todos'`)
    await addJob('Call the dentist', { assigned_to: DIDEM })
    expect(await waiting()).toEqual([])
  })

  test('nothing is queued for a switched-off account', async () => {
    await db.query(`update public.profiles set disabled = true where id = $1`, [DIDEM])
    await addJob('Call the dentist', { assigned_to: DIDEM })
    await db.query(`update public.profiles set disabled = false where id = $1`, [DIDEM])
    expect(await waiting()).toEqual([])
  })
})

describe('when it goes out', () => {
  test('"now" goes at the next minute, with who did it', async () => {
    await event('assigned', 'now', '2026-12-01 12:00')
    expect(await due('2026-12-01 12:00')).toBe(true)
    const pushes = await take('2026-12-01 12:00')
    expect(pushes).toMatchObject([
      { recipient: DIDEM, push_kind: 'bundle', topic: 'todos.assigned', events: [{ kind: 'assigned', actor: 'Radek' }] },
    ])
    expect(await take('2026-12-01 12:01')).toEqual([])
    expect(await due('2026-12-01 12:01')).toBe(false)
  })

  test('events of one topic join into one push', async () => {
    await event('assigned', 'now', '2026-12-01 12:00')
    await event('assigned', 'now', '2026-12-01 12:00')
    const pushes = await take('2026-12-01 12:00')
    expect(pushes).toHaveLength(1)
    expect(pushes[0].events).toHaveLength(2)
  })

  test('"bundled" waits for 5 quiet minutes', async () => {
    await event('added', 'bundled', '2026-12-01 12:00')
    await event('added', 'bundled', '2026-12-01 12:03')
    expect(await take('2026-12-01 12:07')).toEqual([])
    expect(await take('2026-12-01 12:08')).toMatchObject([{ events: [{}, {}] }])
  })

  test('"gather" waits for 10 quiet minutes', async () => {
    await event('added', 'gather', '2026-12-01 12:00')
    expect(await take('2026-12-01 12:09')).toEqual([])
    expect(await take('2026-12-01 12:10')).toHaveLength(1)
  })

  test('nothing waits more than 100 minutes, even if things keep coming', async () => {
    for (let m = 0; m < 100; m += 4) {
      const hh = 12 + Math.floor(m / 60)
      await event('added', 'bundled', `2026-12-01 ${hh}:${String(m % 60).padStart(2, '0')}`)
    }
    expect(await take('2026-12-01 13:39')).toEqual([])
    expect(await take('2026-12-01 13:40')).toHaveLength(1)
  })

  test('quiet hours hold everything until the 10:00 push', async () => {
    await event('assigned', 'now', '2026-12-02 02:00')
    expect(await due('2026-12-02 02:01')).toBe(false)
    expect(await take('2026-12-02 09:59')).toEqual([])
    const pushes = await take('2026-12-02 10:00')
    expect(pushes).toMatchObject([{ recipient: DIDEM, push_kind: 'morning', events: [{ kind: 'assigned' }] }])
  })

  test('the 10:00 push lists the jobs for today and the late ones', async () => {
    await addJob('Bins', { assigned_to: DIDEM, due_on: '2026-12-02' })
    await addJob('Call the dentist', { due_on: '2026-12-02' })
    await addJob('Fix the shelf', { assigned_to: DIDEM, due_on: '2026-11-30' })
    await addJob('Someday thing', { assigned_to: DIDEM })
    await addJob('Radek only', { assigned_to: RADEK, due_on: '2026-12-02' })
    await db.exec('delete from public.notification_events')
    const pushes = await take('2026-12-02 10:00')
    const didem = pushes.find((p) => p.recipient === DIDEM)!
    expect(didem.push_kind).toBe('morning')
    expect(didem.events).toMatchObject([
      { kind: 'today', actor: null, data: { today: ['Bins', 'Call the dentist'], late: ['Fix the shelf'] } },
    ])
    const radek = pushes.find((p) => p.recipient === RADEK)!
    expect(radek.events[0].data).toEqual({ today: ['Call the dentist', 'Radek only'], late: [] })
  })

  test('the 10:00 push runs once a day, and not hours late', async () => {
    await addJob('Bins', { assigned_to: DIDEM, due_on: '2026-12-02' })
    await db.exec('delete from public.notification_events')
    expect(await due('2026-12-02 10:00')).toBe(true)
    expect(await take('2026-12-02 10:00')).toHaveLength(1)
    expect(await take('2026-12-02 10:01')).toEqual([])
    expect(await due('2026-12-03 12:30')).toBe(false)
  })

  test('summary events wait for the 22:00 push', async () => {
    await event('added', 'summary', '2026-12-01 12:00')
    await event('finished', 'summary', '2026-12-01 15:00')
    expect(await take('2026-12-01 21:59')).toEqual([])
    expect(await take('2026-12-01 22:00')).toMatchObject([{ push_kind: 'evening', events: [{}, {}] }])
  })

  test('"at" events go at their time, even in quiet hours', async () => {
    await db.query(`select public.notify($1, 'todos', 'day', 'at', '{}', null, $2, null)`, [[DIDEM], oslo('2026-12-24 09:00')])
    expect(await take('2026-12-24 08:59')).toEqual([])
    expect(await take('2026-12-24 09:00')).toMatchObject([{ push_kind: 'at', topic: 'todos.day' }])
  })
})

describe('the calm rules', () => {
  test('10 pushes a day, the rest waits for the 10:00 push', async () => {
    for (let i = 0; i < 12; i++) {
      await event('assigned', 'now', '2026-12-01 12:00', DIDEM, `todos.t${i}`)
    }
    const first = await take('2026-12-01 12:00')
    expect(first).toHaveLength(10)
    expect(await take('2026-12-01 18:00')).toEqual([])
    expect(await due('2026-12-01 18:00')).toBe(false)
    const morning = await take('2026-12-02 10:00')
    expect(morning).toMatchObject([{ push_kind: 'morning', events: [{}, {}] }])
    // A new day: bundles go out again.
    await event('assigned', 'now', '2026-12-02 11:00')
    expect(await take('2026-12-02 11:00')).toMatchObject([{ push_kind: 'bundle' }])
  })

  test('nothing is pushed while Nest is open, and it counts as seen', async () => {
    await event('assigned', 'now', '2026-12-01 12:00')
    await db.query(`insert into public.app_presence (user_id, seen_at) values ($1, $2)`, [DIDEM, oslo('2026-12-01 11:59')])
    expect(await take('2026-12-01 12:00')).toEqual([])
    expect(await waiting()).toEqual([])
    const log = await db.query<{ outcome: string }>(`select outcome from public.notification_log`)
    expect(log.rows).toEqual([{ outcome: 'seen' }])
  })

  test('the app saying it is open is remembered for that person', async () => {
    await asDidem(() => db.query(`select public.nest_is_open()`))
    const { rows } = await db.query(`select user_id from public.app_presence`)
    expect(rows).toEqual([{ user_id: DIDEM }])
  })

  test('the sender reports back how a push went', async () => {
    await event('assigned', 'now', '2026-12-01 12:00')
    const [push] = await take('2026-12-01 12:00')
    await asSender(() => db.query(`select public.notification_sent($1, 'sent')`, [push.log_id]))
    const log = await db.query<{ outcome: string; counts: boolean }>(`select outcome, counts from public.notification_log`)
    expect(log.rows).toEqual([{ outcome: 'sent', counts: true }])
  })
})

describe('who can touch the queue', () => {
  test('signed-in people cannot read the queue or the log', async () => {
    await event('assigned', 'now', '2026-12-01 12:00')
    await expect(asDidem(() => db.query(`select * from public.notification_events`))).rejects.toThrow(/permission denied/)
    await expect(asDidem(() => db.query(`select * from public.notification_log`))).rejects.toThrow(/permission denied/)
  })

  test('signed-in people cannot queue, take or send', async () => {
    await expect(
      asDidem(() => db.query(`select public.notify($1, 'todos', 'assigned', 'now')`, [[RADEK]])),
    ).rejects.toThrow(/permission denied/)
    await expect(asDidem(() => db.query(`select * from public.take_notifications()`))).rejects.toThrow(/permission denied/)
    await expect(asDidem(() => db.query(`select public.notification_sent(1, 'sent')`))).rejects.toThrow(/permission denied/)
    await expect(asDidem(() => db.query(`select public.notify_tick()`))).rejects.toThrow(/permission denied/)
  })

  test('logged-out visitors cannot say Nest is open', async () => {
    await expect(as(null, null, () => db.query(`select public.nest_is_open()`))).rejects.toThrow(/permission denied/)
  })

  test('the household is the one the job belongs to', async () => {
    await addJob('Call the dentist', { assigned_to: DIDEM })
    const { rows } = await db.query<{ household_id: string }>(`select household_id from public.notification_events`)
    expect(rows).toEqual([{ household_id: home }])
  })
})
