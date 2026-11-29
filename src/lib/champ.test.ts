import { describe, expect, test } from 'vitest'
import {
  champMoment,
  champNorm,
  duration,
  newerVersion,
  outcomeLine,
  portraitUrl,
  rosterFrom,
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
})
