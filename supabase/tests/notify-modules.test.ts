// @vitest-environment node
//
// What Groceries and Games put in the notification queue, and for whom.
// The queue's own rules are tested in notifications.test.ts.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let groceries: string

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
/** Runs as the database (like the game functions do), on behalf of a signed-in user. */
const onBehalfOf = async <T>(user: string, fn: () => Promise<T>) => {
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user])
  try {
    return await fn()
  } finally {
    await db.query(`select set_config('request.jwt.claim.sub', '', false)`)
  }
}
const oslo = (when: string) => `${when}:00 Europe/Oslo`

interface Waiting {
  recipient: string
  actor: string | null
  kind: string
  mode: string
  data: Record<string, unknown>
}
const waiting = async () =>
  (
    await db.query<Waiting>(
      `select recipient, actor, kind, mode, data from public.notification_events where taken_at is null order by id`,
    )
  ).rows
const take = async (when: string) =>
  (
    await asSender(() =>
      db.query<{ recipient: string; push_kind: string; events: { kind: string; data: Record<string, unknown> }[] }>(
        `select * from public.take_notifications($1)`,
        [oslo(when)],
      ),
    )
  ).rows

const addItem = (list: string, name: string, who = asRadek, quantity = 1) =>
  who(() =>
    db.query<{ id: string }>(`insert into public.list_items (list_id, name, quantity) values ($1, $2, $3) returning id`, [
      list,
      name,
      quantity,
    ]),
  ).then((r) => r.rows[0].id)
const tick = (id: string, who = asDidem) => who(() => db.query(`update public.list_items set got = got + 1 where id = $1`, [id]))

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
  groceries = (await db.query<{ id: string }>(`select id from public.lists where kind = 'groceries'`)).rows[0].id
  await db.query(`update public.household_modules set enabled = true where module_key in ('groceries', 'games')`)
})

beforeEach(async () => {
  await db.exec(`
    delete from public.notification_events;
    delete from public.notification_log;
    delete from public.notification_runs;
    delete from public.shopping_trips;
    delete from public.list_items;
    delete from public.game_rounds;
    update public.game_switches set enabled = true;
  `)
})

describe('Groceries', () => {
  test('things added when nobody is shopping are gathered for the other person', async () => {
    await addItem(groceries, 'Milk')
    await addItem(groceries, 'Eggs')
    expect(await waiting()).toMatchObject([
      { recipient: DIDEM, actor: RADEK, kind: 'added', mode: 'gather', data: { name: 'Milk', list: 'Groceries' } },
      { recipient: DIDEM, kind: 'added', mode: 'gather', data: { name: 'Eggs' } },
    ])
  })

  test('things added while someone is shopping reach the shopper right away', async () => {
    const milk = await addItem(groceries, 'Milk')
    await db.exec('delete from public.notification_events')
    await tick(milk)
    await addItem(groceries, 'Oat milk')
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'while_shopping', mode: 'now', data: { name: 'Oat milk' } }])
  })

  test('the shopper adding things tells nobody', async () => {
    const milk = await addItem(groceries, 'Milk')
    await tick(milk)
    await db.exec('delete from public.notification_events')
    await addItem(groceries, 'Lemons', asDidem)
    expect(await waiting()).toMatchObject([{ recipient: RADEK, kind: 'added' }])
  })

  test('a trip ends after an hour without a tick', async () => {
    const milk = await addItem(groceries, 'Milk')
    await tick(milk)
    await db.exec(`delete from public.notification_events; update public.shopping_trips set last_tick_at = now() - interval '61 minutes'`)
    await addItem(groceries, 'Bread')
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'added', mode: 'gather' }])
  })

  test('Done shopping tells the others what was found and what was not', async () => {
    const milk = await addItem(groceries, 'Milk', asRadek, 2)
    const eggs = await addItem(groceries, 'Eggs')
    await addItem(groceries, 'Feta')
    await tick(milk)
    await tick(milk)
    await tick(eggs)
    await db.exec('delete from public.notification_events')
    await asDidem(() => db.query(`select public.finish_shopping($1)`, [groceries]))
    expect(await waiting()).toMatchObject([
      { recipient: RADEK, actor: DIDEM, kind: 'done', mode: 'bundled', data: { list: 'Groceries', found: 3, missing: ['Feta'] } },
    ])
    const left = await db.query<{ name: string }>(`select name from public.list_items`)
    expect(left.rows).toEqual([{ name: 'Feta' }])
    expect((await db.query(`select * from public.shopping_trips`)).rows).toEqual([])
  })

  test('Done shopping with nothing found sends nothing', async () => {
    await addItem(groceries, 'Feta')
    await db.exec('delete from public.notification_events')
    await asDidem(() => db.query(`select public.finish_shopping($1)`, [groceries]))
    expect(await waiting()).toEqual([])
  })

  test("finishing a list that isn't yours does nothing and tells no one", async () => {
    await asDidem(() => db.query(`select public.finish_shopping($1)`, ['20000000-0000-0000-0000-000000000000']))
    const n = await db.query<{ n: number }>(`select count(*)::int as n from public.notification_events where kind = 'done'`)
    expect(n.rows[0].n).toBe(0)
  })

  test('your own shopping lists notify the same way', async () => {
    const hardware = (
      await asRadek(() =>
        db.query<{ id: string }>(`insert into public.lists (household_id, kind, name) values ($1, 'shopping', 'Hardware') returning id`, [
          home,
        ]),
      )
    ).rows[0].id
    await addItem(hardware, 'Screws')
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'added', data: { list: 'Hardware', kind: 'shopping' } }])
  })

  test('jobs on the To-dos list are not groceries', async () => {
    const todos = (await db.query<{ id: string }>(`select id from public.lists where kind = 'todos'`)).rows[0].id
    await addItem(todos, 'Fix the shelf')
    expect((await waiting()).filter((w) => w.kind === 'added' && w.data.list === 'To-dos')).toEqual([])
  })
})

describe('Games', () => {
  const round = async (game: 'doodle' | 'champ', day: string, state: string, drawer: string | null = null) =>
    (
      await db.query<{ id: string }>(
        `insert into public.game_rounds (household_id, game, day, drawer, state) values ($1, $2, $3, $4, $5) returning id`,
        [home, game, day, drawer, state],
      )
    ).rows[0].id
  const setState = (id: string, state: string, by: string) =>
    onBehalfOf(by, () => db.query(`update public.game_rounds set state = $1 where id = $2`, [state, id]))
  const guess = (r: string, who: string, word: string, correct: boolean) =>
    db.query(
      `insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct) values (gen_random_uuid(), $1, $2, $3, $4, $4, $5)`,
      [r, home, who, word, correct],
    )
  const play = (r: string, who: string, guesses: number, solvedMinutes: number | null) =>
    onBehalfOf(who, () =>
      db.query(
        `insert into public.champ_plays (round_id, household_id, player, guesses, started_at, solved_at)
         values ($1, $2, $3, $4, now() - interval '1 hour', case when $5::int is null then null else now() - interval '1 hour' + make_interval(mins => $5::int) end)`,
        [r, home, who, guesses, solvedMinutes],
      ),
    )

  test('a sent drawing tells the guesser', async () => {
    const r = await round('doodle', '2026-12-02', 'drawing', RADEK)
    await setState(r, 'guessing', RADEK)
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, actor: RADEK, kind: 'drawing', mode: 'bundled' }])
  })

  test('a guessed drawing tells the drawer how many tries it took, never the word', async () => {
    const r = await round('doodle', '2026-12-02', 'guessing', RADEK)
    await guess(r, DIDEM, 'house', false)
    await guess(r, DIDEM, 'lighthouse', true)
    await setState(r, 'won', DIDEM)
    const [e] = await waiting()
    expect(e).toMatchObject({ recipient: RADEK, actor: DIDEM, kind: 'guessed', data: { won: true, tries: 2 } })
    expect(JSON.stringify(e.data)).not.toContain('lighthouse')
  })

  test('solving Daily Champ tells the other player only if they have not solved it', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 4, 10)
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, actor: RADEK, kind: 'champ_solved', data: { guesses: 4 } }])
    await db.exec('delete from public.notification_events')
    await play(r, DIDEM, 6, 20)
    expect(await waiting()).toEqual([])
  })

  test('10:00 says whose turn it is to draw and that a champion is up', async () => {
    await round('doodle', '2026-12-02', 'drawing', DIDEM)
    const pushes = await take('2026-12-02 10:00')
    const lines = Object.fromEntries(pushes.map((p) => [p.recipient, p.events.find((e) => e.kind === 'today')?.data]))
    expect(lines).toEqual({ [DIDEM]: { draw: true, champ: true }, [RADEK]: { draw: false, champ: true } })
  })

  test('10:00 says nothing about games that are switched off', async () => {
    await db.query(`update public.game_switches set enabled = false`)
    expect(await take('2026-12-02 10:00')).toEqual([])
  })

  test('21:00 reminds the drawer when nothing is drawn yet', async () => {
    await round('doodle', '2026-12-02', 'drawing', DIDEM)
    const pushes = await take('2026-12-02 21:00')
    expect(pushes).toMatchObject([{ recipient: DIDEM, push_kind: 'at', events: [{ kind: 'reminder', data: { move: 'draw' } }] }])
  })

  test('21:00 reminds the guesser when a drawing is waiting', async () => {
    await round('doodle', '2026-12-02', 'guessing', DIDEM)
    const pushes = await take('2026-12-02 21:00')
    expect(pushes).toMatchObject([{ recipient: RADEK, events: [{ data: { move: 'guess' } }] }])
  })

  test('21:00 stays quiet once the round is finished', async () => {
    await round('doodle', '2026-12-02', 'won', DIDEM)
    expect(await take('2026-12-02 21:00')).toEqual([])
  })

  test('21:00 reminds someone even if nobody opened Doodle today', async () => {
    const pushes = await take('2026-12-02 21:00')
    expect(pushes).toHaveLength(1)
    expect(pushes[0].events[0].data).toMatchObject({ move: 'draw' })
  })

  test('22:00 says who won Daily Champ once both have played', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 10)
    await play(r, DIDEM, 5, 5)
    await db.exec('delete from public.notification_events')
    const pushes = await take('2026-12-02 22:00')
    const results = Object.fromEntries(pushes.map((p) => [p.recipient, p.events.find((e) => e.kind === 'champ_result')?.data]))
    expect(results).toEqual({
      [RADEK]: { result: 'won', mine: 3, theirs: 5, other: 'Didem' },
      [DIDEM]: { result: 'lost', mine: 5, theirs: 3, other: 'Radek' },
    })
  })

  test('22:00 says nothing while one of you is still playing', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 10)
    await db.exec('delete from public.notification_events')
    expect(await take('2026-12-02 22:00')).toEqual([])
  })
})
