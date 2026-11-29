// @vitest-environment node
//
// Runs the real migrations in an in-memory Postgres (PGlite) with a small
// stand-in for Supabase's `auth` schema, then checks the row-level security
// rules as each kind of user would hit them.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'
import { BIRDS } from '../../src/lib/birds'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const RADEK_PHONE = '10000000-0000-0000-0000-00000000000a'
const DIDEM_PHONE = '10000000-0000-0000-0000-00000000000b'

let db: PGlite
let as: ReturnType<typeof actAs>

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, RADEK_PHONE, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, DIDEM_PHONE, fn)

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  // Radek is created first (in the dashboard), Didem later by the admin function.
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'didem@nest.home', '{"username":"didem","display_name":"Didem"}')`,
    [DIDEM],
  )
  await db.query(`insert into auth.sessions (id, user_id, user_agent) values ($1, $2, 'iPhone'), ($3, $4, 'Android')`, [
    RADEK_PHONE,
    RADEK,
    DIDEM_PHONE,
    DIDEM,
  ])
})

describe('new users', () => {
  test('the first user creates the household and becomes admin', async () => {
    const { rows } = await db.query<{ username: string; role: string; display_name: string }>(
      `select username, role, display_name from public.profiles order by username`,
    )
    expect(rows).toEqual([
      { username: 'didem', role: 'member', display_name: 'Didem' },
      { username: 'radek', role: 'admin', display_name: 'Radek' },
    ])
    const households = await db.query(`select name, currency from public.households`)
    expect(households.rows).toEqual([{ name: 'Nest', currency: 'NOK' }])
  })

  test('the household starts with every module switched off', async () => {
    const { rows } = await db.query<{ module_key: string; enabled: boolean }>(
      `select module_key, enabled from public.household_modules order by sort_order`,
    )
    expect(rows.map((r) => r.module_key)).toEqual(['groceries', 'recipes', 'todos', 'wishlists', 'finances', 'games'])
    expect(rows.every((r) => !r.enabled)).toBe(true)
  })
})

describe('profiles', () => {
  test('logged-out visitors cannot read anything', async () => {
    await expect(as(null, null, () => db.query(`select * from public.profiles`))).rejects.toThrow(/permission denied/)
  })

  test('logged-out visitors cannot call the policy helpers', async () => {
    await expect(as(null, null, () => db.query(`select public.is_admin()`))).rejects.toThrow(/permission denied/)
    await expect(as(null, null, () => db.query(`select public.my_household()`))).rejects.toThrow(/permission denied/)
  })

  test('members see everyone in the household', async () => {
    const { rows } = await asDidem(() => db.query(`select username from public.profiles`))
    expect(rows).toHaveLength(2)
  })

  test('you can rename yourself and pick an avatar', async () => {
    await asDidem(() => db.query(`update public.profiles set display_name = 'Didi', avatar = 'robin' where id = $1`, [DIDEM]))
    const { rows } = await db.query(`select display_name, avatar from public.profiles where id = $1`, [DIDEM])
    expect(rows).toEqual([{ display_name: 'Didi', avatar: 'robin' }])
  })

  test('every bird in the app is allowed, and nothing else', async () => {
    for (const bird of BIRDS) {
      await asDidem(() => db.query(`update public.profiles set avatar = $2 where id = $1`, [DIDEM, bird]))
    }
    await expect(
      asDidem(() => db.query(`update public.profiles set avatar = 'dragon' where id = $1`, [DIDEM])),
    ).rejects.toThrow(/profiles_avatar_check/)
  })

  test("you cannot change someone else's profile", async () => {
    await asDidem(() => db.query(`update public.profiles set display_name = 'Nope' where id = $1`, [RADEK]))
    const { rows } = await db.query<{ display_name: string }>(`select display_name from public.profiles where id = $1`, [RADEK])
    expect(rows[0].display_name).toBe('Radek')
  })

  test('you cannot make yourself admin', async () => {
    await expect(asDidem(() => db.query(`update public.profiles set role = 'admin' where id = $1`, [DIDEM]))).rejects.toThrow(
      /permission denied/,
    )
  })

  test('you cannot switch your own account back on', async () => {
    await expect(asDidem(() => db.query(`update public.profiles set disabled = false where id = $1`, [DIDEM]))).rejects.toThrow(
      /permission denied/,
    )
  })

  test('accounts start switched on', async () => {
    const { rows } = await asDidem(() => db.query<{ disabled: boolean }>(`select disabled from public.profiles`))
    expect(rows.every((r) => r.disabled === false)).toBe(true)
  })

  test('only two pinned modules fit in the bottom bar', async () => {
    await expect(
      asDidem(() =>
        db.query(`update public.profiles set pinned_modules = array['groceries','todos','finances'] where id = $1`, [DIDEM]),
      ),
    ).rejects.toThrow(/check constraint/)
  })
})

describe('module switches', () => {
  test('members cannot switch modules', async () => {
    const res = await asDidem(() =>
      db.query(`update public.household_modules set enabled = true where module_key = 'groceries'`),
    )
    expect(res.affectedRows).toBe(0)
  })

  test('members still see the switches', async () => {
    const { rows } = await asDidem(() => db.query(`select module_key from public.household_modules`))
    expect(rows).toHaveLength(6)
  })

  test('members cannot add or remove modules', async () => {
    const hh = (await db.query<{ id: string }>(`select id from public.households`)).rows[0].id
    await expect(
      asDidem(() => db.query(`insert into public.household_modules (household_id, module_key) values ($1, 'sneaky')`, [hh])),
    ).rejects.toThrow(/row-level security/)
    const res = await asDidem(() => db.query(`delete from public.household_modules`))
    expect(res.affectedRows).toBe(0)
  })

  test('the admin can', async () => {
    const res = await asRadek(() =>
      db.query(`update public.household_modules set enabled = true where module_key = 'groceries'`),
    )
    expect(res.affectedRows).toBe(1)
  })
})

describe('household name', () => {
  test('members cannot rename the nest', async () => {
    const res = await asDidem(() => db.query(`update public.households set name = 'Sneaky'`))
    expect(res.affectedRows).toBe(0)
  })

  test('the admin can, but only the name and currency', async () => {
    const res = await asRadek(() => db.query(`update public.households set name = 'Treetop'`))
    expect(res.affectedRows).toBe(1)
    await expect(asRadek(() => db.query(`update public.households set created_at = now()`))).rejects.toThrow(/permission denied/)
    await db.query(`update public.households set name = 'Nest'`)
  })
})

describe('devices', () => {
  test('you can name only the session you are using', async () => {
    const hh = (await db.query<{ id: string }>(`select id from public.households`)).rows[0].id
    await expect(
      asDidem(() =>
        db.query(`insert into public.devices (session_id, user_id, household_id, name) values ($1, $2, $3, 'Sneaky')`, [
          RADEK_PHONE,
          DIDEM,
          hh,
        ]),
      ),
    ).rejects.toThrow(/row-level security/)

    await asDidem(() =>
      db.query(`insert into public.devices (session_id, user_id, household_id, name) values ($1, $2, $3, 'Didem''s phone')`, [
        DIDEM_PHONE,
        DIDEM,
        hh,
      ]),
    )
    const { rows } = await db.query(`select name from public.devices`)
    expect(rows).toEqual([{ name: "Didem's phone" }])
  })

  test('members list their own devices, the admin lists all', async () => {
    const mine = await asDidem(() => db.query<{ name: string | null; is_current: boolean }>(`select * from public.list_devices()`))
    expect(mine.rows).toHaveLength(1)
    expect(mine.rows[0]).toMatchObject({ name: "Didem's phone", is_current: true })

    const all = await asRadek(() => db.query(`select * from public.list_devices()`))
    expect(all.rows).toHaveLength(2)
  })

  test("members cannot log out someone else's device", async () => {
    await expect(asDidem(() => db.query(`select public.end_session($1)`, [RADEK_PHONE]))).rejects.toThrow(/not allowed/)
  })

  test('the admin can log a device out, which removes its session', async () => {
    await asRadek(() => db.query(`select public.end_session($1)`, [DIDEM_PHONE]))
    const sessions = await db.query(`select id from auth.sessions where id = $1`, [DIDEM_PHONE])
    expect(sessions.rows).toHaveLength(0)
    const devices = await db.query(`select * from public.devices`)
    expect(devices.rows).toHaveLength(0)
  })

  test('only the admin can log someone out everywhere', async () => {
    await expect(asDidem(() => db.query(`select public.end_user_sessions($1)`, [RADEK]))).rejects.toThrow(/not allowed/)
  })
})
