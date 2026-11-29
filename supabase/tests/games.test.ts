// @vitest-environment node
//
// Checks Games and Doodle against the real migrations. Most of this is about
// fairness: the guesser can't get at the word by any route until the round
// is over, every move goes through the game's functions, and the streak and
// its pillows count days the way we agreed.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, beforeEach, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const GAMES_MIGRATION = '20261129150000_games.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)
type Who = typeof asRadek

const STROKES = JSON.stringify([{ c: '#2f3a2f', w: 6, p: [100, 100, 400, 420, 800, 300] }])

interface Today {
  round_id: string
  day: string
  state: string
  drawer: string
  points?: number
  wrong: number
  choices?: { word: string; level: number; category: string }[]
  pick?: number
  word?: string
  level?: number
  hint?: { pattern?: string; first?: string; category?: string }
  streak: { current: number; best: number; pillows: number; won_toward_pillow: number }
}

interface GuessResult {
  guess_id: string
  correct: boolean
  state: string
  wrong: number
  points?: number
  hint?: { pattern?: string; first?: string; category?: string }
  word?: string
}

let dayNumber = 0
const uuid = () => crypto.randomUUID()

/** Moves the calendar. "Today" in the app comes from this one function. */
async function setToday(day: string) {
  await db.exec(
    `create or replace function public.nest_today() returns date language sql stable set search_path = '' as $$ select '${day}'::date $$`,
  )
}

/** A fresh day, later than any before it. */
async function nextDay(skip = 0): Promise<string> {
  dayNumber += 1 + skip
  const d = new Date(Date.UTC(2026, 11, 1) + dayNumber * 86400000).toISOString().slice(0, 10)
  await setToday(d)
  return d
}

const rpc = async <T>(who: Who, sql: string, params: unknown[] = []) =>
  (await who(() => db.query<{ r: T }>(`select ${sql} as r`, params))).rows[0].r

const today = (who: Who) => rpc<Today>(who, 'public.doodle_today()')
const pick = (who: Who, round: string, choice: number) =>
  rpc<{ word: string }>(who, 'public.doodle_pick($1, $2)', [round, choice])
const send = (who: Who, round: string, strokes = STROKES) =>
  who(() => db.query('select public.doodle_send($1, $2::jsonb)', [round, strokes]))
const guess = (who: Who, round: string, text: string, id = uuid()) =>
  rpc<GuessResult>(who, 'public.doodle_guess($1, $2, $3)', [round, id, text])

const whoIs = (id: string): Who => (id === RADEK ? asRadek : asDidem)
const otherOf = (id: string): Who => (id === RADEK ? asDidem : asRadek)

/** The word as the database knows it, rules aside. */
const secretOf = async (round: string) =>
  (await db.query<{ word: string; level: number }>(`select word, level from public.doodle_secrets where round_id = $1`, [round]))
    .rows[0]

const streak = async () =>
  (
    await db.query<{ current: number; best: number; pillows: number; won_toward_pillow: number; pillow_in_use: boolean }>(
      `select current, best, pillows, won_toward_pillow, pillow_in_use from public.doodle_streaks where household_id = $1`,
      [home],
    )
  ).rows[0]

/** Plays today's round to the end, as the drawer and the guesser it gives. */
async function play(outcome: 'won' | 'lost' | 'drawn only' | 'not drawn') {
  const t = await today(asRadek)
  if (outcome === 'not drawn') return t
  const drawer = whoIs(t.drawer)
  const guesser = otherOf(t.drawer)
  await pick(drawer, t.round_id, 1)
  await send(drawer, t.round_id)
  if (outcome === 'won') {
    await guess(guesser, t.round_id, (await secretOf(t.round_id)).word)
  } else if (outcome === 'lost') {
    for (let i = 1; i <= 10; i++) await guess(guesser, t.round_id, `zq${i}`)
  }
  return t
}

/** A day where the round is set up and sent, with a word of our choosing. */
async function sentWith(word: string, aliases: string[] = [], category = 'Kitchen', level = 2) {
  await nextDay()
  const t = await today(asRadek)
  const drawer = whoIs(t.drawer)
  await pick(drawer, t.round_id, 1)
  await db.query(`update public.doodle_secrets set word = $2, aliases = $3, category = $4, level = $5 where round_id = $1`, [
    t.round_id,
    word,
    aliases,
    category,
    level,
  ])
  await send(drawer, t.round_id)
  return { round: t.round_id, drawer, guesser: otherOf(t.drawer) }
}

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  // Start from the app as it is live today, then upgrade.
  await migrate(db, GAMES_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  await migrateFrom(db, GAMES_MIGRATION)
  await nextDay()
})

describe('switches', () => {
  test('every household gets the Games module, switched off', async () => {
    const { rows } = await db.query<{ enabled: boolean }>(
      `select enabled from public.household_modules where module_key = 'games' order by household_id`,
    )
    expect(rows).toHaveLength(2)
    expect(rows.every((r) => !r.enabled)).toBe(true)
  })

  test('every household gets a switch per game, switched on', async () => {
    const { rows } = await db.query<{ game: string; enabled: boolean }>(
      `select game, enabled from public.game_switches where household_id = $1 order by game`,
      [home],
    )
    expect(rows).toEqual([
      { game: 'champ', enabled: true },
      { game: 'doodle', enabled: true },
    ])
    const fresh = (await db.query<{ id: string }>(`insert into public.households (name) values ('New') returning id`)).rows[0].id
    const games = await db.query(`select game from public.game_switches where household_id = $1`, [fresh])
    expect(games.rows).toHaveLength(2)
  })

  test('only the admin turns games on and off', async () => {
    await asDidem(() => db.query(`update public.game_switches set enabled = false where game = 'champ'`))
    const after = await db.query<{ enabled: boolean }>(
      `select enabled from public.game_switches where household_id = $1 and game = 'champ'`,
      [home],
    )
    expect(after.rows[0].enabled).toBe(true)
    await expect(asDidem(() => db.query(`insert into public.game_switches (household_id, game) values ($1, 'doodle')`, [home]))).rejects.toThrow(
      /permission denied/,
    )
  })

  test('a game that is switched off can’t be played', async () => {
    await asRadek(() => db.query(`update public.game_switches set enabled = false where game = 'doodle'`))
    await expect(today(asDidem)).rejects.toThrow(/switched off/)
    await asRadek(() => db.query(`update public.game_switches set enabled = true where game = 'doodle'`))
  })

  test('a stranger doesn’t see our switches', async () => {
    const seen = await asStranger(() => db.query<{ household_id: string }>(`select household_id from public.game_switches`))
    expect(seen.rows.every((r) => r.household_id !== home)).toBe(true)
  })
})

describe('a day of Doodle', () => {
  let t: Today

  beforeAll(async () => {
    await nextDay()
    t = await today(asRadek)
  })

  test('the first look makes the day’s round, and everyone after gets the same one', async () => {
    const again = await today(asDidem)
    expect(again.round_id).toBe(t.round_id)
    const { rows } = await db.query(`select id from public.game_rounds where household_id = $1 and day = $2`, [home, t.day])
    expect(rows).toHaveLength(1)
  })

  test('two rounds on one day are impossible, even when both phones ask at once', async () => {
    await expect(
      db.query(`insert into public.game_rounds (household_id, game, day, state) values ($1, 'doodle', $2, 'drawing')`, [home, t.day]),
    ).rejects.toThrow(/game_rounds_one_a_day/)
  })

  test('the drawer gets three words, easy, medium and hard', async () => {
    const mine = await today(whoIs(t.drawer))
    expect(mine.state).toBe('drawing')
    expect(mine.choices?.map((c) => c.level)).toEqual([1, 2, 3])
    expect(mine.word).toBeUndefined()
  })

  test('the guesser gets no words at all', async () => {
    const theirs = await today(otherOf(t.drawer))
    expect(theirs.choices).toBeUndefined()
    expect(theirs.word).toBeUndefined()
    expect(theirs.drawer).toBe(t.drawer)
  })

  test('the guesser can’t read the secret, and a stranger can’t either', async () => {
    const seen = await otherOf(t.drawer)(() => db.query(`select * from public.doodle_secrets`))
    expect(seen.rows).toHaveLength(0)
    const stranger = await asStranger(() => db.query(`select * from public.doodle_secrets`))
    expect(stranger.rows).toHaveLength(0)
    const drawer = await whoIs(t.drawer)(() => db.query(`select * from public.doodle_secrets`))
    expect(drawer.rows).toHaveLength(1)
  })

  test('nobody writes to the game tables directly', async () => {
    for (const who of [asRadek, asDidem]) {
      await expect(who(() => db.query(`update public.game_rounds set state = 'won' where id = $1`, [t.round_id]))).rejects.toThrow(
        /permission denied/,
      )
      await expect(
        who(() =>
          db.query(
            `insert into public.game_guesses (id, round_id, household_id, player, guess, norm, correct) values ($1, $2, $3, $4, 'x', 'x', true)`,
            [uuid(), t.round_id, home, RADEK],
          ),
        ),
      ).rejects.toThrow(/permission denied/)
      await expect(who(() => db.query(`update public.doodle_secrets set word = 'cat'`))).rejects.toThrow(/permission denied/)
      await expect(who(() => db.query(`update public.doodle_streaks set current = 99`))).rejects.toThrow(/permission denied/)
    }
  })

  test('only the drawer picks and sends', async () => {
    const guesser = otherOf(t.drawer)
    await expect(pick(guesser, t.round_id, 0)).rejects.toThrow(/Not your turn/)
    await expect(send(guesser, t.round_id)).rejects.toThrow(/Not your turn/)
    await expect(asStranger(() => db.query('select public.doodle_pick($1, 0)', [t.round_id]))).rejects.toThrow(/Not your turn/)
  })

  test('a drawing needs a word first, and can’t be empty', async () => {
    const drawer = whoIs(t.drawer)
    await expect(send(drawer, t.round_id)).rejects.toThrow(/Pick a word/)
    const chosen = await pick(drawer, t.round_id, 2)
    expect(chosen.word).toBeTruthy()
    // Changing your mind before sending is fine.
    await pick(drawer, t.round_id, 0)
    await expect(send(drawer, t.round_id, '[]')).rejects.toThrow(/empty/)
    await expect(guess(otherOf(t.drawer), t.round_id, 'cat')).rejects.toThrow(/isn't open/)
  })

  test('once sent, it can only be guessed, and only by the guesser', async () => {
    const drawer = whoIs(t.drawer)
    await send(drawer, t.round_id)
    await expect(send(drawer, t.round_id)).rejects.toThrow(/already sent/)
    await expect(pick(drawer, t.round_id, 1)).rejects.toThrow(/already sent/)
    await expect(guess(drawer, t.round_id, 'cat')).rejects.toThrow(/You drew this one/)
    const drawing = await otherOf(t.drawer)(() => db.query(`select strokes from public.doodle_drawings where round_id = $1`, [t.round_id]))
    expect(drawing.rows).toHaveLength(1)
  })
})

describe('guessing', () => {
  test('a wrong guess counts once, however often it’s sent', async () => {
    const { round, guesser } = await sentWith('spaghetti', ['pasta'])
    const id = uuid()
    const first = await guess(guesser, round, 'Noodles!', id)
    expect(first).toMatchObject({ correct: false, wrong: 1, state: 'guessing' })
    // A retry of the same guess (lost connection, double tap).
    expect(await guess(guesser, round, 'Noodles!', id)).toMatchObject({ guess_id: id, wrong: 1 })
    // The same words again, from a new tap.
    expect(await guess(guesser, round, 'noodles', uuid())).toMatchObject({ guess_id: id, wrong: 1 })
    const { rows } = await db.query(`select id from public.game_guesses where round_id = $1`, [round])
    expect(rows).toHaveLength(1)
  })

  test('a guess id can’t be borrowed from another round', async () => {
    const { round, guesser } = await sentWith('lighthouse')
    const id = uuid()
    await guess(guesser, round, 'tower', id)
    const other = await sentWith('lamp')
    await expect(guess(other.guesser, other.round, 'lamp', id)).rejects.toThrow(/taken/)
  })

  test('small typos count for longer words, other names count, short words must be exact', async () => {
    const pasta = await sentWith('spaghetti', ['pasta'])
    expect((await guess(pasta.guesser, pasta.round, 'spagetti')).correct).toBe(true)

    const bunny = await sentWith('rabbit', ['bunny'])
    expect((await guess(bunny.guesser, bunny.round, 'A bunny')).correct).toBe(true)

    const cream = await sentWith('ice cream', ['icecream'])
    expect((await guess(cream.guesser, cream.round, 'Ice-Cream')).correct).toBe(true)

    const cat = await sentWith('cat')
    expect((await guess(cat.guesser, cat.round, 'car')).correct).toBe(false)
    expect((await guess(cat.guesser, cat.round, 'The cat')).correct).toBe(true)
  })

  test('hints come after 3, 5 and 7 wrong guesses', async () => {
    const { round, guesser, drawer } = await sentWith('hot dog', [], 'Kitchen')
    const results: GuessResult[] = []
    for (let i = 1; i <= 7; i++) results.push(await guess(guesser, round, `zq${i}`))
    expect(results[1].hint).toEqual({})
    expect(results[2].hint).toEqual({ pattern: '___ ___' })
    expect(results[4].hint).toEqual({ pattern: '___ ___', first: 'H' })
    expect(results[6].hint).toEqual({ pattern: '___ ___', first: 'H', category: 'Kitchen' })
    // The same hints come back when the app is opened again.
    expect((await today(guesser)).hint).toEqual({ pattern: '___ ___', first: 'H', category: 'Kitchen' })
    // The drawer knows the word and gets no hints.
    expect((await today(drawer)).hint).toBeUndefined()
  })

  test('the right guess wins the word’s points and shows the word to both', async () => {
    const { round, guesser } = await sentWith('cactus', [], 'Outdoors', 3)
    const won = await guess(guesser, round, 'cactus')
    expect(won).toMatchObject({ correct: true, state: 'won', points: 3, word: 'cactus' })
    const seen = await guesser(() => db.query<{ word: string }>(`select word from public.doodle_secrets where round_id = $1`, [round]))
    expect(seen.rows[0].word).toBe('cactus')
    await expect(guess(guesser, round, 'something else')).rejects.toThrow(/isn't open/)
  })

  test('ten wrong guesses lose the round and reveal the word', async () => {
    const { round, guesser } = await sentWith('volcano')
    let last: GuessResult | undefined
    for (let i = 1; i <= 10; i++) last = await guess(guesser, round, `zq${i}`)
    expect(last).toMatchObject({ state: 'lost', wrong: 10, word: 'volcano' })
    await expect(guess(guesser, round, 'volcano')).rejects.toThrow(/isn't open/)
  })

  test('at midnight the round closes: late guesses are turned away and it counts as missed', async () => {
    const { round, guesser } = await sentWith('kite')
    await nextDay()
    await expect(guess(guesser, round, 'kite')).rejects.toThrow(/over/)
    await today(asRadek)
    const { rows } = await db.query<{ state: string }>(`select state from public.game_rounds where id = $1`, [round])
    expect(rows[0].state).toBe('missed')
  })

  test('turns swap every day', async () => {
    const first = await (async () => {
      await nextDay()
      return today(asRadek)
    })()
    await nextDay()
    const second = await today(asRadek)
    expect(second.drawer).not.toBe(first.drawer)
    expect([first.drawer, second.drawer].sort()).toEqual([RADEK, DIDEM])
  })

  test('the drawer can watch the guesses; a stranger can’t', async () => {
    const { round, guesser, drawer } = await sentWith('anchor')
    await guess(guesser, round, 'boat')
    const watching = await drawer(() => db.query(`select guess from public.game_guesses where round_id = $1`, [round]))
    expect(watching.rows).toEqual([{ guess: 'boat' }])
    const stranger = await asStranger(() => db.query(`select guess from public.game_guesses where round_id = $1`, [round]))
    expect(stranger.rows).toHaveLength(0)
  })
})

describe('the streak and its pillows', () => {
  beforeEach(async () => {
    // Settle everything so far, then start each test from a clean streak
    // that counts from tomorrow.
    await nextDay()
    await today(asRadek)
    await db.query(
      `update public.doodle_streaks set current = 0, best = 0, pillows = 0, won_toward_pillow = 0, pillow_in_use = false,
         settled_through = public.nest_today()
       where household_id = $1`,
      [home],
    )
  })

  /** Plays each day in turn, then opens the next day so they're counted. */
  async function days(...outcomes: ('won' | 'lost' | 'drawn only' | 'not drawn' | 'nobody opened')[]) {
    for (const o of outcomes) {
      await nextDay()
      if (o !== 'nobody opened') await play(o)
    }
    await nextDay()
    await today(asDidem)
    return streak()
  }

  test('every won day adds one', async () => {
    expect(await days('won', 'won', 'won')).toMatchObject({ current: 3, best: 3, pillows: 0, won_toward_pillow: 3 })
  })

  test('seven won days earn a pillow', async () => {
    expect(await days('won', 'won', 'won', 'won', 'won', 'won', 'won')).toMatchObject({
      current: 7,
      pillows: 1,
      won_toward_pillow: 0,
    })
  })

  test('a pillow keeps the streak through a whole run of missed days, without adding to it', async () => {
    await db.query(`update public.doodle_streaks set current = 5, best = 5, pillows = 2 where household_id = $1`, [home])
    // Drawn but never guessed, not drawn, and nobody opening the app at all
    // are all missed days.
    expect(await days('drawn only', 'not drawn', 'nobody opened', 'nobody opened')).toMatchObject({ current: 5, pillows: 1 })
    expect(await days('won')).toMatchObject({ current: 6, pillows: 1 })
  })

  test('a second run of missed days needs a second pillow', async () => {
    await db.query(`update public.doodle_streaks set current = 5, best = 5, pillows = 1 where household_id = $1`, [home])
    expect(await days('nobody opened', 'won', 'nobody opened')).toMatchObject({ current: 0, pillows: 0 })
  })

  test('a missed day with no pillow breaks the streak', async () => {
    expect(await days('won', 'won', 'not drawn')).toMatchObject({ current: 0, best: 2 })
  })

  test('a lost round breaks the streak even with pillows saved up', async () => {
    await db.query(`update public.doodle_streaks set current = 5, best = 5, pillows = 2 where household_id = $1`, [home])
    expect(await days('lost')).toMatchObject({ current: 0, best: 5, pillows: 2 })
  })

  test('no pillow is spent when there is no streak to save', async () => {
    await db.query(`update public.doodle_streaks set pillows = 1 where household_id = $1`, [home])
    expect(await days('not drawn')).toMatchObject({ current: 0, pillows: 1 })
  })

  test('at most three pillows', async () => {
    await db.query(`update public.doodle_streaks set current = 20, pillows = 3, won_toward_pillow = 6 where household_id = $1`, [home])
    expect(await days('won')).toMatchObject({ current: 21, pillows: 3, won_toward_pillow: 0 })
  })

  test('while Doodle is switched off the streak is frozen', async () => {
    await db.query(`update public.doodle_streaks set current = 5, best = 5, pillows = 1 where household_id = $1`, [home])
    await nextDay()
    await play('won')
    await nextDay()
    await asRadek(() => db.query(`update public.game_switches set enabled = false where game = 'doodle'`))
    // The won day before switching off still counts.
    expect(await streak()).toMatchObject({ current: 6, pillows: 1 })
    await nextDay(5)
    await asRadek(() => db.query(`update public.game_switches set enabled = true where game = 'doodle'`))
    await today(asDidem)
    expect(await streak()).toMatchObject({ current: 6, pillows: 1 })
  })
})

describe('our words', () => {
  test('either of us adds them, and they turn up among the choices', async () => {
    await asDidem(() => db.query(`insert into public.our_words (word, level) values ('Our Café', 1)`))
    await expect(asRadek(() => db.query(`insert into public.our_words (word) values ('our café')`))).rejects.toThrow(/our_words_once/)
    const seen = new Set<string>()
    for (let i = 0; i < 30; i++) {
      const { rows } = await db.query<{ c: { word: string; category: string }[] }>(`select public.doodle_choices($1) as c`, [home])
      seen.add(rows[0].c[0].category)
    }
    expect(seen).toContain('Our words')
  })

  test('a stranger can’t see or add ours', async () => {
    const seen = await asStranger(() => db.query(`select word from public.our_words`))
    expect(seen.rows).toHaveLength(0)
    await expect(
      asStranger(() => db.query(`insert into public.our_words (household_id, word) values ($1, 'sneaky')`, [home])),
    ).rejects.toThrow(/row-level security/)
  })

  test('the app can’t ask for word choices directly', async () => {
    await expect(asRadek(() => db.query(`select public.doodle_choices($1)`, [home]))).rejects.toThrow(/permission denied/)
  })
})

describe('the word list', () => {
  test('has plenty of words at every level', async () => {
    const { rows } = await db.query<{ level: number; n: number }>(
      `select level, count(*)::int as n from public.doodle_words group by level order by level`,
    )
    expect(rows.map((r) => r.level)).toEqual([1, 2, 3])
    expect(rows.every((r) => r.n >= 150)).toBe(true)
  })
})

describe('the dashboard numbers', () => {
  test('come from the finished rounds', async () => {
    await db.query(
      `delete from public.game_rounds where household_id = $1 and game = 'doodle'`,
      [home],
    )
    const easy = await sentWith('cat', [], 'Animals', 1)
    await guess(easy.guesser, easy.round, 'dog')
    await guess(easy.guesser, easy.round, 'cat')
    const hard = await sentWith('volcano', [], 'Outdoors', 3)
    await guess(hard.guesser, hard.round, 'volcano')
    const lost = await sentWith('kite')
    for (let i = 1; i <= 10; i++) await guess(lost.guesser, lost.round, `zq${i}`)
    // A day nobody drew on.
    await nextDay()
    await today(asRadek)
    await nextDay()
    await today(asRadek)

    const stats = await rpc<Record<string, unknown>>(asDidem, 'public.doodle_stats()')
    expect(stats).toEqual({ won: [1, 0, 1], lost: 1, missed: 1, points: 4, average_guesses: 1.5, drawings: 3 })
    // Someone else's household sees only their own.
    expect(await rpc(asStranger, 'public.doodle_stats()')).toMatchObject({ won: [0, 0, 0], drawings: 0 })
  })
})

describe('starting over', () => {
  test('only the admin can see what a reset would delete, or do it', async () => {
    await expect(rpc(asDidem, `public.games_reset_preview('all')`)).rejects.toThrow(/Only the admin/)
    await expect(rpc(asDidem, `public.games_reset('doodle')`)).rejects.toThrow(/Only the admin/)
    await expect(rpc(asRadek, `public.games_reset('everything')`)).rejects.toThrow(/No such game/)
  })

  test('a reset deletes rounds, guesses, drawings, the streak and pillows, and keeps our words', async () => {
    await db.query(`update public.doodle_streaks set current = 4, pillows = 1 where household_id = $1`, [home])
    const counts = await db.query<{ rounds: number; guesses: number; drawings: number }>(
      `select (select count(*)::int from public.game_rounds where household_id = $1) as rounds,
              (select count(*)::int from public.game_guesses where household_id = $1) as guesses,
              (select count(*)::int from public.doodle_drawings where household_id = $1) as drawings`,
      [home],
    )
    const preview = await rpc<Record<string, number>>(asRadek, `public.games_reset_preview('doodle')`)
    expect(preview).toEqual({ ...counts.rows[0], streak: 4, pillows: 1 })
    expect(preview.rounds).toBeGreaterThan(0)

    expect(await rpc(asRadek, `public.games_reset('doodle')`)).toEqual(preview)
    const left = await db.query(`select id from public.game_rounds where household_id = $1`, [home])
    expect(left.rows).toHaveLength(0)
    expect(await streak()).toMatchObject({ current: 0, best: 0, pillows: 0 })
    const words = await db.query(`select word from public.our_words where household_id = $1`, [home])
    expect(words.rows).toHaveLength(1)

    // Today's round starts fresh the next time someone looks.
    const fresh = await today(asDidem)
    expect(fresh.state).toBe('drawing')
  })
})
