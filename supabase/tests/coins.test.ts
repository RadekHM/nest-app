// @vitest-environment node
//
// Checks the coin jar against the real migrations: each thing pays once and
// to the right person, nobody can write coins themselves, the daily limit
// holds, and a surprise never shows in the jar before it's given.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const COINS = '20270102190000_coins.sql'
const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
const lists: Record<string, string> = {}

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

interface Jar {
  coins: number
  people: { person: string | null; coins: number; week: number }[]
  rates: { reason: string; coins: number }[]
}
const jar = async (who: Who = asRadek) =>
  (await who(() => db.query<{ r: Jar }>(`select public.coin_jar() as r`))).rows[0].r

const entries = async () =>
  (
    await db.query<{ person: string | null; reason: string; coins: number }>(
      `select person, reason, coins from public.coin_entries where household_id = $1 and reason <> 'welcome' order by id`,
      [home],
    )
  ).rows

async function add(who: Who, kind: string, name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const { rows } = await who(() =>
    db.query<{ id: string }>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      [lists[kind], name, ...Object.values(extra)],
    ),
  )
  return rows[0].id
}
const set = (who: Who, id: string, change: string) =>
  who(() => db.query(`update public.list_items set ${change} where id = $1`, [id]))

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  // Start from the app as it is live today, with a job already done.
  await migrate(db, COINS)
  for (const [id, name] of [[RADEK, 'radek'], [DIDEM, 'didem'], [STRANGER, 'stranger']]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${name}@nest.home`])
  }
  home = (await db.query<{ id: string }>(`select id from public.households`)).rows[0].id
  for (const l of (await db.query<{ id: string; kind: string }>(`select id, kind from public.lists`)).rows) lists[l.kind] = l.id
  await set(asRadek, await add(asRadek, 'todos', 'Done long ago'), 'got = 1')
  await migrateFrom(db, COINS)
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
})

beforeEach(async () => {
  await db.exec(`delete from public.list_items; delete from public.coin_entries where reason <> 'welcome'`)
})

describe('the jar', () => {
  test('starts with 2,000 coins and nothing for the past', async () => {
    const mine = await jar()
    expect(mine.coins).toBe(2000)
    expect(mine.people).toEqual([])
    expect(mine.rates.find((r) => r.reason === 'todos.done')?.coins).toBe(10)
  })

  test('is shared by the two of us, and says who filled it', async () => {
    await set(asRadek, await add(asRadek, 'todos', 'Bins'), 'got = 1')
    await set(asDidem, await add(asRadek, 'groceries', 'Milk'), 'got = 1')
    for (const who of [asRadek, asDidem]) {
      const mine = await jar(who)
      expect(mine.coins).toBe(2011)
      expect(mine.people).toEqual(
        expect.arrayContaining([
          { person: RADEK, coins: 10, week: 10 },
          { person: DIDEM, coins: 1, week: 1 },
        ]),
      )
    }
  })

  test('another household sees only its own', async () => {
    await set(asRadek, await add(asRadek, 'todos', 'Bins'), 'got = 1')
    expect((await jar(asStranger)).coins).toBe(2000)
    expect((await asStranger(() => db.query(`select 1 from public.coin_entries`))).rows).toHaveLength(1)
  })

  test('nobody can write coins, change the rates or call earn()', async () => {
    const tries = [
      `insert into public.coin_entries (household_id, reason, source, coins) values ('${home}', 'todos.done', 'x', 999)`,
      `update public.coin_entries set coins = 9999 where true`,
      `delete from public.coin_entries where true`,
      `update public.coin_rates set coins = 99 where true`,
      `select public.earn('${home}', '${RADEK}', 'todos.done', 'x')`,
    ]
    for (const sql of tries) await expect(asRadek(() => db.query(sql))).rejects.toThrow(/permission denied/)
    await expect(as(null, null, () => db.query(`select public.coin_jar()`))).rejects.toThrow(/permission denied/)
  })
})

describe('paying once', () => {
  test('unticking takes nothing back and ticking again pays nothing', async () => {
    const id = await add(asRadek, 'todos', 'Bins')
    await set(asRadek, id, 'got = 1')
    await set(asRadek, id, 'got = 0')
    await set(asDidem, id, 'got = 1')
    expect(await entries()).toEqual([{ person: RADEK, reason: 'todos.done', coins: 10 }])
  })

  test('an item we need three of pays when the last one is found', async () => {
    const id = await add(asRadek, 'groceries', 'Milk', { quantity: 3 })
    await set(asRadek, id, 'got = 2')
    expect(await entries()).toEqual([])
    await set(asRadek, id, 'got = 3')
    expect(await entries()).toEqual([{ person: RADEK, reason: 'groceries.found', coins: 1 }])
  })

  test('a shopping trip pays once a day per list, and only when something was found', async () => {
    const finish = () => asDidem(() => db.query(`select public.finish_shopping($1)`, [lists.groceries]))
    await add(asRadek, 'groceries', 'Never found')
    await finish()
    expect(await entries()).toEqual([])
    for (const name of ['Bread', 'Eggs']) {
      await set(asDidem, await add(asRadek, 'groceries', name), 'got = 1')
      await finish()
    }
    expect((await entries()).filter((e) => e.reason === 'groceries.trip')).toEqual([
      { person: DIDEM, reason: 'groceries.trip', coins: 10 },
    ])
  })

  test('a repeating chore pays for each day it was due, not for moving it', async () => {
    const id = await add(asRadek, 'todos', 'Vacuum', { due_on: '2027-01-04', repeat_every: 1, repeat_unit: 'week' })
    await set(asRadek, id, `due_on = '2027-01-05'`)
    expect(await entries()).toEqual([])
    await set(asRadek, id, `due_on = '2027-01-12', last_done_at = '2027-01-05T10:00Z'`)
    expect(await entries()).toHaveLength(1)
    // Undo, then done again: still the same day's chore.
    await set(asRadek, id, `due_on = '2027-01-05', last_done_at = null`)
    await set(asRadek, id, `due_on = '2027-01-12', last_done_at = '2027-01-05T10:05Z'`)
    expect(await entries()).toHaveLength(1)
    await set(asDidem, id, `due_on = '2027-01-19', last_done_at = '2027-01-12T10:00Z'`)
    expect((await entries()).map((e) => e.person)).toEqual([RADEK, DIDEM])
  })

  test('50 a day for each person in one module, and other modules go on', async () => {
    for (let i = 0; i < 6; i++) await set(asRadek, await add(asRadek, 'todos', `Job ${i}`), 'got = 1')
    await set(asDidem, await add(asRadek, 'todos', 'Her job'), 'got = 1')
    await add(asRadek, 'temu', 'Hooks')
    expect((await jar()).people).toEqual(
      expect.arrayContaining([
        { person: RADEK, coins: 53, week: 53 },
        { person: DIDEM, coins: 10, week: 10 },
      ]),
    )
  })
})

describe('wishes and surprises', () => {
  test('adding and buying for the home, Temu and gifts for others pay', async () => {
    const id = await add(asRadek, 'wishes', 'New lamp')
    await set(asDidem, id, 'got = 1')
    expect(await entries()).toEqual([
      { person: RADEK, reason: 'wishlists.added', coins: 3 },
      { person: DIDEM, reason: 'wishlists.got', coins: 5 },
    ])
  })

  test('a surprise stays out of the jar until it is given, and Undo hides it again', async () => {
    const wish = await add(asDidem, 'wishes', 'Earrings', { wish_for: DIDEM })
    const secret = await add(asRadek, 'wishes', 'Weekend away', { wish_for: DIDEM, secret_from: DIDEM })
    await db.exec(`delete from public.coin_entries where reason = 'wishlists.added' and person = '${DIDEM}'`)
    for (const item of [wish, secret]) {
      await asRadek(() => db.query(`insert into public.wish_claims (item_id) values ($1)`, [item]))
      await asRadek(() => db.query(`update public.wish_claims set state = 'bought' where item_id = $1`, [item]))
    }
    expect(await entries()).toEqual([])

    await asRadek(() => db.query(`select public.give_wish($1)`, [secret]))
    expect(await entries()).toEqual([{ person: RADEK, reason: 'wishlists.given', coins: 25 }])
    await asRadek(() => db.query(`select public.ungive_wish($1)`, [secret]))
    expect(await entries()).toEqual([])
  })
})

describe('recipes and games', () => {
  test('a recipe pays when it is written, and once a day when it is cooked', async () => {
    const { rows } = await asDidem(() =>
      db.query<{ id: string }>(`insert into public.recipes (title) values ('Borek') returning id`),
    )
    for (const who of [asDidem, asRadek]) {
      await who(() => db.query(`insert into public.recipe_cooked (recipe_id) values ($1)`, [rows[0].id]))
    }
    expect(await entries()).toEqual([
      { person: DIDEM, reason: 'recipes.added', coins: 20 },
      { person: DIDEM, reason: 'recipes.cooked', coins: 15 },
    ])
  })

  test('a guessed Doodle pays both of us, a missed one nobody', async () => {
    for (const [day, state] of [['2026-12-01', 'won'], ['2026-12-02', 'missed']]) {
      await db.query(
        `insert into public.game_rounds (household_id, game, day, drawer, state) values ($1, 'doodle', $2, $3, 'guessing')`,
        [home, day, RADEK],
      )
      await db.query(`update public.game_rounds set state = $1 where day = $2 and game = 'doodle'`, [state, day])
    }
    expect((await entries()).map((e) => [e.person, e.coins]).sort()).toEqual([[RADEK, 5], [DIDEM, 5]])
  })

  test('every seventh day of a streak pays us together', async () => {
    await db.query(
      `insert into public.doodle_streaks (household_id, current, best, settled_through) values ($1, 6, 6, '2026-12-06')`,
      [home],
    )
    const streak = (n: number, day: string) =>
      db.query(`update public.doodle_streaks set current = $1, settled_through = $2 where household_id = $3`, [n, day, home])
    await streak(7, '2026-12-07')
    await streak(8, '2026-12-08')
    await streak(0, '2026-12-09')
    await streak(7, '2026-12-16')
    expect(await entries()).toEqual([
      { person: null, reason: 'games.streak', coins: 20 },
      { person: null, reason: 'games.streak', coins: 20 },
    ])
  })

  test('finding the champion pays the finder, first try or later', async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.game_rounds (household_id, game, day, state) values ($1, 'champ', '2026-12-01', 'open') returning id`,
      [home],
    )
    const play = (player: string, solved: boolean) =>
      db.query(
        `insert into public.champ_plays (round_id, household_id, player, guesses, solved_at) values ($1, $2, $3, 1, ${solved ? 'now()' : 'null'})`,
        [rows[0].id, home, player],
      )
    await play(RADEK, true)
    await play(DIDEM, false)
    expect(await entries()).toEqual([{ person: RADEK, reason: 'games.champ', coins: 3 }])
    await db.query(`update public.champ_plays set solved_at = now() where player = $1`, [DIDEM])
    expect(await entries()).toHaveLength(2)
  })
})
