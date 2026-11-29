// @vitest-environment node
//
// The daily cap on recipe imports that use Claude: 40 a day per household,
// counted only through claim_recipe_import.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string

const claim = (user: string | null, kind: string | null = 'photo') =>
  as(user, null, () => db.query<{ ok: boolean }>(`select public.claim_recipe_import($1) as ok`, [kind])).then((r) => r.rows[0].ok)

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
})

describe('the daily import cap', () => {
  test('both of you share 40 a day, and the 41st is refused', async () => {
    for (let i = 0; i < 20; i++) expect(await claim(RADEK, i % 2 ? 'link' : 'photo')).toBe(true)
    for (let i = 0; i < 20; i++) expect(await claim(DIDEM)).toBe(true)
    expect(await claim(DIDEM)).toBe(false)
    expect(await claim(RADEK, 'link')).toBe(false)
    const { rows } = await db.query<{ n: number; who: number }>(
      `select count(*)::int as n, count(distinct made_by)::int as who from public.recipe_imports where household_id = $1`,
      [home],
    )
    expect(rows[0]).toEqual({ n: 40, who: 2 })
  })

  test('another household has its own 40', async () => {
    expect(await claim(STRANGER)).toBe(true)
  })

  test('imports older than a day no longer count, and old ones are cleared away', async () => {
    await db.query(`update public.recipe_imports set created_at = now() - interval '2 days' where household_id = $1`, [home])
    await db.query(
      `insert into public.recipe_imports (household_id, kind, created_at) values ($1, 'photo', now() - interval '8 days')`,
      [home],
    )
    expect(await claim(DIDEM)).toBe(true)
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.recipe_imports where created_at < now() - interval '7 days'`,
    )
    expect(rows[0].n).toBe(0)
  })

  test('only known kinds, and only for signed-in people', async () => {
    await expect(claim(DIDEM, 'video')).rejects.toThrow(/unknown import kind/)
    await expect(claim(null)).rejects.toThrow(/permission denied/)
  })

  test('nobody reads or writes the log directly', async () => {
    await expect(as(DIDEM, null, () => db.query(`select * from public.recipe_imports`))).rejects.toThrow(/permission denied/)
    await expect(
      as(DIDEM, null, () => db.query(`insert into public.recipe_imports (household_id, kind) values ($1, 'photo')`, [home])),
    ).rejects.toThrow(/permission denied/)
    await expect(as(DIDEM, null, () => db.query(`delete from public.recipe_imports`))).rejects.toThrow(/permission denied/)
  })
})
