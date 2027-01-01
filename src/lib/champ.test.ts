import { describe, expect, test } from 'vitest'
import {
  DEFAULT_TILES,
  champFileFrom,
  champMoment,
  champNorm,
  duration,
  newerVersion,
  outcomeLine,
  pickTiles,
  portraitUrl,
  rosterFrom,
  tileChoice,
  searchChampions,
  tileLabel,
  tileText,
  type ChampToday,
} from './champ'

const ROSTER = [
  { key: 103, name: 'Ahri' },
  { key: 145, name: "Kai'Sa" },
  { key: 20, name: 'Nunu & Willump' },
  { key: 21, name: 'Miss Fortune' },
  { key: 86, name: 'Garen' },
  { key: 36, name: 'Dr. Mundo' },
]

describe('finding a champion as you type', () => {
  test('names without the punctuation', () => {
    expect(champNorm("Kai'Sa")).toBe('kaisa')
    expect(champNorm('Dr. Mundo')).toBe('drmundo')
  })

  test('the start of a name first, then the start of a word, then anywhere', () => {
    expect(searchChampions(ROSTER, 'kais', new Set()).map((c) => c.name)).toEqual(["Kai'Sa"])
    expect(searchChampions(ROSTER, 'fort', new Set()).map((c) => c.name)).toEqual(['Miss Fortune'])
    expect(searchChampions(ROSTER, 'willump', new Set()).map((c) => c.name)).toEqual(['Nunu & Willump'])
    expect(searchChampions(ROSTER, 'mundo', new Set()).map((c) => c.name)).toEqual(['Dr. Mundo'])
    expect(searchChampions(ROSTER, 'a', new Set()).map((c) => c.name)[0]).toBe('Ahri')
  })

  test('leaves out champions already guessed, and nothing for nothing typed', () => {
    expect(searchChampions(ROSTER, 'ahri', new Set([103]))).toEqual([])
    expect(searchChampions(ROSTER, '  ', new Set())).toEqual([])
  })
})

describe('words', () => {
  test('durations read naturally', () => {
    expect(duration(12)).toBe('12 s')
    expect(duration(65)).toBe('1:05')
    expect(duration(3725)).toBe('1 h 02 min')
    expect(duration(null)).toBe('–')
  })

  test('tiles say what they show, for the eye and for a screen reader', () => {
    expect(tileText({ trait: 'classes', value: ['Mage', 'Assassin'], match: 'partial' })).toBe('Mage, Assassin')
    expect(tileLabel({ trait: 'damage', value: 'Mixed', match: 'partial' })).toBe('Damage type: Mixed, some in common')
    // Guesses from before Damage type still show their Region.
    expect(tileLabel({ trait: 'regions', value: ['Ionia'], match: 'exact' })).toBe('Region: Ionia, the same')
    expect(tileLabel({ trait: 'release_year', value: 2012, match: 'none', arrow: 'earlier' })).toBe(
      'Released: 2012, not it, it came out earlier',
    )
  })

  const names = { 'u-radek': 'Radek', 'u-didem': 'Didem' }
  const day = (t: Partial<ChampToday>): ChampToday => ({ state: 'open', day: '2026-12-01', round_id: 'r', ...t })

  test("the card says what's waiting", () => {
    expect(champMoment(day({ me: { player: 'u-radek', started: false, solved: false } }), 'u-radek', names).line).toBe(
      "Guess today's champion",
    )
    expect(
      champMoment(
        day({ me: { player: 'u-radek', started: true, solved: false, guesses: 3 }, others: [{ player: 'u-didem', started: true, solved: true }] }),
        'u-radek',
        names,
      ),
    ).toEqual({ line: 'Didem found it. Your turn!', myTurn: true, done: false })
    expect(
      champMoment(
        day({
          me: { player: 'u-radek', started: true, solved: true, guesses: 4 },
          others: [{ player: 'u-didem', started: true, solved: true, guesses: 6 }],
          outcome: { result: 'won', winner: 'u-radek' },
        }),
        'u-radek',
        names,
      ),
    ).toEqual({ line: 'Got it in 4 guesses. You won today!', myTurn: false, done: true })
    expect(
      champMoment(
        day({ me: { player: 'u-radek', started: true, solved: true, guesses: 1 }, others: [{ player: 'u-didem', started: false, solved: false }] }),
        'u-radek',
        names,
      ).line,
    ).toBe('Got it in 1 guess. Waiting for Didem')
  })

  test('running out of guesses has its own lines', () => {
    const out = { player: 'u-radek', started: true, solved: false, out: true, guesses: 15 }
    expect(champMoment(day({ me: out, others: [{ player: 'u-didem', started: true, solved: false }] }), 'u-radek', names)).toEqual({
      line: 'Out of guesses today. Waiting for Didem',
      myTurn: false,
      done: true,
    })
    expect(
      champMoment(
        day({ me: out, others: [{ player: 'u-didem', started: true, solved: true }], outcome: { result: 'won', winner: 'u-didem' } }),
        'u-radek',
        names,
      ).line,
    ).toBe('Out of guesses today. Didem won')
    expect(
      champMoment(day({ me: out, others: [{ player: 'u-didem', started: true, solved: false, out: true }], outcome: { result: 'nobody' } }), 'u-radek', names)
        .line,
    ).toBe('Out of guesses today. Nobody found it')
    expect(
      champMoment(
        day({ me: { player: 'u-radek', started: true, solved: false, guesses: 2 }, others: [{ player: 'u-didem', started: true, solved: false, out: true }] }),
        'u-radek',
        names,
      ),
    ).toEqual({ line: 'Didem ran out of guesses. Find it and you win!', myTurn: true, done: false })
  })

  test('every kind of day has its headline', () => {
    expect(outcomeLine({ result: 'won', winner: 'u-didem' }, 'u-radek', names)).toBe('Didem won')
    expect(outcomeLine({ result: 'won', winner: 'u-radek' }, 'u-radek', names)).toBe('You won!')
    expect(outcomeLine({ result: 'draw' }, 'u-radek', names)).toBe('A draw: same guesses, same time')
    expect(outcomeLine({ result: 'solo' }, 'u-radek', names)).toBe('Only one of us played, so no winner')
    expect(outcomeLine(undefined, 'u-radek', names)).toBe('Still playing')
  })
})

describe('Data Dragon', () => {
  test('versions compare by number', () => {
    expect(newerVersion('15.24.1', '15.9.1')).toBe(true)
    expect(newerVersion('15.9.1', '15.24.1')).toBe(false)
    expect(newerVersion('15.24.1', '15.24.1')).toBe(false)
    expect(newerVersion('15.24.1', undefined)).toBe(true)
  })

  test('portraits come from the version we have', () => {
    expect(portraitUrl('15.24.1', 'MonkeyKing')).toBe(
      'https://ddragon.leagueoflegends.com/cdn/15.24.1/img/champion/MonkeyKing.png',
    )
  })

  test("the roster is read from champion.json, skipping anything that isn't a champion", () => {
    expect(
      rosterFrom({
        data: {
          Ahri: { key: '103', id: 'Ahri', name: 'Ahri', title: 'the Nine-Tailed Fox', blurb: '…' },
          Broken: { id: 'Broken' },
        },
      }),
    ).toEqual([{ key: '103', id: 'Ahri', name: 'Ahri', title: 'the Nine-Tailed Fox' }])
    expect(rosterFrom(null)).toEqual([])
  })

  test("Riot's difficulty comes along when it's a number", () => {
    expect(
      rosterFrom({
        data: {
          Locke: { key: '805', id: 'Locke', name: 'Locke', title: 'the Ashen Exorcist', info: { difficulty: 5 } },
          Odd: { key: '1', id: 'Odd', name: 'Odd', title: '', info: { difficulty: 'hard' } },
        },
      }),
    ).toEqual([
      { key: '805', id: 'Locke', name: 'Locke', title: 'the Ashen Exorcist', difficulty: 5 },
      { key: '1', id: 'Odd', name: 'Odd', title: '' },
    ])
  })

  test("a champion's own file gives the passive, three abilities and the ultimate", () => {
    const file = {
      data: {
        Locke: {
          passive: { name: 'Silver Stake' },
          spells: [{ name: 'Ritual Nails' }, { name: 'Soul Ignition' }, { name: 'Ashen Pursuit' }, { name: 'Purgatory' }],
        },
      },
    }
    expect(champFileFrom(file, 'Locke')).toEqual({
      abilities: ['Silver Stake', 'Ritual Nails', 'Soul Ignition', 'Ashen Pursuit'],
      ultimate: 'Purgatory',
    })
    expect(champFileFrom({ data: {} }, 'Locke')).toEqual({ abilities: [] })
    expect(champFileFrom(null, 'Locke')).toEqual({ abilities: [] })
  })

  test('skins leave out the default look and chromas; the ultimate cooldown is rank 1, rounded', () => {
    const file = {
      data: {
        Teemo: {
          passive: { name: 'Guerrilla Warfare' },
          spells: [{ name: 'Blinding Dart' }, { name: 'Move Quick' }, { name: 'Toxic Shot' }, { name: 'Noxious Trap', cooldown: [0.25, 0.25, 0.25] }],
          skins: [{ num: 0 }, { num: 1 }, { num: 2 }, { num: 3, parentSkin: 2 }, { num: 4 }],
        },
        Ahri: { spells: [{}, {}, {}, { name: 'Spirit Rush', cooldown: [140, 115, 90] }], skins: [{ num: 0 }] },
        Odd: { spells: [{}, {}, {}, { cooldown: ['soon'] }], skins: 'many' },
      },
    }
    expect(champFileFrom(file, 'Teemo')).toMatchObject({ skins: 3, ult_cooldown: 0 })
    expect(champFileFrom(file, 'Ahri')).toMatchObject({ skins: 0, ult_cooldown: 140, ultimate: 'Spirit Rush' })
    expect(champFileFrom(file, 'Odd')).toEqual({ abilities: [] })
  })
})

describe('picking the tiles', () => {
  test('no pick, or nothing usable, means the usual eight', () => {
    expect(tileChoice(undefined)).toEqual(DEFAULT_TILES)
    expect(tileChoice([])).toEqual(DEFAULT_TILES)
    expect(tileChoice(['favourite_colour'])).toEqual(DEFAULT_TILES)
    expect(DEFAULT_TILES).toEqual(['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year'])
  })

  test('a pick keeps its order, drops repeats and unknowns, and stops at eight', () => {
    expect(tileChoice(['skins', 'regions', 'skins', 'move_speed', 'gender'])).toEqual(['skins', 'regions', 'gender'])
    expect(
      tileChoice(['positions', 'classes', 'damage', 'species', 'ranges', 'resources', 'gender', 'release_year', 'regions']),
    ).toHaveLength(8)
  })

  test("a guess's tiles come out in the picked order, with a blank for one it never had", () => {
    const tiles = [
      { trait: 'positions' as const, value: ['Mid'], match: 'exact' as const },
      { trait: 'gender' as const, value: 'Male', match: 'none' as const },
    ]
    expect(pickTiles(tiles, ['gender', 'difficulty', 'positions'])).toEqual([
      tiles[1],
      { trait: 'difficulty', value: null, match: 'none', missing: true },
      tiles[0],
    ])
    expect(tileText({ trait: 'difficulty', value: null, match: 'none', missing: true })).toBe('–')
  })

  test('numbers say which way the answer is', () => {
    expect(tileLabel({ trait: 'skins', value: 14, match: 'none', arrow: 'higher' })).toBe('Skins: 14, not it, the answer is higher')
    expect(tileLabel({ trait: 'size', value: 'Small', match: 'none', arrow: 'bigger' })).toBe('Size: Small, not it, the answer is bigger')
    expect(tileLabel({ trait: 'age', value: 'Ancient', match: 'none', arrow: 'younger' })).toBe('Age: Ancient, not it, the answer is younger')
    expect(tileText({ trait: 'ult_cooldown', value: 120, match: 'exact' })).toBe('120 s')
    expect(tileText({ trait: 'ult_cooldown', value: 0, match: 'none', arrow: 'higher' })).toBe('None')
    expect(tileLabel({ trait: 'difficulty', value: 7, match: 'none', arrow: 'lower' })).toBe('Difficulty: 7, not it, the answer is lower')
  })
})
