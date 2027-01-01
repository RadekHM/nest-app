// @vitest-environment node
//
// Checks Daily Champ against the real migrations: today's champion stays
// hidden until you've found it, the tiles compare traits the way we agreed,
// each guess counts once, the hints open on time, and the duel and the
// dashboard pick the right winner on every kind of day. Since 2027-01-01:
// 15 guesses a day, hints at 4, 8 and 10, twelve tiles to pick from
// before the day's first guess.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const CHAMP_MIGRATION = '20261129170000_daily_champ.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

// A few champions from the seeded roster, by Riot's key.
const AHRI = 103
const ZED = 238
const LUX = 99
const GAREN = 86
const JINX = 222
const SONA = 37
const KAISA = 145
const LOCKE = 805
const ZAAHEN = 904
const ROSTER = 173

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

interface Side {
  player: string
  started: boolean
  solved: boolean
  out?: boolean
  guesses?: number
  seconds?: number
  hints?: string[]
}

interface Outcome {
  result: 'playing' | 'won' | 'draw' | 'nobody' | 'solo' | 'skipped'
  winner?: string
}

interface Today {
  round_id: string
  day: string
  state: string
  dd_version?: string
  me: Side
  others: Side[]
  hints: Record<string, string>
  hint_names?: Record<string, string>
  max_guesses: number
  tiles?: string[]
  outcome: Outcome
  champion?: { key: number; name: string; title: string; dd_id: string }
  yesterday?: { day: string; champion: { key: number; name: string }; outcome: Outcome; sides: Side[] }
}

interface Tile {
  trait: string
  value: unknown
  match: 'exact' | 'partial' | 'none'
  arrow?: 'earlier' | 'later' | 'higher' | 'lower'
}

interface GuessResult {
  guess_id: string
  correct: boolean
  result: { key: number; name: string; tiles: Tile[] }
  guesses: number
  solved: boolean
  out?: boolean
  seconds?: number
  champion?: { key: number; name: string }
}

interface PlayerStats {
  player: string
  wins: number
  played: number
  solved: number
  average_guesses: number | null
  perfect: number
  fastest_seconds: number | null
  longest_streak: number
  current_streak: number
}

let dayNumber = 0
const uuid = () => crypto.randomUUID()

async function setToday(day: string) {
  await db.exec(
    `create or replace function public.nest_today() returns date language sql stable set search_path = '' as $$ select '${day}'::date $$`,
  )
}

async function nextDay(skip = 0): Promise<string> {
  dayNumber += 1 + skip
  const d = new Date(Date.UTC(2026, 11, 1) + dayNumber * 86400000).toISOString().slice(0, 10)
  await setToday(d)
  return d
}

const rpc = async <T>(who: Who, sql: string, params: unknown[] = []) =>
  (await who(() => db.query<{ r: T }>(`select ${sql} as r`, params))).rows[0].r

const today = (who: Who) => rpc<Today>(who, 'public.champ_today()')
const guess = (who: Who, round: string, key: number, id = uuid()) =>
  rpc<GuessResult>(who, 'public.champ_guess($1, $2, $3)', [round, id, key])
const hint = (who: Who, round: string, which: string) => rpc<string>(who, 'public.champ_hint($1, $2)', [round, which])
const stats = async (period = 'all') => {
  const s = await rpc<{ days: number; draws: number; players: PlayerStats[] }>(asRadek, 'public.champ_stats($1)', [period])
  const of = (id: string) => s.players.find((p) => p.player === id)!
  return { ...s, radek: of(RADEK), didem: of(DIDEM) }
}

/** A new day whose champion is the one we choose. */
async function dayWith(key: number) {
  await nextDay()
  const t = await today(asRadek)
  await db.query(`update public.champ_answers set champ_key = $2 where round_id = $1`, [t.round_id, key])
  return t.round_id
}

/** Wrong guesses that aren't the answer, from the roster. */
async function wrongKeys(answer: number, n: number) {
  const { rows } = await db.query<{ key: number }>(
    `select key from public.champions where ready and key <> $1 order by key limit $2`,
    [answer, n],
  )
  return rows.map((r) => r.key)
}

/** Plays a round: `n` guesses, the last one right unless `solve` is false. */
async function playOut(who: Who, round: string, answer: number, n: number, solve = true) {
  const wrong = await wrongKeys(answer, solve ? n - 1 : n)
  for (const k of wrong) await guess(who, round, k)
  if (solve) return guess(who, round, answer)
}

/** Sets a player's clock for a round, in seconds from their start. */
async function clock(round: string, player: string, seconds: number) {
  await db.query(
    `update public.champ_plays set started_at = now() - interval '1 hour',
       solved_at = now() - interval '1 hour' + make_interval(secs => $3)
     where round_id = $1 and player = $2`,
    [round, player, seconds],
  )
}

const outcomeOf = async (round: string) =>
  (await db.query<{ r: Outcome }>(`select public.champ_outcome($1) as r`, [round])).rows[0].r

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db, CHAMP_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  await migrateFrom(db, CHAMP_MIGRATION)
})

describe('the roster', () => {
  test('every seeded champion is complete, ready, and keeps its name out of the lore', async () => {
    const { rows } = await db.query<{
      name: string
      lore: string[]
      ready: boolean
      damage: string | null
      regions: string[]
      abilities: string[]
      difficulty: number | null
      skins: number | null
      ult_cooldown: number | null
      weapons: string[]
      size: string | null
      mobility: string[]
      age: string | null
    }>(
      `select name, lore, ready, damage, regions, abilities, difficulty, skins, ult_cooldown, weapons, size, mobility, age
       from public.champions`,
    )
    expect(rows.length).toBe(ROSTER)
    for (const c of rows) {
      expect(c.ready).toBe(true)
      expect(c.damage).not.toBeNull()
      expect(c.lore).toHaveLength(3)
      for (const fact of c.lore) expect(fact.toLowerCase()).not.toContain(c.name.toLowerCase())
      expect(c.regions.length, c.name).toBeGreaterThan(0)
      expect(c.abilities.length, c.name).toBeGreaterThan(0)
      expect(c.difficulty, c.name).toBeGreaterThanOrEqual(1)
      expect(c.skins, c.name).toBeGreaterThanOrEqual(1)
      expect(c.ult_cooldown, c.name).not.toBeNull()
      expect(c.weapons.length, c.name).toBeGreaterThan(0)
      expect(c.size, c.name).not.toBeNull()
      expect(c.mobility.length, c.name).toBeGreaterThan(0)
      expect(c.age, c.name).not.toBeNull()
    }
  })

  test('Locke and Zaahen, the champions the sync missed, are in', async () => {
    const { rows } = await db.query<{ key: number; name: string; title: string; ready: boolean; ultimate: string }>(
      `select key, name, title, ready, ultimate from public.champions where key in ($1, $2) order by key`,
      [LOCKE, ZAAHEN],
    )
    expect(rows).toEqual([
      { key: LOCKE, name: 'Locke', title: 'the Ashen Exorcist', ready: true, ultimate: 'Purgatory' },
      { key: ZAAHEN, name: 'Zaahen', title: 'The Unsundered', ready: true, ultimate: 'Grim Deliverance' },
    ])
  })

  test('no hint gives the champion away: not the lore, the abilities or the ultimate', async () => {
    const { rows } = await db.query<{ name: string; said: string }>(
      `select c.name, s as said
       from public.champions c, unnest(c.lore || c.abilities || coalesce(c.ultimate, '')) s
       where s <> '' and public.champ_spoils(c.name, c.title, s)`,
    )
    expect(rows).toEqual([])
    const spoils = async (name: string, title: string, said: string) =>
      (await db.query<{ r: boolean }>(`select public.champ_spoils($1, $2, $3) as r`, [name, title, said])).rows[0].r
    expect(await spoils('Kassadin', 'the Void Walker', 'Walks into the Void')).toBe(true)
    expect(await spoils('Miss Fortune', 'the Bounty Hunter', 'Fortune favours her')).toBe(true)
    expect(await spoils('Garen', 'The Might of Demacia', 'Demacian Justice')).toBe(true)
    expect(await spoils('Ahri', 'the Nine-Tailed Fox', 'Spirit Rush')).toBe(false)
  })

  test('no lore fact repeats a word from its champion\'s title', async () => {
    const { rows } = await db.query<{ name: string; fact: string }>(
      `select c.name, f as fact
       from public.champions c, unnest(c.lore) f, regexp_split_to_table(lower(c.title), '[^a-z]+') w
       where length(w) >= 4 and lower(f) ~ ('\\m' || left(w, 5))`,
    )
    expect(rows).toEqual([])
  })

  test('anyone signed in reads the roster, nobody writes to it', async () => {
    const seen = await asDidem(() => db.query(`select key from public.champions`))
    expect(seen.rows.length).toBe(ROSTER)
    await expect(asRadek(() => db.query(`update public.champions set name = 'X' where key = $1`, [AHRI]))).rejects.toThrow()
    await expect(asRadek(() => db.query(`delete from public.champions where key = $1`, [AHRI]))).rejects.toThrow()
  })
})

describe('the day', () => {
  test('both of us get the same round, made once', async () => {
    await nextDay()
    const a = await today(asRadek)
    const b = await today(asDidem)
    expect(a.round_id).toBe(b.round_id)
    expect(a.state).toBe('open')
    const { rows } = await db.query(`select 1 from public.game_rounds where household_id = $1 and game = 'champ' and day = $2`, [
      home,
      a.day,
    ])
    expect(rows).toHaveLength(1)
    expect(a.me).toMatchObject({ started: false, solved: false })
    expect(a.others).toEqual([{ player: DIDEM, started: false, solved: false }])
  })

  test("today's champion can't be read while we're guessing", async () => {
    const round = await dayWith(AHRI)
    const t = await today(asDidem)
    expect(t.champion).toBeUndefined()
    for (const who of [asRadek, asDidem]) {
      const answers = await who(() => db.query(`select * from public.champ_answers where round_id = $1`, [round]))
      expect(answers.rows).toHaveLength(0)
    }
    await expect(
      asRadek(() =>
        db.query(`insert into public.champ_plays (round_id, household_id, player, solved_at) values ($1, $2, $3, now())`, [
          round,
          home,
          RADEK,
        ]),
      ),
    ).rejects.toThrow()
    await expect(
      asRadek(() =>
        db.query(
          `insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct) values ($1, $2, $3, $4, 'Ahri', '103', true)`,
          [uuid(), round, home, RADEK],
        ),
      ),
    ).rejects.toThrow()
  })

  test('another household sees none of it', async () => {
    const t = await today(asRadek)
    const rounds = await asStranger(() => db.query(`select * from public.game_rounds where id = $1`, [t.round_id]))
    expect(rounds.rows).toHaveLength(0)
    await expect(guess(asStranger, t.round_id, AHRI)).rejects.toThrow(/No such round/)
  })

  test('a switched-off game says so', async () => {
    await db.query(`update public.game_switches set enabled = false where household_id = $1 and game = 'champ'`, [home])
    await expect(today(asDidem)).rejects.toThrow(/switched off/)
    await db.query(`update public.game_switches set enabled = true where household_id = $1 and game = 'champ'`, [home])
  })
})

describe('guessing', () => {
  test('the tiles: green for the same, orange for some in common, red for nothing', async () => {
    const round = await dayWith(AHRI)
    const zed = await guess(asRadek, round, ZED)
    expect(zed.correct).toBe(false)
    const tile = (r: GuessResult, t: string) => r.result.tiles.find((x) => x.trait === t)!
    expect(zed.result.name).toBe('Zed')
    expect(tile(zed, 'positions').match).toBe('partial')
    expect(tile(zed, 'classes').match).toBe('partial')
    expect(tile(zed, 'damage')).toMatchObject({ value: 'AD', match: 'none' })
    expect(tile(zed, 'species').match).toBe('none')
    expect(tile(zed, 'ranges').match).toBe('none')
    expect(tile(zed, 'resources').match).toBe('none')
    expect(tile(zed, 'gender').match).toBe('none')
    expect(tile(zed, 'release_year')).toMatchObject({ value: 2012, match: 'none', arrow: 'earlier' })
    // The extra tiles: Region, numbers with an arrow to the answer, lists,
    // and scales with an arrow too.
    expect(tile(zed, 'regions')).toMatchObject({ value: ['Ionia'], match: 'exact' })
    expect(tile(zed, 'difficulty')).toMatchObject({ value: 7, match: 'none', arrow: 'lower' })
    expect(tile(zed, 'skins')).toMatchObject({ value: 14, match: 'none', arrow: 'higher' })
    expect(tile(zed, 'ult_cooldown')).toMatchObject({ value: 120, match: 'none', arrow: 'higher' })
    expect(tile(zed, 'weapons')).toMatchObject({ value: ['Blades'], match: 'none' })
    expect(tile(zed, 'size')).toMatchObject({ value: 'Human', match: 'exact' })
    expect(tile(zed, 'mobility')).toMatchObject({ value: ['Blink'], match: 'none' })
    expect(tile(zed, 'age')).toMatchObject({ value: 'Adult', match: 'exact' })
    expect(zed.result.tiles.map((t) => t.trait)).toEqual([
      'positions',
      'classes',
      'damage',
      'species',
      'ranges',
      'resources',
      'gender',
      'release_year',
      'regions',
      'difficulty',
      'skins',
      'ult_cooldown',
      'weapons',
      'size',
      'mobility',
      'age',
    ])

    const lux = await guess(asRadek, round, LUX)
    expect(tile(lux, 'ranges').match).toBe('exact')
    expect(tile(lux, 'resources').match).toBe('exact')
    expect(tile(lux, 'gender').match).toBe('exact')
    expect(tile(lux, 'damage')).toMatchObject({ value: 'AP', match: 'exact' })
    expect(tile(lux, 'release_year')).toMatchObject({ value: 2010, arrow: 'later' })
    expect(tile(lux, 'difficulty')).toMatchObject({ value: 5, match: 'exact' })
    expect(tile(lux, 'difficulty').arrow).toBeUndefined()
    expect(tile(lux, 'skins')).toMatchObject({ value: 22, match: 'exact' })
    expect(tile(lux, 'weapons').match).toBe('exact')

    // Mixed has something in common with AP.
    const kaisa = await guess(asRadek, round, KAISA)
    expect(tile(kaisa, 'damage')).toMatchObject({ value: 'Mixed', match: 'partial' })
    // Kai'Sa can dash and speed up like Ahri, and turn invisible too: some in common.
    expect(tile(kaisa, 'mobility')).toMatchObject({ value: ['Dash', 'Speed boost', 'Stealth'], match: 'partial' })

    const right = await guess(asRadek, round, AHRI)
    expect(right.correct).toBe(true)
    expect(right.result.tiles.every((t) => t.match === 'exact')).toBe(true)
    expect(right.solved).toBe(true)
    expect(right.guesses).toBe(4)
    expect(right.champion).toMatchObject({ key: AHRI, name: 'Ahri' })
  })

  test('tiles are kept as they were, even if a champion changes later', async () => {
    const round = await dayWith(AHRI)
    const first = await guess(asDidem, round, ZED)
    await db.query(`update public.champions set damage = 'AP' where key = $1`, [ZED])
    const stored = await db.query<{ result: GuessResult['result'] }>(`select result from public.game_guesses where id = $1`, [
      first.guess_id,
    ])
    expect(stored.rows[0].result.tiles.find((t) => t.trait === 'damage')!.match).toBe('none')
    await db.query(`update public.champions set damage = 'AD' where key = $1`, [ZED])
  })

  test('a retry with the same id, or the same champion twice, counts once', async () => {
    const round = await dayWith(AHRI)
    const id = uuid()
    const a = await guess(asRadek, round, ZED, id)
    const b = await guess(asRadek, round, ZED, id)
    expect(b.guess_id).toBe(a.guess_id)
    const again = await guess(asRadek, round, ZED)
    expect(again.guess_id).toBe(a.guess_id)
    expect(again.guesses).toBe(1)
    await expect(guess(asDidem, round, LUX, id)).rejects.toThrow(/guess id is taken/)
  })

  test("only ready champions can be guessed, and nothing after you've found it", async () => {
    const round = await dayWith(AHRI)
    await expect(guess(asRadek, round, 99999)).rejects.toThrow(/isn't a champion/)
    await guess(asRadek, round, AHRI)
    await expect(guess(asRadek, round, ZED)).rejects.toThrow(/already found/)
  })

  test("the other person's guesses stay hidden until you've solved it", async () => {
    const round = await dayWith(AHRI)
    await guess(asRadek, round, ZED)
    await guess(asRadek, round, AHRI)
    const before = await asDidem(() => db.query(`select * from public.game_guesses where round_id = $1`, [round]))
    expect(before.rows).toHaveLength(0)

    const t = await today(asDidem)
    expect(t.others).toEqual([{ player: RADEK, started: true, solved: true }])
    expect(t.outcome.result).toBe('playing')

    await guess(asDidem, round, AHRI)
    const after = await asDidem(() => db.query(`select * from public.game_guesses where round_id = $1`, [round]))
    expect(after.rows).toHaveLength(3)
    const done = await today(asDidem)
    expect(done.champion?.name).toBe('Ahri')
    expect(done.others[0]).toMatchObject({ player: RADEK, solved: true, guesses: 2 })
    const answers = await asDidem(() => db.query(`select champ_key from public.champ_answers where round_id = $1`, [round]))
    expect(answers.rows).toEqual([{ champ_key: AHRI }])
  })

  test('the timer runs from the first guess, on the database clock', async () => {
    const round = await dayWith(AHRI)
    await guess(asRadek, round, ZED)
    await db.query(`update public.champ_plays set started_at = now() - interval '95 seconds' where round_id = $1`, [round])
    const right = await guess(asRadek, round, AHRI)
    expect(right.seconds).toBeGreaterThanOrEqual(95)
    expect(right.seconds).toBeLessThan(100)
  })

  test("yesterday's round closes at midnight", async () => {
    const round = await dayWith(AHRI)
    await guess(asDidem, round, ZED)
    await nextDay()
    await expect(guess(asDidem, round, AHRI)).rejects.toThrow(/day is over/)
    const t = await today(asDidem)
    expect(t.yesterday?.champion.name).toBe('Ahri')
    const closed = await db.query<{ state: string }>(`select state from public.game_rounds where id = $1`, [round])
    expect(closed.rows[0].state).toBe('closed')
    // Now both can look back at it.
    const answers = await asRadek(() => db.query(`select * from public.champ_answers where round_id = $1`, [round]))
    expect(answers.rows).toHaveLength(1)
  })
})

describe('hints', () => {
  test('a lore fact after 4 guesses, an ability after 8, the ultimate after 10', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 3, false)
    await expect(hint(asRadek, round, 'lore')).rejects.toThrow(/after 4 guesses/)
    await playOut(asRadek, round, AHRI, 4, false)
    const lore = await hint(asRadek, round, 'lore')
    const ahri = (await db.query<{ lore: string[]; abilities: string[] }>(`select lore, abilities from public.champions where key = $1`, [AHRI]))
      .rows[0]
    expect(ahri.lore).toContain(lore)
    await expect(hint(asRadek, round, 'ability')).rejects.toThrow(/after 8 guesses/)
    await playOut(asRadek, round, AHRI, 9, false)
    const ability = await hint(asRadek, round, 'ability')
    expect(ahri.abilities).toContain(ability)
    await expect(hint(asRadek, round, 'ultimate')).rejects.toThrow(/after 10 guesses/)
    await playOut(asRadek, round, AHRI, 10, false)
    expect(await hint(asRadek, round, 'ultimate')).toBe('Spirit Rush')
    // The title and the first letter are gone: the title was too easy to look up.
    await expect(hint(asRadek, round, 'title')).rejects.toThrow(/No such hint/)
    await expect(hint(asRadek, round, 'letter')).rejects.toThrow(/No such hint/)
    await expect(hint(asRadek, round, 'nope')).rejects.toThrow(/No such hint/)

    const t = await today(asRadek)
    expect(t.me.hints).toEqual(['lore', 'ability', 'ultimate'])
    expect(t.hints).toEqual({ lore, ability, ultimate: 'Spirit Rush' })
    expect(t.hint_names).toBeUndefined()
    // Opening one twice records it once.
    await hint(asRadek, round, 'lore')
    expect((await today(asRadek)).me.hints).toEqual(['lore', 'ability', 'ultimate'])
  })

  test('a champion whose ultimate gives them away gets another ability instead', async () => {
    // Garen's ultimate is Demacian Justice, and he's the Might of Demacia.
    const round = await dayWith(GAREN)
    await playOut(asDidem, round, GAREN, 10, false)
    const ability = await hint(asDidem, round, 'ability')
    const ultimate = await hint(asDidem, round, 'ultimate')
    const garen = (await db.query<{ abilities: string[]; ultimate: string | null }>(`select abilities, ultimate from public.champions where key = $1`, [GAREN]))
      .rows[0]
    expect(garen.ultimate).toBeNull()
    expect(garen.abilities).toContain(ultimate)
    expect(ultimate).not.toBe(ability)
    expect((await today(asDidem)).hint_names).toEqual({ ultimate: 'Another ability' })
  })
})

describe('the scale tiles', () => {
  test('Size and Age point towards the answer', async () => {
    const round = await dayWith(GAREN)
    const result = await guess(asRadek, round, 32) // Amumu: small, ancient
    const tile = (t: string) => result.result.tiles.find((x) => x.trait === t)!
    expect(tile('size')).toMatchObject({ value: 'Small', match: 'none', arrow: 'bigger' })
    expect(tile('age')).toMatchObject({ value: 'Ancient', match: 'none', arrow: 'younger' })
    expect(tile('ult_cooldown')).toMatchObject({ value: 150, arrow: 'lower' })
  })
})

describe('15 guesses a day', () => {
  test("after 15 wrong guesses you're out: the champion is shown and no more guesses count", async () => {
    const round = await dayWith(AHRI)
    const wrong = await wrongKeys(AHRI, 16)
    let last: GuessResult | undefined
    for (const k of wrong.slice(0, 14)) last = await guess(asRadek, round, k)
    expect(last).toMatchObject({ guesses: 14, solved: false })
    expect(last?.out).toBeUndefined()
    expect(last?.champion).toBeUndefined()
    // Didem can't see Radek's guesses yet.
    expect((await asDidem(() => db.query(`select * from public.game_guesses where round_id = $1`, [round]))).rows).toHaveLength(0)

    const lastId = uuid()
    last = await guess(asRadek, round, wrong[14], lastId)
    expect(last).toMatchObject({ guesses: 15, solved: false, out: true, champion: { key: AHRI, name: 'Ahri' } })
    await expect(guess(asRadek, round, wrong[15])).rejects.toThrow(/last guess/)
    await expect(guess(asRadek, round, AHRI)).rejects.toThrow(/last guess/)
    // The phone retrying the last one (same id) still gets its answer.
    const again = await guess(asRadek, round, wrong[14], lastId)
    expect(again).toMatchObject({ guess_id: lastId, guesses: 15, out: true })

    const mine = await today(asRadek)
    expect(mine.max_guesses).toBe(15)
    expect(mine.me).toMatchObject({ started: true, solved: false, out: true, guesses: 15 })
    expect(mine.champion?.name).toBe('Ahri')
    // Being out, Radek may now look at the answer and Didem's guesses.
    expect((await asRadek(() => db.query(`select champ_key from public.champ_answers where round_id = $1`, [round]))).rows).toEqual([
      { champ_key: AHRI },
    ])
    const theirs = await today(asDidem)
    expect(theirs.others).toEqual([{ player: RADEK, started: true, solved: false, out: true }])
    expect(theirs.champion).toBeUndefined()
  })

  test('when the other one is out, solving wins straight away; both out and nobody wins', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 15, false)
    expect((await outcomeOf(round)).result).toBe('playing')
    await playOut(asDidem, round, AHRI, 9)
    expect(await outcomeOf(round)).toEqual({ result: 'won', winner: DIDEM })

    const stuck = await dayWith(AHRI)
    await playOut(asRadek, stuck, AHRI, 15, false)
    await playOut(asDidem, stuck, AHRI, 14, false)
    expect((await outcomeOf(stuck)).result).toBe('playing')
    await guess(asDidem, stuck, (await wrongKeys(AHRI, 15))[14])
    expect(await outcomeOf(stuck)).toEqual({ result: 'nobody' })
  })

  test('the 15th wrong guess lets the other phone know', async () => {
    const round = await dayWith(AHRI)
    await playOut(asDidem, round, AHRI, 14, false)
    const before = (await db.query<{ finished_at: string | null }>(`select finished_at from public.game_rounds where id = $1`, [round])).rows[0]
    expect(before.finished_at).toBeNull()
    await guess(asDidem, round, (await wrongKeys(AHRI, 15))[14])
    const after = (await db.query<{ finished_at: string | null }>(`select finished_at from public.game_rounds where id = $1`, [round])).rows[0]
    expect(after.finished_at).not.toBeNull()
  })
})

describe('picking the tiles', () => {
  const choose = (who: Who, tiles: string[]) =>
    who(() =>
      db.query(
        `insert into public.champ_settings (tiles) values ($1)
         on conflict (player) do update set tiles = excluded.tiles, updated_at = now()`,
        [tiles],
      ),
    )

  test('each of us picks which tiles we see, and the day brings them along', async () => {
    await nextDay()
    expect((await today(asRadek)).tiles).toBeUndefined()
    const mine = ['positions', 'regions', 'difficulty', 'skins', 'ult_cooldown', 'weapons', 'size', 'age']
    await choose(asRadek, mine)
    expect((await today(asRadek)).tiles).toEqual(mine)
    expect((await today(asDidem)).tiles).toBeUndefined()
    await choose(asRadek, ['classes'])
    expect((await today(asRadek)).tiles).toEqual(['classes'])
  })

  test('the pick is made before the first guess of the day, then it stays until tomorrow', async () => {
    const round = await dayWith(AHRI)
    await choose(asRadek, ['regions', 'positions'])
    await guess(asRadek, round, ZED)
    await expect(choose(asRadek, ['gender'])).rejects.toThrow(/set for today/)
    expect((await today(asRadek)).tiles).toEqual(['regions', 'positions'])
    // Didem hasn't guessed yet, so hers is still open.
    await choose(asDidem, ['gender'])
    await playOut(asRadek, round, AHRI, 2)
    await expect(choose(asRadek, ['gender'])).rejects.toThrow(/set for today/)
    await nextDay()
    await choose(asRadek, ['gender'])
    expect((await today(asRadek)).tiles).toEqual(['gender'])
  })

  test("nobody sees or changes someone else's pick, and only real tiles, up to eight", async () => {
    await choose(asDidem, ['gender'])
    expect((await asRadek(() => db.query(`select * from public.champ_settings where player = $1`, [DIDEM]))).rows).toHaveLength(0)
    await asRadek(() => db.query(`update public.champ_settings set tiles = '{positions}' where player = $1`, [DIDEM]))
    expect((await db.query<{ tiles: string[] }>(`select tiles from public.champ_settings where player = $1`, [DIDEM])).rows[0].tiles).toEqual([
      'gender',
    ])
    await expect(
      asRadek(() => db.query(`insert into public.champ_settings (player, tiles) values ($1, '{gender}')`, [DIDEM])),
    ).rejects.toThrow()
    await expect(choose(asDidem, ['favourite_colour'])).rejects.toThrow()
    await expect(choose(asDidem, [])).rejects.toThrow()
    await expect(
      choose(asDidem, ['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year', 'regions']),
    ).rejects.toThrow()
    await expect(asStranger(() => db.query(`select * from public.champ_settings`))).resolves.toMatchObject({ rows: [] })
  })
})

describe('who wins the day', () => {
  test('fewer guesses wins', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 3)
    await playOut(asDidem, round, AHRI, 2)
    expect(await outcomeOf(round)).toEqual({ result: 'won', winner: DIDEM })
  })

  test('the same guesses: the quicker time wins, and the same time is a draw', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 2)
    await playOut(asDidem, round, AHRI, 2)
    await clock(round, RADEK, 40)
    await clock(round, DIDEM, 55)
    expect(await outcomeOf(round)).toEqual({ result: 'won', winner: RADEK })
    await clock(round, DIDEM, 40)
    expect(await outcomeOf(round)).toEqual({ result: 'draw' })
  })

  test('one solves and the other started but never finished: the solver wins at midnight', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 6)
    await playOut(asDidem, round, AHRI, 3, false)
    expect((await outcomeOf(round)).result).toBe('playing')
    await nextDay()
    await today(asRadek)
    expect(await outcomeOf(round)).toEqual({ result: 'won', winner: RADEK })
  })

  test('only one of us played: no winner', async () => {
    const round = await dayWith(AHRI)
    await playOut(asDidem, round, AHRI, 1)
    expect((await outcomeOf(round)).result).toBe('playing')
    await nextDay()
    await today(asRadek)
    expect(await outcomeOf(round)).toEqual({ result: 'solo' })
  })

  test('neither played: the day is skipped; both stuck: nobody wins', async () => {
    const skipped = await dayWith(AHRI)
    const stuck = await dayWith(AHRI)
    await playOut(asRadek, stuck, AHRI, 2, false)
    await playOut(asDidem, stuck, AHRI, 2, false)
    await nextDay()
    await today(asRadek)
    expect(await outcomeOf(skipped)).toEqual({ result: 'skipped' })
    expect(await outcomeOf(stuck)).toEqual({ result: 'nobody' })
  })
})

describe('the dashboard', () => {
  beforeEach(async () => {
    await db.query(`delete from public.game_rounds where game = 'champ'`)
  })

  test('wins, averages, perfect guesses, fastest solves and streaks', async () => {
    // Day 1: Didem wins in 2 (perfect). Day 2: Radek wins in 1 (perfect).
    // Day 3: Radek wins in 3. Day 4: only Didem plays. Day 5: Radek wins.
    let r = await dayWith(AHRI)
    await playOut(asRadek, r, AHRI, 4)
    await playOut(asDidem, r, AHRI, 2)
    await clock(r, RADEK, 70)
    await clock(r, DIDEM, 30)
    r = await dayWith(GAREN)
    await playOut(asRadek, r, GAREN, 1)
    await playOut(asDidem, r, GAREN, 5)
    await clock(r, RADEK, 12)
    r = await dayWith(JINX)
    await playOut(asRadek, r, JINX, 3)
    await playOut(asDidem, r, JINX, 4)
    await clock(r, RADEK, 50)
    r = await dayWith(SONA)
    await playOut(asDidem, r, SONA, 2)
    r = await dayWith(LUX)
    await playOut(asRadek, r, LUX, 2)
    await playOut(asDidem, r, LUX, 3)
    await clock(r, RADEK, 60)
    await nextDay()

    const s = await stats()
    expect(s.days).toBe(4)
    expect(s.radek).toMatchObject({ wins: 3, played: 4, solved: 4, perfect: 2, longest_streak: 3, current_streak: 3 })
    expect(s.didem).toMatchObject({ wins: 1, played: 5, solved: 5, perfect: 2, longest_streak: 1, current_streak: 0 })
    expect(s.radek.average_guesses).toBe(2.5)
    expect(s.didem.average_guesses).toBe(3.2)
    expect(s.radek.fastest_seconds).toBe(12)
  })

  test("today's round counts once both of us have finished", async () => {
    const r = await dayWith(AHRI)
    await playOut(asRadek, r, AHRI, 2)
    expect((await stats()).days).toBe(0)
    await playOut(asDidem, r, AHRI, 3)
    expect((await stats()).radek.wins).toBe(1)
  })

  test('a week is since Monday, a month since the 1st', async () => {
    // 2027-03-01 is a Monday.
    await setToday('2027-02-26')
    let t = await today(asRadek)
    await playOut(asRadek, t.round_id, (await db.query<{ k: number }>(`select champ_key k from public.champ_answers where round_id = $1`, [t.round_id])).rows[0].k, 1)
    await playOut(asDidem, t.round_id, (await db.query<{ k: number }>(`select champ_key k from public.champ_answers where round_id = $1`, [t.round_id])).rows[0].k, 2)
    await setToday('2027-03-02')
    t = await today(asRadek)
    const k = (await db.query<{ k: number }>(`select champ_key k from public.champ_answers where round_id = $1`, [t.round_id])).rows[0].k
    await playOut(asRadek, t.round_id, k, 3)
    await playOut(asDidem, t.round_id, k, 1)
    expect((await stats('all')).radek.wins).toBe(1)
    expect((await stats('week')).radek.wins).toBe(0)
    expect((await stats('month')).didem.wins).toBe(1)
    await expect(stats('year')).rejects.toThrow(/No such period/)
    dayNumber = 200
  })
})

describe('keeping the roster up to date', () => {
  test('a newer Data Dragon version adds new champions, out of the draw until they are filled in', async () => {
    const roster = [
      // Ahri's own file was read too this time: her skins and ultimate cooldown come along.
      { key: '103', id: 'Ahri', name: 'Ahri', title: 'the Nine-Tailed Fox', difficulty: 6, skins: 23, ult_cooldown: 130 },
      { key: '238', id: 'Zed', name: 'Zed', title: 'the Master of Shadows', skins: 'lots', ult_cooldown: 9999 },
      {
        key: '990',
        id: 'Newcomer',
        name: 'Newcomer',
        title: 'the Brand New',
        difficulty: 0,
        skins: 0,
        ult_cooldown: 90,
        // The ones that give the name or title away are left out.
        abilities: ['Fresh Start', 'Newcomer Rush', 'Brandish', 'Quick Wit'],
        ultimate: 'Brand New Day',
      },
    ]
    const r = await rpc<{ version: string; added: number }>(asDidem, 'public.champ_roster_sync($1, $2::jsonb)', [
      '15.24.1',
      JSON.stringify(roster),
    ])
    expect(r).toEqual({ version: '15.24.1', added: 1 })
    const fresh = await db.query(
      `select ready, title, abilities, ultimate, difficulty, skins, ult_cooldown from public.champions where key = 990`,
    )
    expect(fresh.rows[0]).toEqual({
      ready: false,
      title: 'the Brand New',
      abilities: ['Fresh Start', 'Quick Wit'],
      ultimate: null,
      difficulty: null,
      skins: 0,
      ult_cooldown: 90,
    })
    // Riot's numbers are kept up to date for champions we have; nonsense ones are left alone.
    const numbers = `select difficulty, skins, ult_cooldown, dd_checked is not null as checked from public.champions where key = $1`
    expect((await db.query(numbers, [AHRI])).rows[0]).toEqual({ difficulty: 6, skins: 23, ult_cooldown: 130, checked: true })
    expect((await db.query(numbers, [ZED])).rows[0]).toEqual({ difficulty: 7, skins: 14, ult_cooldown: 120, checked: true })
    await db.query(`update public.champions set difficulty = 5, skins = 22, ult_cooldown = 140 where key = $1`, [AHRI])
    expect((await today(asRadek)).dd_version).toBe('15.24.1')

    // Not in the draw, and not guessable yet.
    const drawn = await db.query(`select 1 from public.champ_answers where champ_key = 990`)
    expect(drawn.rows).toHaveLength(0)
    await nextDay()
    const round = (await today(asRadek)).round_id
    await expect(guess(asRadek, round, 990)).rejects.toThrow(/isn't a champion/)

    // The same or an older version changes nothing.
    const again = await rpc<{ added: number }>(asRadek, 'public.champ_roster_sync($1, $2::jsonb)', [
      '15.9.1',
      JSON.stringify([{ key: '991', id: 'Other', name: 'Other', title: '' }]),
    ])
    expect(again.added).toBe(0)
    expect((await db.query(`select 1 from public.champions where key = 991`)).rows).toHaveLength(0)
  })

  test('a wrong seeded key is corrected by the Data Dragon id, and past answers follow it', async () => {
    const round = await dayWith(SONA)
    await rpc(asRadek, 'public.champ_roster_sync($1, $2::jsonb)', [
      '15.25.1',
      JSON.stringify([{ key: '1037', id: 'Sona', name: 'Sona', title: 'Maven of the Strings' }]),
    ])
    expect((await db.query(`select 1 from public.champions where key = $1`, [SONA])).rows).toHaveLength(0)
    const moved = await db.query<{ champ_key: number }>(`select champ_key from public.champ_answers where round_id = $1`, [round])
    expect(moved.rows[0].champ_key).toBe(1037)
    await db.query(`update public.champions set key = $1 where key = 1037`, [SONA])
  })

  test('nonsense is turned away', async () => {
    await expect(
      rpc(asRadek, 'public.champ_roster_sync($1, $2::jsonb)', ['latest', '[]']),
    ).rejects.toThrow(/Data Dragon roster/)
    await expect(rpc(asStranger, 'public.champ_roster_sync($1, $2::jsonb)', ['99.1.1', '{}'])).rejects.toThrow()
  })

  test('the admin fills in a new champion and puts it in the draw', async () => {
    const traits = {
      positions: ['Mid'],
      classes: ['Mage'],
      damage: 'AP',
      species: ['Human'],
      ranges: ['Ranged'],
      resources: ['Mana'],
      gender: 'Female',
      release_year: 2026,
      lore: ['A fresh face with a lot to prove.', 'Arrived this year.', 'Nobody knows much yet.'],
      regions: ['Ionia'],
      abilities: ['Fresh Start', 'Quick Wit'],
      ultimate: 'Big Finish',
      difficulty: 4,
      weapons: ['Sword', 'Magic'],
      size: 'Small',
      mobility: ['Dash'],
      age: 'Teen',
      ready: true,
    }
    await expect(rpc(asDidem, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify(traits)])).rejects.toThrow(/Only the admin/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ready: true })]),
    ).rejects.toThrow(/champions_ready_means_complete/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, lore: ['Newcomer did it.'] })]),
    ).rejects.toThrow(/gives the name or title away/)
    // A word from the title ("the Brand New") gives it away too.
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, lore: ['A brand new mage.'] })]),
    ).rejects.toThrow(/gives the name or title away/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, ultimate: 'Brand New Day' })]),
    ).rejects.toThrow(/ability gives the name or title away/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, abilities: [] })]),
    ).rejects.toThrow(/champions_ready_means_complete/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, difficulty: 11 })]),
    ).rejects.toThrow(/champions_more_known_values/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, size: 'Enormous' })]),
    ).rejects.toThrow(/champions_more_known_values/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, weapons: [] })]),
    ).rejects.toThrow(/champions_ready_means_complete/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, damage: 'Magic' })]),
    ).rejects.toThrow(/champions_damage_known/)
    await expect(
      rpc(asRadek, 'public.champ_save($1, $2::jsonb)', [990, JSON.stringify({ ...traits, damage: null })]),
    ).rejects.toThrow(/champions_ready_means_complete/)
    const saved = await rpc<{ ready: boolean; lore: string[] }>(asRadek, 'public.champ_save($1, $2::jsonb)', [
      990,
      JSON.stringify(traits),
    ])
    expect(saved).toMatchObject({
      ready: true,
      regions: ['Ionia'],
      abilities: ['Fresh Start', 'Quick Wit'],
      ultimate: 'Big Finish',
      difficulty: 4,
      weapons: ['Sword', 'Magic'],
      size: 'Small',
      mobility: ['Dash'],
      age: 'Teen',
    })

    // Changing one thing leaves the rest alone.
    const tweaked = await rpc<{ damage: string; classes: string[] }>(asRadek, 'public.champ_save($1, $2::jsonb)', [
      990,
      JSON.stringify({ damage: 'Mixed' }),
    ])
    expect(tweaked).toMatchObject({ damage: 'Mixed', classes: ['Mage'] })
    await db.query(`delete from public.champions where key = 990`)
  })
})

describe('starting over', () => {
  test('resetting Daily Champ clears our days and keeps the roster', async () => {
    const round = await dayWith(AHRI)
    await playOut(asRadek, round, AHRI, 2)
    const preview = await rpc<{ rounds: number; guesses: number }>(asRadek, `public.games_reset_preview('champ')`)
    expect(preview.rounds).toBeGreaterThan(0)
    expect(preview.guesses).toBeGreaterThan(0)
    await rpc(asRadek, `public.games_reset('champ')`)
    expect((await db.query(`select 1 from public.game_rounds where game = 'champ'`)).rows).toHaveLength(0)
    expect((await db.query(`select 1 from public.champ_plays`)).rows).toHaveLength(0)
    expect((await db.query(`select 1 from public.champions`)).rows.length).toBe(ROSTER)
  })
})
