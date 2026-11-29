// @vitest-environment node
//
// Checks the occasions for Wishes: Christmas for every household, real days
// only, our own household only, and planning a surprise for one.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const OCCASIONS_MIGRATION = '20261129110000_occasions.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let wishes: string
let bag: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

async function addOccasion(who: Who, values: Record<string, unknown>): Promise<string> {
  const cols = Object.keys(values)
  const { rows } = await who(() =>
    db.query<{ id: string }>(
      `insert into public.occasions (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning id`,
      Object.values(values),
    ),
  )
  return rows[0].id
}

const seen = async (who: Who) =>
  (await who(() => db.query<{ name: string }>(`select name from public.occasions order by name`))).rows.map((r) => r.name)

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db, OCCASIONS_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  wishes = (await db.query<{ id: string }>(`select id from public.lists where household_id = $1 and kind = 'wishes'`, [home])).rows[0].id
  // A claim from before the upgrade.
  bag = (
    await asDidem(() =>
      db.query<{ id: string }>(`insert into public.list_items (list_id, name, wish_for) values ($1, 'Bag', $2) returning id`, [wishes, DIDEM]),
    )
  ).rows[0].id
  await asRadek(() => db.query(`insert into public.wish_claims (item_id) values ($1)`, [bag]))
  await migrateFrom(db, OCCASIONS_MIGRATION)
})

describe('occasions', () => {
  test('every household starts with Christmas Eve', async () => {
    const { rows } = await db.query<{ household: string; month: number; day: number }>(
      `select h.name as household, o.month, o.day from public.occasions o join public.households h on h.id = o.household_id
       where o.kind = 'christmas' order by h.name`,
    )
    expect(rows).toEqual([
      { household: 'Elsewhere', month: 12, day: 24 },
      { household: 'Nest', month: 12, day: 24 },
    ])
    const fresh = await db.query<{ id: string }>(`insert into public.households (name) values ('New') returning id`)
    const count = await db.query<{ n: number }>(`select count(*)::int as n from public.occasions where household_id = $1`, [fresh.rows[0].id])
    expect(count.rows[0].n).toBe(1)
  })

  test('a birthday is one person’s, and we both see it', async () => {
    await addOccasion(asRadek, { name: "Didem's birthday", kind: 'birthday', for_person: DIDEM, month: 3, day: 14 })
    expect(await seen(asDidem)).toContain("Didem's birthday")
    expect(await seen(asRadek)).toContain("Didem's birthday")
  })

  test('only real days, 29 February included', async () => {
    await expect(addOccasion(asRadek, { name: 'Nope', month: 4, day: 31 })).rejects.toThrow(/occasions_real_day/)
    await expect(addOccasion(asRadek, { name: 'Nope', month: 13, day: 1 })).rejects.toThrow(/check/)
    await addOccasion(asRadek, { name: 'Leap day', month: 2, day: 29 })
  })

  test('strangers see none of ours and can’t add any for us', async () => {
    expect(await seen(asStranger)).toEqual(['Christmas'])
    await expect(addOccasion(asStranger, { name: 'Sneaky', month: 1, day: 1, household_id: home })).rejects.toThrow(/row-level security/)
    await expect(addOccasion(asStranger, { name: 'Sneaky', month: 1, day: 1, for_person: RADEK })).rejects.toThrow(/row-level security/)
  })

  test('either of us can change or remove one', async () => {
    const id = await addOccasion(asDidem, { name: 'Our anniversary', kind: 'anniversary', month: 6, day: 1 })
    await asRadek(() => db.query(`update public.occasions set day = 2 where id = $1`, [id]))
    expect((await db.query<{ day: number }>(`select day from public.occasions where id = $1`, [id])).rows[0].day).toBe(2)
    await asRadek(() => db.query(`delete from public.occasions where id = $1`, [id]))
    expect(await seen(asDidem)).not.toContain('Our anniversary')
  })
})

describe('planning a surprise for an occasion', () => {
  test('a claim made before the upgrade has no occasion and carries on', async () => {
    const { rows } = await db.query<{ occasion_id: string | null; state: string }>(
      `select occasion_id, state from public.wish_claims where item_id = $1`,
      [bag],
    )
    expect(rows[0]).toEqual({ occasion_id: null, state: 'claimed' })
  })

  test('the claimer can plan it for one of our occasions', async () => {
    const birthday = await addOccasion(asRadek, { name: 'Birthday', kind: 'birthday', for_person: DIDEM, month: 5, day: 5 })
    await asRadek(() => db.query(`update public.wish_claims set occasion_id = $2 where item_id = $1`, [bag, birthday]))
    const { rows } = await db.query<{ occasion_id: string }>(`select occasion_id from public.wish_claims where item_id = $1`, [bag])
    expect(rows[0].occasion_id).toBe(birthday)
  })

  test('not for another household’s occasion', async () => {
    const theirs = (
      await db.query<{ id: string }>(
        `select o.id from public.occasions o join public.households h on h.id = o.household_id where h.name = 'Elsewhere'`,
      )
    ).rows[0].id
    await expect(asRadek(() => db.query(`update public.wish_claims set occasion_id = $2 where item_id = $1`, [bag, theirs]))).rejects.toThrow(
      /No such occasion/,
    )
  })

  test('she still can’t see the claim, occasion or not', async () => {
    const { rows } = await asDidem(() => db.query(`select * from public.wish_claims where item_id = $1`, [bag]))
    expect(rows).toHaveLength(0)
  })

  test('removing an occasion keeps the surprise', async () => {
    const id = await addOccasion(asRadek, { name: 'Gone', month: 7, day: 7 })
    await asRadek(() => db.query(`update public.wish_claims set occasion_id = $2 where item_id = $1`, [bag, id]))
    await asRadek(() => db.query(`delete from public.occasions where id = $1`, [id]))
    const { rows } = await db.query<{ occasion_id: string | null }>(`select occasion_id from public.wish_claims where item_id = $1`, [bag])
    expect(rows[0].occasion_id).toBeNull()
  })
})
