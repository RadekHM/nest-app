// @vitest-environment node
//
// Checks the shop and the furniture against the real migrations: coins are
// spent once, nothing that isn't ours can be used, and every thing in the
// price list has a drawing in the app.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { THINGS } from '../../src/room/catalog'
import { FREE } from '../../src/room/living'
import { GROUNDS, WALLS } from '../../src/room/papers'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>

interface Thing {
  item: string
  x: number
  y: number
  colours: string[]
  out: boolean
  paid: number
}
interface Living {
  wall: string
  wall_colour: string | null
  ground: string
  ground_colour: string | null
  things: Thing[]
  shop: { item: string; price: number }[]
}

const ask = async <T>(who: string, sql: string, args: unknown[] = []) =>
  (await as(who, null, () => db.query<{ r: T }>(`select ${sql} as r`, args))).rows[0].r
const room = (who = RADEK) => ask<Living>(who, 'public.living_room()')
const coins = async (who = RADEK) => (await ask<{ coins: number }>(who, 'public.coin_jar()')).coins
const buy = (item: string, who = RADEK, x = 100, y = 500) => ask<string>(who, 'public.buy_thing($1, $2, $3)', [item, x, y])
const giveBack = (item: string, who = RADEK) => ask(who, 'public.return_thing($1)', [item])
const place = (item: string, x: number, y: number, colours: string[] = [], out = true, who = RADEK) =>
  ask(who, 'public.place_thing($1, $2, $3, $4, $5)', [item, x, y, colours, out])
const paper = (item: string, colour: string | null = null) => ask(RADEK, 'public.paper_room($1, $2)', [item, colour])
const today = (day: string) =>
  db.exec(`create or replace function public.nest_today() returns date language sql stable as $$ select date '${day}' $$`)

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  for (const [id, name] of [[RADEK, 'radek'], [DIDEM, 'didem'], [STRANGER, 'stranger']]) {
    await db.query(`insert into auth.users (id, email) values ($1, $2)`, [id, `${name}@nest.home`])
  }
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
})

beforeEach(async () => {
  await db.exec(`delete from public.room_things; delete from public.rooms; delete from public.coin_entries where reason <> 'welcome'`)
  await today('2027-06-10')
})

describe('the shop', () => {
  test('a new room has nothing bought and the plain walls and floor', async () => {
    expect(await room()).toMatchObject({ wall: 'plain', wall_colour: null, ground: 'planks', ground_colour: null, things: [] })
  })

  test('the starting coins buy one basic thing from every shelf', async () => {
    for (const item of ['stripes', 'carpet', 'plant', 'floor_lamp', 'chalkboard']) expect(await buy(item)).toBe('bought')
    expect(await coins()).toBe(2000 - 80 - 100 - 60 - 120 - 140)
  })

  test('buying puts it in the room for both of us, and the second phone pays nothing', async () => {
    expect(await buy('armchair', RADEK, 120, 480)).toBe('bought')
    expect(await buy('armchair', DIDEM)).toBe('ours')
    expect(await coins(DIDEM)).toBe(1780)
    expect((await room(DIDEM)).things).toEqual([{ item: 'armchair', x: 120, y: 480, colours: [], out: true, paid: 220, picture: null }])
  })

  test('the jar never goes below zero', async () => {
    await buy('fireplace')
    expect(await buy('piano')).toBe('bought')
    expect(await buy('aquarium')).toBe('not_enough')
    expect(await coins()).toBe(300)
  })

  test('giving back returns what was paid, once, and counts as nobody’s earning', async () => {
    await buy('fireplace')
    await db.exec(`update public.shop_items set price = 1500 where key = 'fireplace'`)
    await giveBack('fireplace', DIDEM)
    await giveBack('fireplace')
    await db.exec(`update public.shop_items set price = 1000 where key = 'fireplace'`)
    expect(await coins()).toBe(2000)
    expect((await room()).things).toEqual([])
    expect((await ask<{ people: unknown[] }>(RADEK, 'public.coin_jar()')).people).toEqual([])
    expect(await buy('fireplace')).toBe('bought')
  })

  test('seasonal things are sold in their months and stay ours after', async () => {
    const sold = async () => (await room()).shop.some((s) => s.item === 'winter_tree')
    expect(await sold()).toBe(false)
    expect(await buy('winter_tree')).toBe('not_for_sale')
    await today('2027-12-03')
    expect(await sold()).toBe(true)
    expect(await buy('winter_tree')).toBe('bought')
    await today('2028-03-01')
    await place('winter_tree', 300, 470)
    expect((await room()).things).toHaveLength(1)
  })

  test('free things and made-up things are not for sale', async () => {
    expect(await buy('sofa')).toBe('not_for_sale')
    expect(await buy('castle')).toBe('not_for_sale')
  })
})

describe('decorating', () => {
  test('free things can be moved, painted and put away', async () => {
    await place('sofa', 210, 470, ['#aabbcc'])
    await place('sofa', 220, 480, ['#aabbcc', '#112233'], false)
    expect((await room()).things).toEqual([
      { item: 'sofa', x: 220, y: 480, colours: ['#aabbcc', '#112233'], out: false, paid: 0, picture: null },
    ])
  })

  test('another look takes the place of the first, and back', async () => {
    const out = async () => (await room()).things.filter((t) => t.out).map((t) => t.item)
    await place('pinboard', 300, 250)
    await buy('chalkboard')
    expect(await out()).toEqual(['chalkboard'])
    await place('pinboard', 300, 250)
    expect(await out()).toEqual(['pinboard'])
  })

  test('wallpaper goes up when bought, takes a colour, and comes down when given back', async () => {
    await buy('leaves')
    await paper('leaves', '#f1d2c5')
    await paper('planks', '#94664a')
    expect(await room()).toMatchObject({ wall: 'leaves', wall_colour: '#f1d2c5', ground: 'planks', ground_colour: '#94664a' })
    await giveBack('leaves')
    expect(await room()).toMatchObject({ wall: 'plain', wall_colour: null, ground_colour: '#94664a' })
  })

  test('nothing that isn’t ours, no odd colours and no odd places', async () => {
    await expect(place('piano', 200, 500)).rejects.toThrow('not ours')
    await expect(paper('bricks')).rejects.toThrow('not ours')
    await expect(paper('sofa')).rejects.toThrow('not ours')
    await expect(place('sofa', 200, 500, ['url(#x)'])).rejects.toThrow('not a colour')
    await expect(place('sofa', 900, 500)).rejects.toThrow(/check constraint/)
    await expect(paper('plain', 'red')).rejects.toThrow(/check constraint/)
  })

  test('another household sees and changes only its own', async () => {
    await buy('armchair')
    expect((await room(STRANGER)).things).toEqual([])
    await expect(place('armchair', 1, 1, [], true, STRANGER)).rejects.toThrow('not ours')
    await giveBack('armchair', STRANGER)
    expect((await room()).things).toHaveLength(1)
    expect((await as(STRANGER, null, () => db.query(`select 1 from public.room_things`))).rows).toEqual([])
  })

  test('the tables can only be changed through the functions', async () => {
    for (const sql of [
      `update public.shop_items set price = 0 where true`,
      `insert into public.room_things (household_id, item) select household_id, 'piano' from public.profiles limit 1`,
      `update public.rooms set wall = 'bricks' where true`,
      `select public.clear_spot(gen_random_uuid(), 'tv')`,
    ]) {
      await expect(as(RADEK, null, () => db.query(sql))).rejects.toThrow(/permission denied/)
    }
    await expect(as(null, null, () => db.query(`select public.living_room()`))).rejects.toThrow(/permission denied/)
  })
})

describe('doodles in a frame', () => {
  const round = async (state: string, household = 'h.id', day = '2026-12-01') =>
    (
      await db.query<{ id: string }>(
        `with r as (
           insert into public.game_rounds (household_id, game, day, drawer, state)
           select ${household}, 'doodle', $1::date, p.id, $2 from public.households h join public.profiles p on p.household_id = h.id
           where p.id = $3 returning id, household_id
         ), d as (
           insert into public.doodle_drawings (round_id, household_id, strokes) select id, household_id, '[]' from r
         ) select id from r`,
        [day, state, RADEK],
      )
    ).rows[0].id
  const hang = (item: string, id: string, who = RADEK) => ask(who, 'public.hang_picture($1, $2)', [item, id])

  beforeEach(() => void db.query(`delete from public.game_rounds where game = 'doodle'`))

  test('a finished drawing hangs in our frame, and a games reset empties it', async () => {
    const won = await round('won')
    await buy('doodle_frame')
    await hang('doodle_frame', won, DIDEM)
    const frame = async () => (await room()).things.find((t) => t.item === 'doodle_frame') as Thing & { picture: string | null }
    expect((await frame()).picture).toBe(won)
    await place('doodle_frame', 90, 300)
    expect((await frame()).picture).toBe(won)
    await db.query('delete from public.game_rounds where id = $1', [won])
    expect((await frame()).picture).toBeNull()
  })

  test('not in something else, not someone else’s, and not before the round is over', async () => {
    const won = await round('won')
    const today = await round('guessing', 'h.id', '2026-12-02')
    await buy('doodle_frame')
    await buy('cactus')
    await expect(hang('cactus', won)).rejects.toThrow(/not ours/)
    await expect(hang('doodle_gold', won)).rejects.toThrow(/not ours/)
    await expect(hang('doodle_frame', today)).rejects.toThrow(/no such drawing/)
    await expect(hang('doodle_frame', won, STRANGER)).rejects.toThrow(/no such drawing/)
  })
})

describe('a fresh start', () => {
  const preview = (who = RADEK) => ask<{ things: number; paid: number; coins: number }>(who, 'public.living_reset_preview()')
  const reset = (all: boolean, who = RADEK) => ask(who, 'public.living_reset($1)', [all])

  test('emptying the room gives back what everything cost', async () => {
    const before = await coins()
    await buy('hearts')
    await buy('cactus')
    await place('sofa', 100, 500, ['#112233'])
    expect(await preview()).toEqual({ things: 2, paid: 170, coins: before - 170 })
    await reset(false)
    expect(await coins()).toBe(before)
    expect(await room()).toMatchObject({ wall: 'plain', things: [] })
    await reset(false)
    expect(await coins()).toBe(before)
  })

  test('starting over also gives a new jar, only here', async () => {
    await buy('cactus')
    await buy('teddy', STRANGER)
    const theirs = await coins(STRANGER)
    await reset(true)
    expect(await coins()).toBe(2000)
    expect((await room()).things).toEqual([])
    expect(await coins(STRANGER)).toBe(theirs)
    expect((await room(STRANGER)).things).toHaveLength(1)
  })

  test('only for the admin', async () => {
    await expect(preview(DIDEM)).rejects.toThrow(/Only the admin/)
    await expect(reset(true, DIDEM)).rejects.toThrow(/Only the admin/)
  })
})

test('the app draws exactly what the price list has', async () => {
  const { rows } = await db.query<{ key: string; kind: string; price: number; spot: string | null; frame: boolean }>(
    'select key, kind, price, spot, frame from public.shop_items',
  )
  const inApp = [
    ...THINGS.map((t) => ({ key: t.key, kind: 'piece', free: FREE.has(t.key), spot: t.spot ?? null, frame: t.frame ?? false })),
    ...WALLS.map((w) => ({ key: w.key, kind: 'wall', free: FREE.has(w.key), spot: null, frame: false })),
    ...GROUNDS.map((g) => ({ key: g.key, kind: 'ground', free: FREE.has(g.key), spot: null, frame: false })),
  ]
  const byKey = (a: { key: string }, b: { key: string }) => (a.key < b.key ? -1 : 1)
  expect(rows.map(({ price, ...r }) => ({ ...r, free: price === 0 })).sort(byKey)).toEqual(inApp.sort(byKey))
})
