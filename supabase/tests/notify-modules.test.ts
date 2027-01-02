// @vitest-environment node
//
// What Groceries, Games, Wishes and Recipes put in the notification queue,
// and for whom.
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
let wishes: string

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
  (
    await atPretendTime(when, () =>
      asSender(() =>
        db.query<{ recipient: string; push_kind: string; events: { kind: string; data: Record<string, unknown> }[] }>(
          `select * from public.take_notifications($1)`,
          [oslo(when)],
        ),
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
  wishes = (await db.query<{ id: string }>(`select id from public.lists where kind = 'wishes'`)).rows[0].id
  await db.query(`update public.household_modules set enabled = true where module_key in ('groceries', 'games', 'wishlists', 'recipes')`)
})

beforeEach(async () => {
  await db.exec(`
    delete from public.notification_events;
    delete from public.notification_log;
    delete from public.notification_runs;
    delete from public.notification_hours;
    delete from public.shopping_trips;
    delete from public.list_items;
    delete from public.game_rounds;
    delete from public.occasions;
    delete from public.recipes;
    update public.household_modules set enabled = true where module_key = 'wishlists';
    update public.game_switches set enabled = true;
  `)
})

describe('Groceries', () => {
  test('things added when nobody is shopping go to the other person, joined into one push', async () => {
    await addItem(groceries, 'Milk')
    await addItem(groceries, 'Eggs')
    expect(await waiting()).toMatchObject([
      { recipient: DIDEM, actor: RADEK, kind: 'added', mode: 'bundled', data: { name: 'Milk', list: 'Groceries' } },
      { recipient: DIDEM, kind: 'added', mode: 'bundled', data: { name: 'Eggs' } },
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
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'added', mode: 'bundled' }])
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
    expect((await waiting()).map((w) => w.kind)).toEqual(['champ_result', 'champ_result'])
  })

  test('a drawing guessed before its push goes out is not sent', async () => {
    const r = await round('doodle', '2026-12-02', 'drawing', DIDEM)
    await setState(r, 'guessing', DIDEM)
    await guess(r, RADEK, 'kite', true)
    await setState(r, 'won', RADEK)
    expect(await waiting()).toMatchObject([{ recipient: DIDEM, kind: 'guessed' }])
  })

  test('"solved before you" is not sent once you have solved it too', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 4, 10)
    await onBehalfOf(DIDEM, () =>
      db.query(
        `insert into public.champ_plays (round_id, household_id, player, guesses, started_at) values ($1, $2, $3, 1, now() - interval '1 hour')`,
        [r, home, DIDEM],
      ),
    )
    await onBehalfOf(DIDEM, () =>
      db.query(`update public.champ_plays set guesses = 6, solved_at = now() where round_id = $1 and player = $2`, [r, DIDEM]),
    )
    expect((await waiting()).map((w) => w.kind)).not.toContain('champ_solved')
  })

  test('10:00 leaves out what was already done after midnight', async () => {
    await round('doodle', '2026-12-02', 'won', DIDEM)
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 5)
    await db.exec('delete from public.notification_events')
    const pushes = await take('2026-12-02 10:00')
    const lines = Object.fromEntries(pushes.map((p) => [p.recipient, p.events.find((e) => e.kind === 'today')?.data]))
    expect(lines).toEqual({ [DIDEM]: { draw: false, champ: true } })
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

  test('the reminder comes before your quiet time if that starts earlier', async () => {
    await db.query(`insert into public.notification_hours (user_id, starts, ends) values ($1, 10, 21)`, [DIDEM])
    await round('doodle', '2026-12-02', 'drawing', DIDEM)
    expect(await take('2026-12-02 20:00')).toMatchObject([{ recipient: DIDEM, events: [{ kind: 'reminder' }] }])
    expect(await take('2026-12-02 21:00')).toEqual([])
  })

  test('21:00 reminds someone even if nobody opened Doodle today', async () => {
    const pushes = await take('2026-12-02 21:00')
    expect(pushes).toHaveLength(1)
    expect(pushes[0].events[0].data).toMatchObject({ move: 'draw' })
  })

  test('who won Daily Champ goes as soon as you have both found it, once', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 10)
    await play(r, DIDEM, 5, 5)
    const results = Object.fromEntries(
      (await waiting()).filter((w) => w.kind === 'champ_result').map((w) => [w.recipient, [w.actor, w.data]]),
    )
    expect(results).toEqual({
      [RADEK]: [null, { result: 'won', mine: 3, theirs: 5, other: 'Didem' }],
      [DIDEM]: [null, { result: 'lost', mine: 5, theirs: 3, other: 'Radek' }],
    })
    await db.exec('delete from public.notification_events')
    await db.query(`update public.champ_plays set guesses = guesses where round_id = $1`, [r])
    expect(await waiting()).toEqual([])
  })

  test('running out of guesses counts as finished', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 10)
    await play(r, DIDEM, 14, null)
    expect((await waiting()).filter((w) => w.kind === 'champ_result')).toEqual([])
    await db.query(`update public.champ_plays set guesses = public.champ_max_guesses() where round_id = $1 and player = $2`, [r, DIDEM])
    expect((await waiting()).find((w) => w.recipient === DIDEM && w.kind === 'champ_result')?.data).toMatchObject({ result: 'lost' })
  })

  test('nothing about who won while one of you is still playing', async () => {
    const r = await round('champ', '2026-12-02', 'open')
    await play(r, RADEK, 3, 10)
    expect((await waiting()).map((w) => w.kind)).toEqual(['champ_solved'])
  })
})

describe('Wishes', () => {
  const wish = (name: string, who: typeof asRadek, extra: { wish_for?: string | null; secret_from?: string | null; love?: number } = {}) =>
    who(() =>
      db.query<{ id: string }>(
        `insert into public.list_items (list_id, name, quantity, wish_for, secret_from, love) values ($1, $2, 1, $3, $4, $5) returning id`,
        [wishes, name, extra.wish_for ?? null, extra.secret_from ?? null, extra.love ?? null],
      ),
    ).then((r) => r.rows[0].id)
  const day = (name: string, kind: string, forPerson: string | null, month: number, d: number) =>
    asRadek(() =>
      db.query<{ id: string }>(
        `insert into public.occasions (name, kind, for_person, month, day) values ($1, $2, $3, $4, $5) returning id`,
        [name, kind, forPerson, month, d],
      ),
    ).then((r) => r.rows[0].id)
  const claim = (item: string, who: typeof asRadek, occasion: string | null = null) =>
    who(() => db.query(`insert into public.wish_claims (item_id, occasion_id) values ($1, $2)`, [item, occasion]))

  test('a wish on your own shelf or on Ours goes to the other person', async () => {
    await wish('Bag', asDidem, { wish_for: DIDEM, love: 3 })
    await wish('Robot vacuum', asRadek)
    expect(await waiting()).toMatchObject([
      { recipient: RADEK, actor: DIDEM, kind: 'added', mode: 'bundled', data: { name: 'Bag', love: 3 } },
      { recipient: DIDEM, actor: RADEK, kind: 'ours', mode: 'bundled', data: { name: 'Robot vacuum' } },
    ])
  })

  test('a secret gift idea tells nobody', async () => {
    await wish('Necklace', asRadek, { wish_for: DIDEM, secret_from: DIDEM })
    expect(await waiting()).toEqual([])
  })

  test("the evening before someone's birthday: the others hear about their wishes and their own surprises", async () => {
    await day("Didem's birthday", 'birthday', DIDEM, 12, 3)
    const bag = await wish('Bag', asDidem, { wish_for: DIDEM, love: 3 })
    await wish('Scarf', asDidem, { wish_for: DIDEM })
    await wish('Necklace', asRadek, { wish_for: DIDEM, secret_from: DIDEM })
    await claim(bag, asRadek)
    await db.exec('delete from public.notification_events')

    const evening = await take('2026-12-02 22:00')
    expect(evening).toMatchObject([
      {
        recipient: RADEK,
        push_kind: 'at',
        events: [{ kind: 'tomorrow', data: { occasion: "Didem's birthday", people: [{ name: 'Didem', wishes: 2, must: 1 }], surprises: 1 } }],
      },
    ])
    // Not a word to Didem about her own day, and nothing at all about the necklace.
    expect(JSON.stringify(evening)).not.toContain('Necklace')

    // 09:00 is in the usual quiet time, so the greeting comes with the 10:00 push.
    expect(await take('2026-12-03 09:00')).toEqual([])
    const morning = await take('2026-12-03 10:00')
    expect(
      Object.fromEntries(morning.map((p) => [p.recipient, [p.push_kind, p.events.find((e) => e.kind === 'today' && 'occasion' in e.data)?.data]])),
    ).toEqual({
      [RADEK]: ['morning', { occasion: "Didem's birthday", occasion_kind: 'birthday', mine: false }],
      [DIDEM]: ['morning', { occasion: "Didem's birthday", occasion_kind: 'birthday', mine: true }],
    })
  })

  test('the greeting comes at 09:00 for someone whose hours start earlier', async () => {
    await day("Didem's birthday", 'birthday', DIDEM, 12, 3)
    await db.query(`insert into public.notification_hours (user_id, starts, ends) values ($1, 7, 0)`, [DIDEM])
    await take('2026-12-02 22:00')
    await db.query(`update public.notification_events set created_at = $1 where taken_at is null`, [oslo('2026-12-02 22:00')])
    await take('2026-12-03 07:00')
    expect(await take('2026-12-03 09:00')).toMatchObject([{ recipient: DIDEM, push_kind: 'at', events: [{ data: { mine: true } }] }])
  })

  test('the evening before a shared day: each hears about the other, surprises only to the giver', async () => {
    const xmas = await day('Christmas', 'christmas', null, 12, 24)
    const book = await wish('Book', asRadek, { wish_for: RADEK })
    await wish('Bag', asDidem, { wish_for: DIDEM, love: 3 })
    await claim(book, asDidem, xmas)
    await db.exec('delete from public.notification_events')

    const pushes = await take('2026-12-23 22:00')
    const byWho = Object.fromEntries(pushes.map((p) => [p.recipient, p.events.find((e) => e.kind === 'tomorrow')?.data]))
    expect(byWho).toEqual({
      [RADEK]: { occasion: 'Christmas', people: [{ name: 'Didem', wishes: 1, must: 1 }], surprises: 0 },
      [DIDEM]: { occasion: 'Christmas', people: [{ name: 'Radek', wishes: 1, must: 0 }], surprises: 1 },
    })
  })

  test('nothing about special days while Wishes is switched off', async () => {
    await day('Christmas', 'christmas', null, 12, 24)
    await db.query(`update public.household_modules set enabled = false where module_key = 'wishlists'`)
    expect(await take('2026-12-23 22:00')).toEqual([])
    expect(await waiting()).toEqual([])
  })

  test('29 February falls on the 28th in other years', async () => {
    const on = async (date: string) =>
      (await db.query<{ ok: boolean }>(`select public.occasion_falls_on(2::smallint, 29::smallint, $1::date) as ok`, [date])).rows[0].ok
    expect(await on('2027-02-28')).toBe(true)
    expect(await on('2028-02-28')).toBe(false)
    expect(await on('2028-02-29')).toBe(true)
  })
})

describe('Recipes', () => {
  const recipe = (title: string, who: typeof asRadek) =>
    who(() => db.query<{ id: string }>(`insert into public.recipes (title) values ($1) returning id`, [title])).then((r) => r.rows[0].id)

  test('a new recipe goes to the others', async () => {
    await recipe('Lahmacun', asDidem)
    expect(await waiting()).toMatchObject([{ recipient: RADEK, actor: DIDEM, kind: 'added', mode: 'bundled', data: { title: 'Lahmacun' } }])
  })

  test('a heart or a cooked meal tells the one who added the recipe, never yourself', async () => {
    const r = await recipe('Menemen', asDidem)
    await db.exec('delete from public.notification_events')
    await asDidem(() => db.query(`insert into public.recipe_hearts (recipe_id) values ($1)`, [r]))
    await asDidem(() => db.query(`insert into public.recipe_cooked (recipe_id) values ($1)`, [r]))
    expect(await waiting()).toEqual([])

    await asRadek(() => db.query(`insert into public.recipe_hearts (recipe_id) values ($1)`, [r]))
    await asRadek(() => db.query(`insert into public.recipe_cooked (recipe_id) values ($1)`, [r]))
    expect(await waiting()).toMatchObject([
      { recipient: DIDEM, actor: RADEK, kind: 'hearted', data: { title: 'Menemen' } },
      { recipient: DIDEM, actor: RADEK, kind: 'cooked', data: { title: 'Menemen' } },
    ])
  })
})
