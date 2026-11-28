// @vitest-environment node
//
// Checks the Groceries tables against the real migrations: who can see and
// change the list, how ticks and "Done shopping" behave, and what the app
// remembers for suggestions.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let list: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)

interface Item {
  id: string
  name: string
  quantity: number
  got: number
  section: string
  household_id: string
  added_by: string | null
  done_at: string | null
  done_by: string | null
}

async function add(name: string, extra: Record<string, unknown> = {}, who = asDidem): Promise<Item> {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const vals = [list, name, ...Object.values(extra)]
  const { rows } = await who(() =>
    db.query<Item>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
      vals,
    ),
  )
  return rows[0]
}

const item = async (id: string) =>
  (await db.query<Item>(`select * from public.list_items where id = $1`, [id])).rows[0] as Item | undefined

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  // Someone in a different household, to prove they see nothing of ours.
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  list = (await db.query<{ id: string }>(`select id from public.lists where name = 'Groceries' order by created_at limit 1`))
    .rows[0].id
})

describe('lists', () => {
  test('every household starts with one grocery list', async () => {
    const { rows } = await db.query<{ kind: string; name: string }>(
      `select kind, name from public.lists where kind = 'groceries'`,
    )
    expect(rows).toEqual([
      { kind: 'groceries', name: 'Groceries' },
      { kind: 'groceries', name: 'Groceries' },
    ])
  })

  test('you only see your own household’s list', async () => {
    const grocery = `select id from public.lists where kind = 'groceries'`
    const ours = await asDidem(() => db.query<{ id: string }>(grocery))
    expect(ours.rows).toEqual([{ id: list }])
    const theirs = await asStranger(() => db.query<{ id: string }>(grocery))
    expect(theirs.rows).toHaveLength(1)
    expect(theirs.rows[0].id).not.toBe(list)
  })

  test('lists are archived, not deleted', async () => {
    await expect(asDidem(() => db.query(`delete from public.lists where id = $1`, [list]))).rejects.toThrow(/permission denied/)
  })

  test('logged-out visitors see nothing', async () => {
    await expect(as(null, null, () => db.query(`select * from public.lists`))).rejects.toThrow(/permission denied/)
    await expect(as(null, null, () => db.query(`select * from public.list_items`))).rejects.toThrow(/permission denied/)
  })
})

describe('adding items', () => {
  test('a new item belongs to the household and to whoever added it', async () => {
    const milk = await add('Milk', { quantity: 3, section: 'dairy' })
    const hh = (await db.query<{ household_id: string }>(`select household_id from public.lists where id = $1`, [list])).rows[0]
    expect(milk).toMatchObject({ household_id: hh.household_id, added_by: DIDEM, got: 0, done_at: null })
  })

  test('both of us see it', async () => {
    const { rows } = await asRadek(() => db.query<Item>(`select name from public.list_items`))
    expect(rows.map((r) => r.name)).toContain('Milk')
  })

  test('the phone can choose the id, so an offline add is sent once only', async () => {
    const id = '20000000-0000-0000-0000-000000000001'
    await add('Bread', { id, section: 'bread' })
    await expect(add('Bread', { id, section: 'bread' })).rejects.toThrow(/duplicate key/)
    expect((await item(id))?.name).toBe('Bread')
  })

  test('a stranger cannot see or add to our list', async () => {
    const seen = await asStranger(() => db.query(`select * from public.list_items`))
    expect(seen.rows).toHaveLength(0)
    await expect(add('Sneaky', {}, asStranger)).rejects.toThrow()
  })

  test('a stranger cannot change or remove our items', async () => {
    const upd = await asStranger(() => db.query(`update public.list_items set name = 'Nope'`))
    expect(upd.affectedRows).toBe(0)
    const del = await asStranger(() => db.query(`delete from public.list_items`))
    expect(del.affectedRows).toBe(0)
  })

  test('the household id is always taken from the list', async () => {
    const elsewhere = (await db.query<{ id: string }>(`select id from public.households where name = 'Elsewhere'`)).rows[0].id
    const eggs = await add('Eggs', { household_id: elsewhere })
    expect(eggs.household_id).not.toBe(elsewhere)
  })

  test('"added by" must be someone in the household', async () => {
    await expect(add('Cheese', { added_by: STRANGER })).rejects.toThrow(/row-level security/)
  })

  test('items cannot be moved to another list', async () => {
    await expect(
      asDidem(() => db.query(`update public.list_items set list_id = gen_random_uuid() where name = 'Milk'`)),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('ticking', () => {
  test('each tick finds one more, and the last one marks it done', async () => {
    const apples = await add('Apples', { quantity: 2, section: 'fruit_veg' })
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [apples.id]))
    expect(await item(apples.id)).toMatchObject({ got: 1, done_at: null })

    await asRadek(() => db.query(`update public.list_items set got = 2 where id = $1`, [apples.id]))
    const done = await item(apples.id)
    expect(done?.done_at).not.toBeNull()
    expect(done?.done_by).toBe(RADEK)
  })

  test('an untick takes it out of the basket', async () => {
    const pears = await add('Pears', { section: 'fruit_veg' })
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [pears.id]))
    await asRadek(() => db.query(`update public.list_items set got = 0 where id = $1`, [pears.id]))
    expect(await item(pears.id)).toMatchObject({ got: 0, done_at: null, done_by: null })
  })

  test('asking for more of a found item puts it back on the list', async () => {
    const butter = await add('Butter', { section: 'dairy' })
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [butter.id]))
    await asDidem(() => db.query(`update public.list_items set quantity = 2 where id = $1`, [butter.id]))
    expect(await item(butter.id)).toMatchObject({ quantity: 2, got: 1, done_at: null })
  })

  test('you cannot find more than you need', async () => {
    const lemons = await add('Lemons', { quantity: 2 })
    await asRadek(() => db.query(`update public.list_items set got = 5 where id = $1`, [lemons.id]))
    expect((await item(lemons.id))?.got).toBe(2)
  })
})

describe('done shopping', () => {
  test('found items leave, missing ones stay, part-found ones keep the rest', async () => {
    await db.exec(`delete from public.list_items`)
    const milk = await add('Milk', { quantity: 3, section: 'dairy' })
    const bread = await add('Bread', { section: 'bread' })
    const salt = await add('Salt', { section: 'dry_goods' })
    await asRadek(() => db.query(`update public.list_items set got = 2 where id = $1`, [milk.id]))
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [bread.id]))

    await asRadek(() => db.query(`select public.finish_shopping($1)`, [list]))

    expect(await item(bread.id)).toBeUndefined()
    expect(await item(milk.id)).toMatchObject({ quantity: 1, got: 0, done_at: null })
    expect(await item(salt.id)).toMatchObject({ quantity: 1, got: 0 })
  })

  test('a stranger finishing our list changes nothing', async () => {
    const before = (await db.query(`select * from public.list_items`)).rows
    await asStranger(() => db.query(`select public.finish_shopping($1)`, [list]))
    expect((await db.query(`select * from public.list_items`)).rows).toEqual(before)
  })

  test('undo can put an item back exactly as it was, with who added it', async () => {
    const id = '20000000-0000-0000-0000-000000000002'
    await add('Coffee', { id, section: 'drinks' })
    const original = (await item(id)) as Item
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [id]))
    await asRadek(() => db.query(`select public.finish_shopping($1)`, [list]))
    expect(await item(id)).toBeUndefined()

    await asRadek(() =>
      db.query(
        `insert into public.list_items (id, list_id, name, quantity, got, section, added_by, created_at) values ($1, $2, 'Coffee', 1, 1, 'drinks', $3, $4)`,
        [id, list, DIDEM, original.created_at],
      ),
    )
    expect(await item(id)).toMatchObject({ added_by: DIDEM, got: 1 })
  })
})

describe('memory', () => {
  const memory = async (key: string) =>
    (
      await asDidem(() =>
        db.query<{ name: string; section: string; times_added: number }>(
          `select name, section, times_added from public.grocery_memory where name_key = $1`,
          [key],
        ),
      )
    ).rows[0]

  test('remembers what we add, however it is typed', async () => {
    await add('  Oat   milk ', { section: 'dairy' })
    await add('oat milk', { section: 'dairy' })
    expect(await memory('oat milk')).toMatchObject({ name: 'oat milk', section: 'dairy', times_added: 2 })
  })

  test('learns a new section when an item is moved', async () => {
    const halloumi = await add('Halloumi', { section: 'other' })
    await asDidem(() => db.query(`update public.list_items set section = 'dairy' where id = $1`, [halloumi.id]))
    expect((await memory('halloumi'))?.section).toBe('dairy')
  })

  test('an item put back by undo is not counted twice', async () => {
    expect((await memory('coffee'))?.times_added).toBe(1)
  })

  test('you can forget a suggestion, but not write memory by hand', async () => {
    await asDidem(() => db.query(`delete from public.grocery_memory where name_key = 'halloumi'`))
    expect(await memory('halloumi')).toBeUndefined()
    await expect(
      asDidem(() =>
        db.query(`insert into public.grocery_memory (household_id, name_key, name) values (public.my_household(), 'x', 'x')`),
      ),
    ).rejects.toThrow(/permission denied/)
  })

  test('a stranger sees none of our memory', async () => {
    const { rows } = await asStranger(() => db.query(`select * from public.grocery_memory`))
    expect(rows).toHaveLength(0)
  })
})

describe('live sync', () => {
  test('lists and items are sent to open phones', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
    )
    expect(rows.map((r) => r.tablename)).toEqual(expect.arrayContaining(['list_items', 'lists']))
  })
})
