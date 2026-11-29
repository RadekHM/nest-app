// @vitest-environment node
//
// Checks the To-dos additions against the real migrations: the To-dos list
// every household gets, the new columns on list items, who a job can be for,
// and that grocery items carry on as before.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const TODOS_MIGRATION = '20261128210000_todos.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let todos: string
let groceries: string
let groceryBefore: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)

interface Job {
  id: string
  name: string
  quantity: number
  got: number
  due_on: string | null
  assigned_to: string | null
  repeat_every: number | null
  repeat_unit: string | null
  take_turns: boolean
  done_at: string | null
  done_by: string | null
  added_by: string | null
}

// Dates come back as text, so the tests compare 'YYYY-MM-DD'.
const JOB = `id, name, quantity, got, due_on::text as due_on, assigned_to, repeat_every, repeat_unit, take_turns,
  done_at, done_by, added_by`

async function add(name: string, extra: Record<string, unknown> = {}, who = asDidem): Promise<Job> {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const vals = [todos, name, ...Object.values(extra)]
  const { rows } = await who(() =>
    db.query<Job>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning ${JOB}`,
      vals,
    ),
  )
  return rows[0]
}

const job = async (id: string) =>
  (await db.query<Job>(`select ${JOB} from public.list_items where id = $1`, [id])).rows[0] as Job | undefined

const listOf = async (household: string, kind: string) =>
  (await db.query<{ id: string }>(`select id from public.lists where household_id = $1 and kind = $2`, [household, kind]))
    .rows[0].id

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  // Start from the app as it is live today, with something on the grocery
  // list, then upgrade.
  await migrate(db, TODOS_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  groceries = await listOf(home, 'groceries')
  groceryBefore = (
    await asDidem(() =>
      db.query<{ id: string }>(
        `insert into public.list_items (list_id, name, quantity, section) values ($1, 'Milk', 2, 'dairy') returning id`,
        [groceries],
      ),
    )
  ).rows[0].id
  await migrateFrom(db, TODOS_MIGRATION)
  todos = await listOf(home, 'todos')
})

describe('the To-dos list', () => {
  test('every household we already had gets one To-dos list, next to its grocery list', async () => {
    const { rows } = await db.query<{ name: string; kind: string; list: string }>(
      `select h.name, l.kind, l.name as list from public.lists l join public.households h on h.id = l.household_id
       where l.kind in ('groceries', 'todos') order by h.name, l.kind`,
    )
    expect(rows).toEqual([
      { name: 'Elsewhere', kind: 'groceries', list: 'Groceries' },
      { name: 'Elsewhere', kind: 'todos', list: 'To-dos' },
      { name: 'Nest', kind: 'groceries', list: 'Groceries' },
      { name: 'Nest', kind: 'todos', list: 'To-dos' },
    ])
  })

  test('a new household gets a To-dos list too', async () => {
    const { rows } = await db.query<{ id: string }>(`insert into public.households (name) values ('Brand new') returning id`)
    const kinds = await db.query<{ kind: string }>(`select kind from public.lists where household_id = $1 order by kind`, [
      rows[0].id,
    ])
    expect(kinds.rows.map((r) => r.kind)).toEqual(expect.arrayContaining(['groceries', 'todos']))
  })

  test('a stranger can’t see our To-dos list or its jobs', async () => {
    await add('Fix the tap', { due_on: '2026-12-04' })
    const lists = await asStranger(() => db.query<{ id: string }>(`select id from public.lists where kind = 'todos'`))
    expect(lists.rows.map((r) => r.id)).not.toContain(todos)
    const jobs = await asStranger(() => db.query(`select * from public.list_items where list_id = $1`, [todos]))
    expect(jobs.rows).toHaveLength(0)
  })
})

describe('jobs', () => {
  test('a new job is due Someday, for either of us, and doesn’t repeat', async () => {
    const shed = await add('Paint the shed')
    expect(shed).toMatchObject({
      quantity: 1,
      got: 0,
      due_on: null,
      assigned_to: null,
      repeat_every: null,
      repeat_unit: null,
      take_turns: false,
      added_by: DIDEM,
    })
  })

  test('a job can have a day and be for one of us', async () => {
    const dentist = await add('Call the dentist', { due_on: '2026-11-29', assigned_to: RADEK })
    expect(dentist).toMatchObject({ due_on: '2026-11-29', assigned_to: RADEK })
    const seen = await asRadek(() => db.query<{ name: string }>(`select name from public.list_items where assigned_to = $1`, [RADEK]))
    expect(seen.rows.map((r) => r.name)).toContain('Call the dentist')
  })

  test('ticking marks it done, and unticking brings it back', async () => {
    const tap = await add('Fix the dripping tap')
    await asRadek(() => db.query(`update public.list_items set got = 1 where id = $1`, [tap.id]))
    expect(await job(tap.id)).toMatchObject({ got: 1, done_by: RADEK })
    expect((await job(tap.id))?.done_at).not.toBeNull()
    await asRadek(() => db.query(`update public.list_items set got = 0 where id = $1`, [tap.id]))
    expect(await job(tap.id)).toMatchObject({ got: 0, done_at: null, done_by: null })
  })

  test('either of us can move a job to another day, or hand it over', async () => {
    const bins = await add('Take out the bins', { due_on: '2026-11-30', assigned_to: DIDEM })
    await asRadek(() =>
      db.query(`update public.list_items set due_on = '2026-12-01', assigned_to = $2 where id = $1`, [bins.id, RADEK]),
    )
    expect(await job(bins.id)).toMatchObject({ due_on: '2026-12-01', assigned_to: RADEK })
    await asRadek(() => db.query(`update public.list_items set assigned_to = null where id = $1`, [bins.id]))
    expect((await job(bins.id))?.assigned_to).toBeNull()
  })

  test('a job can’t be for someone outside the household', async () => {
    await expect(add('Sneaky', { assigned_to: STRANGER })).rejects.toThrow(/row-level security/)
    const shed = await add('Clean the gutters')
    await expect(
      asDidem(() => db.query(`update public.list_items set assigned_to = $2 where id = $1`, [shed.id, STRANGER])),
    ).rejects.toThrow(/row-level security/)
    expect((await job(shed.id))?.assigned_to).toBeNull()
  })

  test('a stranger can’t change or tick our jobs', async () => {
    const plants = await add('Water the plants')
    const upd = await asStranger(() => db.query(`update public.list_items set got = 1 where id = $1`, [plants.id]))
    expect(upd.affectedRows).toBe(0)
    expect((await job(plants.id))?.got).toBe(0)
  })
})

describe('repeating jobs', () => {
  test('a job can repeat every few days, weeks or months', async () => {
    const hoover = await add('Hoover', { due_on: '2026-12-05', repeat_every: 1, repeat_unit: 'week' })
    expect(hoover).toMatchObject({ repeat_every: 1, repeat_unit: 'week', take_turns: false })
    const rent = await add('Pay rent', { due_on: '2027-01-01', repeat_every: 1, repeat_unit: 'month' })
    expect(rent.repeat_unit).toBe('month')
  })

  test('how often and of what are set together, or not at all', async () => {
    await expect(add('Half a repeat', { repeat_every: 2 })).rejects.toThrow(/list_items_repeat_whole/)
    await expect(add('Other half', { repeat_unit: 'week' })).rejects.toThrow(/list_items_repeat_whole/)
    await expect(add('Every year', { repeat_every: 1, repeat_unit: 'year' })).rejects.toThrow(/check/)
    await expect(add('Too rare', { repeat_every: 53, repeat_unit: 'week' })).rejects.toThrow(/check/)
  })

  test('taking turns needs a repeat', async () => {
    await expect(add('Turns, once', { take_turns: true })).rejects.toThrow(/list_items_turns_repeat/)
  })

  test('ticking a chore that takes turns moves it on and hands it to the other person', async () => {
    const bins = await add('Bins', {
      due_on: '2026-12-02',
      assigned_to: RADEK,
      repeat_every: 2,
      repeat_unit: 'week',
      take_turns: true,
    })
    // What the app sends when Radek ticks it: the next date and the other bird.
    await asRadek(() =>
      db.query(`update public.list_items set due_on = '2026-12-16', assigned_to = $2 where id = $1`, [bins.id, DIDEM]),
    )
    expect(await job(bins.id)).toMatchObject({ due_on: '2026-12-16', assigned_to: DIDEM, got: 0, done_at: null })
  })

  test('a repeat can be switched off again', async () => {
    const plants = await add('Feed the plants', { repeat_every: 1, repeat_unit: 'month', take_turns: true })
    await asDidem(() =>
      db.query(`update public.list_items set repeat_every = null, repeat_unit = null, take_turns = false where id = $1`, [
        plants.id,
      ]),
    )
    expect(await job(plants.id)).toMatchObject({ repeat_every: null, repeat_unit: null, take_turns: false })
  })
})

describe('groceries carry on as before', () => {
  test('an item from before the upgrade is untouched', async () => {
    expect(await job(groceryBefore)).toMatchObject({
      name: 'Milk',
      quantity: 2,
      due_on: null,
      assigned_to: null,
      repeat_every: null,
      take_turns: false,
    })
  })

  test('jobs don’t turn up in grocery suggestions', async () => {
    await add('Book the car service')
    const { rows } = await db.query<{ name_key: string }>(`select name_key from public.grocery_memory`)
    expect(rows.map((r) => r.name_key)).toContain('milk')
    expect(rows.map((r) => r.name_key)).not.toContain('book the car service')
  })

  test('removing a person keeps their jobs, for either of us', async () => {
    const extra = '00000000-0000-0000-0000-00000000000d'
    await db.query(`insert into auth.users (id, email) values ($1, 'guest@nest.home')`, [extra])
    const fence = await add('Fix the fence', { assigned_to: extra })
    await db.query(`delete from public.profiles where id = $1`, [extra])
    expect(await job(fence.id)).toMatchObject({ name: 'Fix the fence', assigned_to: null })
  })
})
