import { describe, expect, test } from 'vitest'
import { cleanWord, dayName, doodleMoment, nextHintIn, nextPillowIn, resetSummary, streakLine, streakStage, type DoodleToday } from './games'

const day = (extra: Partial<DoodleToday>): DoodleToday => ({ state: 'drawing', day: '2026-12-01', round_id: 'r', drawer: 'me', ...extra })

describe('what to say about today’s Doodle', () => {
  test('to the drawer', () => {
    expect(doodleMoment(day({}), 'me', 'Didem')).toEqual({ line: 'Your turn to draw', myTurn: true, done: false })
    expect(doodleMoment(day({ pick: 1 }), 'me', 'Didem').line).toBe('Finish your drawing')
    expect(doodleMoment(day({ state: 'guessing' }), 'me', 'Didem')).toEqual({ line: 'Waiting for Didem to guess', myTurn: false, done: false })
  })

  test('to the guesser', () => {
    expect(doodleMoment(day({ drawer: 'her' }), 'me', 'Didem')).toEqual({ line: 'Didem is drawing', myTurn: false, done: false })
    expect(doodleMoment(day({ drawer: 'her', state: 'guessing' }), 'me', 'Didem')).toEqual({
      line: 'Didem drew something for you',
      myTurn: true,
      done: false,
    })
  })

  test('once it’s over', () => {
    expect(doodleMoment(day({ state: 'won', points: 2 }), 'me', 'Didem')).toEqual({ line: 'Guessed! 2 points today', myTurn: false, done: true })
    expect(doodleMoment(day({ state: 'won', points: 1 }), 'me', 'Didem').line).toBe('Guessed! 1 point today')
    expect(doodleMoment(day({ state: 'lost' }), 'me', 'Didem').done).toBe(true)
    expect(doodleMoment(day({ state: 'need_two' }), 'me', 'Didem').line).toBe('Needs two players')
  })
})

describe('the streak', () => {
  test('reads naturally', () => {
    expect(streakLine({ current: 4, best: 9, pillows: 1, won_toward_pillow: 2 })).toBe('Streak 4 · 1 pillow')
    expect(streakLine({ current: 0, best: 9, pillows: 0, won_toward_pillow: 0 })).toBe('Streak 0')
    expect(streakLine({ current: 12, best: 12, pillows: 3, won_toward_pillow: 0 })).toBe('Streak 12 · 3 pillows')
  })

  test('says how far the next pillow is, until all three are saved', () => {
    expect(nextPillowIn({ current: 4, best: 4, pillows: 0, won_toward_pillow: 4 })).toBe(3)
    expect(nextPillowIn({ current: 30, best: 30, pillows: 3, won_toward_pillow: 2 })).toBeNull()
  })

  test('grows from an empty nest to a legendary bird', () => {
    expect(streakStage(0)).toMatchObject({ stage: 'nest', fresh: false, nextLine: '1 more win until an egg' })
    expect(streakStage(1)).toMatchObject({ stage: 'egg', fresh: true, nextLine: '2 more wins until the first crack' })
    expect(streakStage(5)).toMatchObject({ stage: 'crack', fresh: false, nextLine: '2 more wins until it hatches' })
    expect(streakStage(7)).toMatchObject({ stage: 'chick', fresh: true })
    expect(streakStage(20).stage).toBe('fledgling')
    expect(streakStage(45).stage).toBe('flying')
    expect(streakStage(365)).toMatchObject({ stage: 'legend', level: 6, nextLine: null })
  })
})

test('hints come after 3, 5 and 7 wrong guesses', () => {
  expect(nextHintIn(0)).toBe('Hint in 3 more guesses')
  expect(nextHintIn(2)).toBe('Hint in 1 more guess')
  expect(nextHintIn(3)).toBe('Hint in 2 more guesses')
  expect(nextHintIn(7)).toBeNull()
})

test('the reset warning lists what goes', () => {
  expect(resetSummary({ rounds: 14, guesses: 63, drawings: 6, streak: 4, pillows: 1 })).toBe('14 rounds, 63 guesses, 6 drawings, streak 4, 1 pillow')
  expect(resetSummary({ rounds: 1, guesses: 1, drawings: 0, streak: 0, pillows: 0 })).toBe('1 round, 1 guess')
})

test('days read as names', () => {
  expect(dayName('2026-11-29')).toBe('Sunday 29 November')
})

test('our words are tidied, and must be 2 to 30 letters', () => {
  expect(cleanWord('  our   café ')).toBe('our café')
  expect(cleanWord('a')).toBeNull()
  expect(cleanWord('x'.repeat(31))).toBeNull()
})
