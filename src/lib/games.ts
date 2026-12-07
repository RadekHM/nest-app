// The thinking behind the Games screens, kept free of React and Supabase so
// it is easy to test: what the database sends for Doodle, and the friendly
// words for each moment of a round.
import type { Stroke } from './doodle'

export type GameKey = 'doodle' | 'champ'

export interface GameSwitch {
  game: GameKey
  enabled: boolean
}

export type Level = 1 | 2 | 3

export interface DoodleChoice {
  word: string
  level: Level
  category: string
}

export interface DoodleHint {
  /** The word with its letters as blanks: "___ ___". */
  pattern?: string
  first?: string
  category?: string
}

export interface DoodleStreak {
  current: number
  best: number
  pillows: number
  won_toward_pillow: number
}

export type DoodleState = 'need_two' | 'drawing' | 'guessing' | 'won' | 'lost' | 'missed'

/** Today's round as doodle_today() sends it to one of us. */
export interface DoodleToday {
  state: DoodleState
  day: string
  round_id?: string
  drawer?: string
  points?: number
  wrong?: number
  /** Only for the drawer, until the drawing is sent. */
  choices?: DoodleChoice[]
  pick?: number
  /** For the drawer, and for both once the round is over. */
  word?: string
  level?: Level
  /** For the guesser while guessing. */
  hint?: DoodleHint
  streak?: DoodleStreak
}

export interface DoodleGuess {
  id: string
  round_id: string
  player: string
  guess: string
  correct: boolean
  created_at: string
}

export interface DoodleGuessResult {
  guess_id: string
  correct: boolean
  state: DoodleState
  wrong: number
  points?: number
  hint?: DoodleHint
  word?: string
}

/** A finished round in the Sketchbook. */
export interface SketchbookPage {
  round_id: string
  day: string
  drawer: string | null
  state: 'won' | 'lost' | 'missed'
  points: number | null
  word: string | null
  level: Level | null
  strokes: Stroke[]
}

export interface DoodleStats {
  /** Won rounds by level: easy, medium, hard. */
  won: [number, number, number]
  lost: number
  missed: number
  points: number
  average_guesses: number | null
  drawings: number
}

export const NO_STATS: DoodleStats = { won: [0, 0, 0], lost: 0, missed: 0, points: 0, average_guesses: null, drawings: 0 }

export interface OurWord {
  id: string
  word: string
  level: Level
}

export type ResetWhich = GameKey | 'all'

/** What a reset deletes, for the warning. */
export interface ResetCounts {
  rounds: number
  guesses: number
  drawings: number
  streak: number
  pillows: number
}

/** Ten wrong guesses lose the round. */
export const MAX_WRONG = 10

export const LEVEL_NAMES: Record<Level, string> = { 1: 'Easy', 2: 'Medium', 3: 'Hard' }

export const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Whose move it is in today's Doodle, and what to say about it. */
export interface DoodleMoment {
  /** One line for the Games card and the Home card. */
  line: string
  /** Something is waiting for me to do. */
  myTurn: boolean
  /** Played out for today. */
  done: boolean
}

export function doodleMoment(today: DoodleToday, me: string, partner: string): DoodleMoment {
  const drawing = today.drawer === me
  switch (today.state) {
    case 'need_two':
      return { line: 'Needs two players', myTurn: false, done: false }
    case 'drawing':
      return drawing
        ? { line: today.pick === undefined ? 'Your turn to draw' : 'Finish your drawing', myTurn: true, done: false }
        : { line: `${partner} is drawing`, myTurn: false, done: false }
    case 'guessing':
      return drawing
        ? { line: `Waiting for ${partner} to guess`, myTurn: false, done: false }
        : { line: `${partner} drew something for you`, myTurn: true, done: false }
    case 'won':
      return { line: `Guessed! ${points(today.points ?? 0)} today`, myTurn: false, done: true }
    case 'lost':
      return { line: 'Not guessed today. Tomorrow!', myTurn: false, done: true }
    case 'missed':
      return { line: 'Missed today', myTurn: false, done: true }
  }
}

/** "Streak 4 · 1 pillow" */
export function streakLine(streak: DoodleStreak | undefined): string {
  if (!streak) return ''
  const parts = [`Streak ${streak.current}`]
  if (streak.pillows) parts.push(count(streak.pillows, 'pillow'))
  return parts.join(' · ')
}

/** How many more won days until the next pillow, or null at the most pillows. */
export function nextPillowIn(streak: DoodleStreak): number | null {
  return streak.pillows >= 3 ? null : 7 - streak.won_toward_pillow
}

export const guessesLeft = (wrong: number) => Math.max(0, MAX_WRONG - wrong)

/**
 * The streak grows as a little bird in a nest: an egg, then cracks, then a
 * chick, and on to a legendary bird. Each stage starts at `from` won days.
 */
export type StreakStage = 'nest' | 'egg' | 'crack' | 'chick' | 'fledgling' | 'flying' | 'legend'

export const STREAK_STAGES: { stage: StreakStage; from: number; name: string; next: string }[] = [
  { stage: 'nest', from: 0, name: 'An empty nest', next: 'an egg' },
  { stage: 'egg', from: 1, name: 'A warm egg', next: 'the first crack' },
  { stage: 'crack', from: 3, name: 'Something stirs', next: 'it hatches' },
  { stage: 'chick', from: 7, name: 'Hatched!', next: 'it grows feathers' },
  { stage: 'fledgling', from: 14, name: 'A fledgling', next: 'it learns to fly' },
  { stage: 'flying', from: 30, name: 'Taking flight', next: 'it becomes legendary' },
  { stage: 'legend', from: 60, name: 'A legendary bird', next: '' },
]

/** Where a streak of `days` is, and what comes next. */
export function streakStage(days: number) {
  const n = Math.max(0, Math.floor(days))
  let i = 0
  while (i + 1 < STREAK_STAGES.length && STREAK_STAGES[i + 1].from <= n) i++
  const here = STREAK_STAGES[i]
  const after = STREAK_STAGES[i + 1]
  return {
    ...here,
    level: i,
    /** The first day of this stage: worth a little extra fuss. */
    fresh: n > 0 && n === here.from,
    /** "2 more wins until it hatches", or null at the top. */
    nextLine: after ? `${count(after.from - n, 'more win')} until ${here.next}` : null,
  }
}

/** When the next hint comes, as a line under the guess box. */
export function nextHintIn(wrong: number): string | null {
  const next = [3, 5, 7].find((n) => n > wrong)
  if (next === undefined) return null
  const left = next - wrong
  return `Hint in ${count(left, 'more guess', 'more guesses')}`
}

/** "14 rounds, 63 guesses, 6 drawings, streak 4, 1 pillow" */
export function resetSummary(c: ResetCounts): string {
  const parts = [count(c.rounds, 'round'), count(c.guesses, 'guess', 'guesses')]
  if (c.drawings) parts.push(count(c.drawings, 'drawing'))
  if (c.streak) parts.push(`streak ${c.streak}`)
  if (c.pillows) parts.push(count(c.pillows, 'pillow'))
  return parts.join(', ')
}

/** "Sunday 29 November", for the Sketchbook. */
export function dayName(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
}

/** Our word as typed: trimmed, single spaces, 2 to 30 letters. Null if it won't do. */
export function cleanWord(text: string): string | null {
  const word = text.trim().replace(/\s+/g, ' ')
  return word.length >= 2 && word.length <= 30 ? word : null
}
