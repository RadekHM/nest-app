// @vitest-environment node
//
// Checks the Temu and Gifts lists: every household gets them (old ones
// too), the same Temu item can't be wanted twice, each list keeps its own
// fields, gifts can only be for our own occasions, and strangers see none.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const MIGRATION = '20261202100000_temu_gifts.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let temu: string
let gifts: string
let wishes: string
let christmas: string
let theirChristmas: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

const listOf = async (household: string, kind: string) =>
  (await db.query<{ id: string }>(`select id from public.lists where household_id = $1 and kind = $2`, [household, kind])).rows[0]?.id

async function add(who: Who, list: string, name: string, extra: Record<string, unknown> = {}): Promise<string> {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const vals = [list, name, ...Object.values(extra)]
  const { rows } = await who(() =>
    db.query<{ id: string }>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      vals,
    ),
  )
  return rows[0].id
}

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db, MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  await migrateFrom(db, MIGRATION)
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  const elsewhere = (await db.query<{ id: string }>(`select id from public.households where name = 'Elsewhere'`)).rows[0].id
  temu = await listOf(home, 'temu')
  gifts = await listOf(home, 'gifts')
  wishes = await listOf(home, 'wishes')
  christmas = (await db.query<{ id: string }>(`select id from public.occasions where household_id = $1 and kind = 'christmas'`, [home]))
    .rows[0].id
  theirChristmas = (
    await db.query<{ id: string }>(`select id from public.occasions where household_id = $1 and kind = 'christmas'`, [elsewhere])
  ).rows[0].id
})

describe('the lists', () => {
  test('households from before get a Temu and a Gifts list, once', async () => {
    const { rows } = await db.query<{ name: string; kind: string; n: number }>(
      `select h.name, l.kind, count(*)::int as n from public.lists l join public.households h on h.id = l.household_id
       where l.kind in ('temu', 'gifts') group by h.name, l.kind order by h.name, l.kind`,
    )
    expect(rows).toEqual([
      { name: 'Elsewhere', kind: 'gifts', n: 1 },
      { name: 'Elsewhere', kind: 'temu', n: 1 },
      { name: 'Nest', kind: 'gifts', n: 1 },
      { name: 'Nest', kind: 'temu', n: 1 },
    ])
  })

  test('a new household gets all five lists', async () => {
    const fresh = await db.query<{ id: string }>(`insert into public.households (name) values ('New') returning id`)
    const { rows } = await db.query<{ kind: string }>(`select kind from public.lists where household_id = $1 order by kind`, [
      fresh.rows[0].id,
    ])
    expect(rows.map((r) => r.kind)).toEqual(['gifts', 'groceries', 'temu', 'todos', 'wishes'])
  })
})

describe('Temu', () => {
  test('either of us adds, and we both see it', async () => {
    await add(asDidem, temu, 'Phone stand', { temu_id: '601099512345678', price: 49, currency: 'NOK' })
    const { rows } = await asRadek(() =>
      db.query<{ name: string; added_by: string }>(`select name, added_by from public.list_items where list_id = $1`, [temu]),
    )
    expect(rows).toEqual([{ name: 'Phone stand', added_by: DIDEM }])
  })

  test('the same item twice is refused while it is still wanted', async () => {
    await expect(add(asRadek, temu, 'Phone stand again', { temu_id: '601099512345678' })).rejects.toThrow(/list_items_temu_open_idx/)
  })

  test('once bought, it can be wanted again', async () => {
    await asRadek(() => db.query(`update public.list_items set got = 1 where list_id = $1 and temu_id = '601099512345678'`, [temu]))
    await add(asRadek, temu, 'Phone stand', { temu_id: '601099512345678' })
    const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.list_items where temu_id = '601099512345678'`)
    expect(rows[0].n).toBe(2)
  })

  test('items without a number are fine; numbers are digits, codes are like PG1401549', async () => {
    await add(asRadek, temu, 'Something from a short link', { link: 'https://temu.to/k/abc' })
    await add(asRadek, temu, 'Shoe bag', { temu_id: 'PG1401549' })
    await expect(add(asDidem, temu, 'Shoe bag again', { temu_id: 'PG1401549' })).rejects.toThrow(/list_items_temu_open_idx/)
    for (const bad of ['abc123', 'pg1401549', 'PGX1401549', 'P1401549']) {
      await expect(add(asRadek, temu, 'Bad', { temu_id: bad })).rejects.toThrow(/check/)
    }
  })

  test('nothing secret, and no gift fields', async () => {
    await expect(add(asRadek, temu, 'Hidden', { wish_for: DIDEM, secret_from: DIDEM })).rejects.toThrow(/Nothing is secret/)
    await expect(add(asRadek, temu, 'For Mum', { gift_for: 'Mum' })).rejects.toThrow(/Only gifts/)
  })

  test('a Temu number only on the Temu list', async () => {
    await expect(add(asRadek, wishes, 'Lamp', { temu_id: '601099500000001' })).rejects.toThrow(/Only Temu items/)
  })
})

describe('Gifts', () => {
  test('a gift says who it is for, tidied', async () => {
    const id = await add(asRadek, gifts, 'Scarf', { gift_for: '  Mum   and Dad ', occasion_id: christmas, price: 300, currency: 'NOK' })
    const { rows } = await asDidem(() =>
      db.query<{ gift_for: string; occasion_id: string }>(`select gift_for, occasion_id from public.list_items where id = $1`, [id]),
    )
    expect(rows[0]).toEqual({ gift_for: 'Mum and Dad', occasion_id: christmas })
  })

  test('who it is for and the occasion can be changed', async () => {
    const id = await add(asDidem, gifts, 'Book', { gift_for: 'Ole' })
    await asRadek(() => db.query(`update public.list_items set gift_for = 'Ayse', occasion_id = $2 where id = $1`, [id, christmas]))
    const { rows } = await db.query<{ gift_for: string }>(`select gift_for from public.list_items where id = $1`, [id])
    expect(rows[0].gift_for).toBe('Ayse')
  })

  test('not for another household’s occasion', async () => {
    await expect(add(asRadek, gifts, 'Mug', { gift_for: 'Mum', occasion_id: theirChristmas })).rejects.toThrow(/No such occasion/)
  })

  test('removing the occasion keeps the gift', async () => {
    const day = (
      await asRadek(() =>
        db.query<{ id: string }>(`insert into public.occasions (name, month, day) values ('Mum''s birthday', 3, 14) returning id`),
      )
    ).rows[0].id
    const id = await add(asRadek, gifts, 'Flowers', { gift_for: 'Mum', occasion_id: day })
    await asRadek(() => db.query(`delete from public.occasions where id = $1`, [day]))
    const { rows } = await db.query<{ occasion_id: string | null }>(`select occasion_id from public.list_items where id = $1`, [id])
    expect(rows[0].occasion_id).toBeNull()
  })

  test('names stay short', async () => {
    await expect(add(asRadek, gifts, 'Pen', { gift_for: 'x'.repeat(41) })).rejects.toThrow(/check/)
    await expect(add(asRadek, gifts, 'Pen', { gift_for: '   ' })).rejects.toThrow(/check/)
  })
})

describe('strangers', () => {
  test('see none of our Temu items or gifts and can’t add any', async () => {
    const { rows } = await asStranger(() =>
      db.query(`select id from public.list_items where list_id in ($1, $2)`, [temu, gifts]),
    )
    expect(rows).toHaveLength(0)
    await expect(add(asStranger, gifts, 'Sneaky', { gift_for: 'Mum' })).rejects.toThrow()
  })
})
