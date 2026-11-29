// @vitest-environment node
//
// Who can turn notifications on, and where the sender may send them.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate } from './standin'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const RADEK_PHONE = '10000000-0000-0000-0000-00000000000a'
const RADEK_PC = '10000000-0000-0000-0000-00000000000c'
const DIDEM_PHONE = '10000000-0000-0000-0000-00000000000b'

const KEY = 'B' + 'x'.repeat(86) // 87 characters, like a real p256dh key
const AUTH = 'a'.repeat(22)
const endpoint = (n: number) => `https://fcm.googleapis.com/fcm/send/device-${n}`

let db: PGlite
let as: ReturnType<typeof actAs>
const asRadek = <T>(fn: () => Promise<T>, session = RADEK_PHONE) => as(RADEK, session, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, DIDEM_PHONE, fn)
const save = (n: number) =>
  db.query(`select public.save_push_subscription($1, $2, $3, 'Test browser')`, [endpoint(n), KEY, AUTH])
const asSender = async <T>(fn: () => Promise<T>) => {
  await db.exec('set role service_role')
  try {
    return await fn()
  } finally {
    await db.exec('reset role')
  }
}
const targets = (users: string[]) =>
  asSender(() => db.query<{ endpoint: string; user_id: string }>(`select * from public.push_targets($1)`, [users]))

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data) values ($1, 'didem@nest.home', '{"username":"didem","display_name":"Didem"}')`,
    [DIDEM],
  )
  await db.query(`insert into auth.sessions (id, user_id) values ($1, $2), ($3, $2), ($4, $5)`, [
    RADEK_PHONE,
    RADEK,
    RADEK_PC,
    DIDEM_PHONE,
    DIDEM,
  ])
})

describe('turning notifications on', () => {
  test('you can turn them on for the device in your hand', async () => {
    await asRadek(() => save(1))
    await asRadek(() => save(2), RADEK_PC)
    await asDidem(() => save(3))
    const { rows } = await asRadek(() => db.query<{ endpoint: string; session_id: string }>(
      `select endpoint, session_id from public.push_subscriptions order by endpoint`,
    ))
    expect(rows).toEqual([
      { endpoint: endpoint(1), session_id: RADEK_PHONE },
      { endpoint: endpoint(2), session_id: RADEK_PC },
    ])
  })

  test("nobody can add or change a row by hand, or see someone else's", async () => {
    await expect(
      asDidem(() =>
        db.query(
          `insert into public.push_subscriptions (endpoint, session_id, user_id, household_id, p256dh, auth)
           select $1, $2, $3, household_id, $4, $5 from public.profiles where id = $3`,
          [endpoint(9), RADEK_PHONE, RADEK, KEY, AUTH],
        ),
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(asDidem(() => db.query(`update public.push_subscriptions set user_id = $1`, [DIDEM]))).rejects.toThrow(
      /permission denied/,
    )
    const gone = await asDidem(() => db.query(`delete from public.push_subscriptions where endpoint = $1`, [endpoint(1)]))
    expect(gone.affectedRows).toBe(0)
  })

  test('logged-out visitors cannot turn anything on', async () => {
    await expect(as(null, null, () => save(4))).rejects.toThrow(/permission denied/)
  })

  test('a browser moves to whoever turns it on next', async () => {
    await asDidem(() => save(2)) // Didem logs in on Radek's computer and turns notifications on
    const { rows } = await db.query(`select user_id, session_id from public.push_subscriptions where endpoint = $1`, [
      endpoint(2),
    ])
    expect(rows).toEqual([{ user_id: DIDEM, session_id: DIDEM_PHONE }])
    await asRadek(() => save(2), RADEK_PC)
  })

  test('you can turn your own off', async () => {
    await asRadek(() => save(5))
    const res = await asRadek(() => db.query(`delete from public.push_subscriptions where endpoint = $1`, [endpoint(5)]))
    expect(res.affectedRows).toBe(1)
  })
})

describe('where the sender sends', () => {
  test('only the sender may ask', async () => {
    await expect(asRadek(() => db.query(`select * from public.push_targets($1)`, [[RADEK]]))).rejects.toThrow(
      /permission denied/,
    )
  })

  test("each person's devices with a live login", async () => {
    const { rows } = await targets([RADEK])
    expect(rows.map((r) => r.endpoint).sort()).toEqual([endpoint(1), endpoint(2)])
  })

  test('a logged-out device gets nothing', async () => {
    await db.query(`delete from auth.sessions where id = $1`, [RADEK_PC])
    const { rows } = await targets([RADEK])
    expect(rows.map((r) => r.endpoint)).toEqual([endpoint(1)])
  })

  test('a switched-off account gets nothing', async () => {
    await db.query(`update public.profiles set disabled = true where id = $1`, [DIDEM])
    expect((await targets([DIDEM])).rows).toEqual([])
    await db.query(`update public.profiles set disabled = false where id = $1`, [DIDEM])
    expect((await targets([DIDEM])).rows).toHaveLength(1)
  })
})

describe('notification choices', () => {
  test('you set your own, per module', async () => {
    await asDidem(() => db.query(`insert into public.notification_prefs (scope, level) values ('groceries', 'off')`))
    await asDidem(() =>
      db.query(
        `insert into public.notification_prefs (scope, level) values ('groceries', 'on')
         on conflict (user_id, scope) do update set level = excluded.level, updated_at = now()`,
      ),
    )
    const { rows } = await asDidem(() => db.query(`select scope, level from public.notification_prefs`))
    expect(rows).toEqual([{ scope: 'groceries', level: 'on' }])
  })

  test("nobody sees or changes anyone else's", async () => {
    expect((await asRadek(() => db.query(`select * from public.notification_prefs`))).rows).toEqual([])
    const res = await asRadek(() => db.query(`update public.notification_prefs set level = 'off'`))
    expect(res.affectedRows).toBe(0)
    await expect(
      asRadek(() => db.query(`insert into public.notification_prefs (user_id, scope, level) values ($1, 'games', 'off')`, [DIDEM])),
    ).rejects.toThrow(/row-level security/)
  })

  test('only sensible names and levels', async () => {
    await expect(
      asRadek(() => db.query(`insert into public.notification_prefs (scope, level) values ('Bad Scope!', 'on')`)),
    ).rejects.toThrow(/check/)
    await expect(
      asRadek(() => db.query(`insert into public.notification_prefs (scope, level) values ('games', 'loud')`)),
    ).rejects.toThrow(/check/)
  })
})
