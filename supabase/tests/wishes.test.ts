// @vitest-environment node
//
// Checks the Wishes additions against the real migrations. Most of this is
// about surprises: logged in as Didem, nothing about Radek's secret ideas or
// his claims on her wishes can be read, changed or deleted, by any route.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const WISHES_MIGRATION = '20261129100000_wishes.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let wishes: string
let todos: string
let jobBefore: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

interface Wish {
  id: string
  name: string
  got: number
  wish_for: string | null
  secret_from: string | null
  link: string | null
  image_url: string | null
  price: string | null
  currency: string | null
  love: number | null
  rank: number | null
  done_at: string | null
  done_by: string | null
  added_by: string | null
}

interface Claim {
  item_id: string
  household_id: string
  claimed_by: string
  state: string
  was_secret: boolean
  given_at: string | null
}

const WISH = `id, name, got, wish_for, secret_from, link, image_url, price::text as price, currency, love, rank,
  done_at, done_by, added_by`

async function add(who: Who, name: string, extra: Record<string, unknown> = {}): Promise<Wish> {
  const cols = ['list_id', 'name', ...Object.keys(extra)]
  const vals = [wishes, name, ...Object.values(extra)]
  const { rows } = await who(() =>
    db.query<Wish>(
      `insert into public.list_items (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning ${WISH}`,
      vals,
    ),
  )
  return rows[0]
}

/** As the database sees it, rules aside. */
const wish = async (id: string) =>
  (await db.query<Wish>(`select ${WISH} from public.list_items where id = $1`, [id])).rows[0] as Wish | undefined
const claim = async (id: string) =>
  (await db.query<Claim>(`select * from public.wish_claims where item_id = $1`, [id])).rows[0] as Claim | undefined

/** What one person can see. */
const seenWishes = async (who: Who) =>
  (await who(() => db.query<{ id: string; name: string }>(`select id, name from public.list_items where list_id = $1`, [wishes])))
    .rows
const seenClaims = async (who: Who) =>
  (await who(() => db.query<Claim>(`select * from public.wish_claims`))).rows

const claimAs = (who: Who, id: string) =>
  who(() => db.query(`insert into public.wish_claims (item_id) values ($1)`, [id]))

const listOf = async (household: string, kind: string) =>
  (await db.query<{ id: string }>(`select id from public.lists where household_id = $1 and kind = $2`, [household, kind]))
    .rows[0].id

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  // Start from the app as it is live today, with a job on the To-dos list,
  // then upgrade.
  await migrate(db, WISHES_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  todos = await listOf(home, 'todos')
  jobBefore = (
    await asDidem(() =>
      db.query<{ id: string }>(`insert into public.list_items (list_id, name, due_on) values ($1, 'Fix the tap', '2026-12-01') returning id`, [
        todos,
      ]),
    )
  ).rows[0].id
  await migrateFrom(db, WISHES_MIGRATION)
  wishes = await listOf(home, 'wishes')
})

describe('the Wishes list', () => {
  test('every household we already had gets one', async () => {
    const { rows } = await db.query<{ name: string }>(
      `select h.name from public.lists l join public.households h on h.id = l.household_id where l.kind = 'wishes' order by h.name`,
    )
    expect(rows.map((r) => r.name)).toEqual(['Elsewhere', 'Nest'])
  })

  test('a new household gets the Wishes list too', async () => {
    const { rows } = await db.query<{ id: string }>(`insert into public.households (name) values ('Brand new') returning id`)
    const kinds = await db.query<{ kind: string }>(`select kind from public.lists where household_id = $1 order by kind`, [
      rows[0].id,
    ])
    // Later lists (Temu, Gifts) come along as well; see temu-gifts.test.ts.
    expect(kinds.rows.map((r) => r.kind)).toEqual(expect.arrayContaining(['groceries', 'todos', 'wishes']))
  })

  test('a stranger can’t see our wishes', async () => {
    await add(asDidem, 'Sofa', { love: 3 })
    expect(await seenWishes(asStranger)).toHaveLength(0)
  })
})

describe('wishes', () => {
  test('a wish has a link, a price in a currency, a priority and a place in its group', async () => {
    const lamp = await add(asRadek, 'Lamp', {
      wish_for: RADEK,
      link: 'https://example.com/lamp',
      image_url: 'https://example.com/lamp.jpg',
      price: 89.9,
      currency: 'EUR',
      love: 2,
      rank: 1.5,
    })
    expect(lamp).toMatchObject({ wish_for: RADEK, price: '89.90', currency: 'EUR', love: 2, rank: 1.5, added_by: RADEK })
  })

  test('Ours wishes are for nobody in particular', async () => {
    const rug = await add(asDidem, 'Rug', { price: 2490, currency: 'NOK' })
    expect(rug.wish_for).toBeNull()
    expect((await seenWishes(asRadek)).map((w) => w.name)).toContain('Rug')
  })

  test('prices need a currency, and only NOK, EUR and USD', async () => {
    await expect(add(asDidem, 'Mystery', { price: 10 })).rejects.toThrow(/list_items_price_currency/)
    await expect(add(asDidem, 'Pounds', { price: 10, currency: 'GBP' })).rejects.toThrow(/check/)
    await expect(add(asDidem, 'Free money', { price: -1, currency: 'NOK' })).rejects.toThrow(/check/)
  })

  test('links must be web links, pictures https', async () => {
    await expect(add(asDidem, 'Bad', { link: 'javascript:alert(1)' })).rejects.toThrow(/check/)
    await expect(add(asDidem, 'Bad pic', { image_url: 'http://example.com/a.jpg' })).rejects.toThrow(/check/)
  })

  test('priority is 1 to 3', async () => {
    await expect(add(asDidem, 'Too much', { love: 4 })).rejects.toThrow(/check/)
  })

  test('you can’t put a normal wish on someone else’s shelf', async () => {
    await expect(add(asRadek, 'For Didem', { wish_for: DIDEM })).rejects.toThrow(/row-level security/)
  })

  test('a wish can’t be for someone outside the household', async () => {
    await expect(add(asStranger, 'Hm', { wish_for: RADEK })).rejects.toThrow(/row-level security/)
  })

  test('the price, priority and order can change, the shelf can’t', async () => {
    const shoes = await add(asDidem, 'Shoes', { wish_for: DIDEM, love: 1 })
    await asDidem(() => db.query(`update public.list_items set love = 3, rank = 0.5, price = 1200, currency = 'NOK' where id = $1`, [shoes.id]))
    expect(await wish(shoes.id)).toMatchObject({ love: 3, rank: 0.5, price: '1200.00' })
    await expect(asDidem(() => db.query(`update public.list_items set wish_for = null where id = $1`, [shoes.id]))).rejects.toThrow(
      /permission denied/,
    )
  })

  test('Got it ticks the wish', async () => {
    const mug = await add(asDidem, 'Mug', { wish_for: DIDEM })
    await asDidem(() => db.query(`update public.list_items set got = 1 where id = $1`, [mug.id]))
    expect(await wish(mug.id)).toMatchObject({ got: 1, done_by: DIDEM })
  })
})

describe('secret gift ideas', () => {
  test('only the one who added it can see it', async () => {
    const scarf = await add(asRadek, 'That scarf from Oslo', { wish_for: DIDEM, secret_from: DIDEM })
    expect((await seenWishes(asRadek)).map((w) => w.id)).toContain(scarf.id)
    expect((await seenWishes(asDidem)).map((w) => w.id)).not.toContain(scarf.id)
  })

  test('the person it’s for can’t change, tick or delete it', async () => {
    const book = await add(asRadek, 'Cookbook', { wish_for: DIDEM, secret_from: DIDEM, love: 2 })
    const upd = await asDidem(() => db.query(`update public.list_items set love = 3, got = 1 where id = $1`, [book.id]))
    expect(upd.affectedRows).toBe(0)
    const del = await asDidem(() => db.query(`delete from public.list_items where id = $1`, [book.id]))
    expect(del.affectedRows).toBe(0)
    expect(await wish(book.id)).toMatchObject({ love: 2, got: 0 })
  })

  test('you can’t hide something from yourself, or for someone it isn’t for', async () => {
    await expect(add(asRadek, 'Odd', { wish_for: RADEK, secret_from: RADEK })).rejects.toThrow(/row-level security/)
    await expect(add(asRadek, 'Odd 2', { secret_from: DIDEM })).rejects.toThrow(/list_items_secret_for/)
  })

  test('a secret idea is added by its author only', async () => {
    await expect(add(asRadek, 'Framed', { wish_for: DIDEM, secret_from: DIDEM, added_by: DIDEM })).rejects.toThrow(
      /row-level security/,
    )
  })

  test('the secret can’t be lifted by a plain change', async () => {
    const pen = await add(asRadek, 'Fountain pen', { wish_for: DIDEM, secret_from: DIDEM })
    await expect(asRadek(() => db.query(`update public.list_items set secret_from = null where id = $1`, [pen.id]))).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe('claims', () => {
  test('Radek can claim Didem’s wish and she never sees it', async () => {
    const bag = await add(asDidem, 'Bag', { wish_for: DIDEM })
    await claimAs(asRadek, bag.id)
    expect(await claim(bag.id)).toMatchObject({ claimed_by: RADEK, state: 'claimed', household_id: home })
    expect((await seenClaims(asRadek)).map((c) => c.item_id)).toContain(bag.id)
    expect((await seenClaims(asDidem)).map((c) => c.item_id)).not.toContain(bag.id)
    // Her wish looks exactly as before.
    expect((await seenWishes(asDidem)).map((w) => w.id)).toContain(bag.id)
  })

  test('she can’t change or remove his claim', async () => {
    const hat = await add(asDidem, 'Hat', { wish_for: DIDEM })
    await claimAs(asRadek, hat.id)
    const upd = await asDidem(() => db.query(`update public.wish_claims set state = 'bought' where item_id = $1`, [hat.id]))
    expect(upd.affectedRows).toBe(0)
    const del = await asDidem(() => db.query(`delete from public.wish_claims where item_id = $1`, [hat.id]))
    expect(del.affectedRows).toBe(0)
    expect((await claim(hat.id))?.state).toBe('claimed')
  })

  test('trying to claim her own wish says nothing about his claim', async () => {
    const gloves = await add(asDidem, 'Gloves', { wish_for: DIDEM })
    await claimAs(asRadek, gloves.id)
    // The same answer as for a wish nobody has claimed: it's your own.
    await expect(claimAs(asDidem, gloves.id)).rejects.toThrow(/your own wish/)
    const fresh = await add(asDidem, 'Socks', { wish_for: DIDEM })
    await expect(claimAs(asDidem, fresh.id)).rejects.toThrow(/your own wish/)
  })

  test('a claim on a secret idea is hidden too', async () => {
    const watch = await add(asRadek, 'Watch', { wish_for: DIDEM, secret_from: DIDEM })
    await claimAs(asRadek, watch.id)
    expect((await seenClaims(asDidem)).map((c) => c.item_id)).not.toContain(watch.id)
  })

  test('she can’t claim a secret idea she can’t see', async () => {
    const candle = await add(asRadek, 'Candle', { wish_for: DIDEM, secret_from: DIDEM })
    await expect(claimAs(asDidem, candle.id)).rejects.toThrow(/No such wish/)
  })

  test('claims on Ours are seen by both of us', async () => {
    const sofa = await add(asDidem, 'Corner sofa')
    await claimAs(asRadek, sofa.id)
    expect((await seenClaims(asDidem)).map((c) => c.item_id)).toContain(sofa.id)
  })

  test('one claim per wish', async () => {
    const tv = await add(asRadek, 'TV')
    await claimAs(asRadek, tv.id)
    await expect(claimAs(asDidem, tv.id)).rejects.toThrow(/duplicate key/)
  })

  test('claims are for yourself, and can’t skip to given', async () => {
    const vase = await add(asDidem, 'Vase', { wish_for: DIDEM })
    await expect(
      asRadek(() => db.query(`insert into public.wish_claims (item_id, claimed_by) values ($1, $2)`, [vase.id, DIDEM])),
    ).rejects.toThrow()
    await expect(
      asRadek(() => db.query(`insert into public.wish_claims (item_id, state) values ($1, 'given')`, [vase.id])),
    ).rejects.toThrow(/row-level security/)
    await claimAs(asRadek, vase.id)
    await expect(
      asRadek(() => db.query(`update public.wish_claims set state = 'given' where item_id = $1`, [vase.id])),
    ).rejects.toThrow(/row-level security/)
  })

  test('the claimer can mark it bought, and drop the claim again', async () => {
    const plant = await add(asDidem, 'Plant', { wish_for: DIDEM })
    await claimAs(asRadek, plant.id)
    await asRadek(() => db.query(`update public.wish_claims set state = 'bought' where item_id = $1`, [plant.id]))
    expect((await claim(plant.id))?.state).toBe('bought')
    await asRadek(() => db.query(`delete from public.wish_claims where item_id = $1`, [plant.id]))
    expect(await claim(plant.id)).toBeUndefined()
  })

  test('only wishes can be claimed, and only in your household', async () => {
    await expect(claimAs(asRadek, jobBefore)).rejects.toThrow(/No such wish/)
    const lamp = await add(asDidem, 'Floor lamp', { wish_for: DIDEM })
    await expect(claimAs(asStranger, lamp.id)).rejects.toThrow(/No such wish/)
    expect(await seenClaims(asStranger)).toHaveLength(0)
  })

  test('claims are never sent over live sync', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`,
    )
    expect(rows.map((r) => r.tablename)).not.toContain('wish_claims')
  })

  test('deleting a wish takes its claim with it', async () => {
    const cup = await add(asDidem, 'Cup', { wish_for: DIDEM })
    await claimAs(asRadek, cup.id)
    await asDidem(() => db.query(`delete from public.list_items where id = $1`, [cup.id]))
    expect(await claim(cup.id)).toBeUndefined()
  })
})

describe('giving', () => {
  test('giving reveals the gift: ticked, and the claim shows for her', async () => {
    const necklace = await add(asDidem, 'Necklace', { wish_for: DIDEM })
    await claimAs(asRadek, necklace.id)
    await asRadek(() => db.query(`select public.give_wish($1)`, [necklace.id]))
    expect(await wish(necklace.id)).toMatchObject({ got: 1, done_by: RADEK })
    const hers = (await seenClaims(asDidem)).find((c) => c.item_id === necklace.id)
    expect(hers).toMatchObject({ state: 'given', claimed_by: RADEK, was_secret: false })
    expect(hers?.given_at).not.toBeNull()
  })

  test('a secret idea becomes visible to her when given', async () => {
    const perfume = await add(asRadek, 'Perfume', { wish_for: DIDEM, secret_from: DIDEM })
    await claimAs(asRadek, perfume.id)
    await asRadek(() => db.query(`select public.give_wish($1)`, [perfume.id]))
    expect((await seenWishes(asDidem)).map((w) => w.id)).toContain(perfume.id)
    expect((await claim(perfume.id))?.was_secret).toBe(true)
  })

  test('Undo hides it again and puts it back to bought', async () => {
    const ring = await add(asRadek, 'Ring', { wish_for: DIDEM, secret_from: DIDEM })
    await claimAs(asRadek, ring.id)
    await asRadek(() => db.query(`select public.give_wish($1)`, [ring.id]))
    await asRadek(() => db.query(`select public.ungive_wish($1)`, [ring.id]))
    expect(await wish(ring.id)).toMatchObject({ got: 0, secret_from: DIDEM, done_at: null })
    expect(await claim(ring.id)).toMatchObject({ state: 'bought', given_at: null })
    expect((await seenWishes(asDidem)).map((w) => w.id)).not.toContain(ring.id)
  })

  test('only the claimer can give it, and a given claim is final', async () => {
    const book = await add(asDidem, 'Novel', { wish_for: DIDEM })
    await claimAs(asRadek, book.id)
    await expect(asDidem(() => db.query(`select public.give_wish($1)`, [book.id]))).rejects.toThrow(/Not your surprise/)
    await expect(asStranger(() => db.query(`select public.give_wish($1)`, [book.id]))).rejects.toThrow(/Not your surprise/)
    await asRadek(() => db.query(`select public.give_wish($1)`, [book.id]))
    await expect(asDidem(() => db.query(`select public.ungive_wish($1)`, [book.id]))).rejects.toThrow(/Not your gift/)
    const del = await asRadek(() => db.query(`delete from public.wish_claims where item_id = $1`, [book.id]))
    expect(del.affectedRows).toBe(0)
  })

  test('logged out, nothing can be given', async () => {
    await expect(as(null, null, () => db.query(`select public.give_wish(gen_random_uuid())`))).rejects.toThrow(/permission denied/)
  })
})

describe('exchange rates', () => {
  test('signed in people can read rates but not set them', async () => {
    await db.query(`insert into public.exchange_rates (currency, nok, rate_date) values ('EUR', 11.75, '2026-11-27')`)
    const { rows } = await asDidem(() => db.query<{ nok: string }>(`select nok::text as nok from public.exchange_rates`))
    expect(rows).toEqual([{ nok: '11.750000' }])
    await expect(asDidem(() => db.query(`update public.exchange_rates set nok = 1`))).rejects.toThrow(/permission denied/)
    await expect(
      asDidem(() => db.query(`insert into public.exchange_rates (currency, nok, rate_date) values ('USD', 1, '2026-11-27')`)),
    ).rejects.toThrow(/permission denied/)
    await expect(as(null, null, () => db.query(`select * from public.exchange_rates`))).rejects.toThrow(/permission denied/)
  })
})

describe('the other lists carry on as before', () => {
  test('a job from before the upgrade is untouched and still visible', async () => {
    expect(await wish(jobBefore)).toMatchObject({ name: 'Fix the tap', wish_for: null, secret_from: null, love: null })
    const seen = await asRadek(() => db.query(`select id from public.list_items where id = $1`, [jobBefore]))
    expect(seen.rows).toHaveLength(1)
  })

  test('wishes don’t turn up in grocery suggestions', async () => {
    await add(asRadek, 'Espresso machine')
    const { rows } = await db.query<{ name_key: string }>(`select name_key from public.grocery_memory`)
    expect(rows.map((r) => r.name_key)).not.toContain('espresso machine')
  })
})
