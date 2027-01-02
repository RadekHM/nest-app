// The thinking behind To-dos, kept free of React and Supabase so it is easy
// to test: reading a day, a repeat and a person out of what someone typed,
// working out when a repeating job comes back, and sorting jobs by day.
//
// Days are 'YYYY-MM-DD' strings in the phone's own time zone, the same as the
// database's `date` column. Sums on them are done in UTC so a change to or
// from summer time can never shift a day.
import { NO_JOB_FIELDS, type JobFields, type ListItem, type RepeatUnit } from './live-list'

export type Day = string

const DAY_MS = 86_400_000

/** The day a moment falls on, on this phone. */
export function dayOf(moment: Date = new Date()): Day {
  const y = moment.getFullYear()
  const m = String(moment.getMonth() + 1).padStart(2, '0')
  const d = String(moment.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

const toUtc = (day: Day) => {
  const [y, m, d] = day.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

const fromUtc = (ms: number): Day => new Date(ms).toISOString().slice(0, 10)

export const addDays = (day: Day, n: number): Day => fromUtc(toUtc(day) + n * DAY_MS)

/** Days from `a` to `b`: positive when b is later. */
export const daysBetween = (a: Day, b: Day) => Math.round((toUtc(b) - toUtc(a)) / DAY_MS)

const daysInMonth = (y: number, m0: number) => new Date(Date.UTC(y, m0 + 1, 0)).getUTCDate()

/**
 * The same day of the month, n months on. A day the month doesn't have
 * becomes its last day (31 Jan + 1 month = 28 or 29 Feb).
 */
export function addMonths(day: Day, n: number, dayOfMonth?: number): Day {
  const [y, m, d] = day.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = total % 12
  const nd = Math.min(dayOfMonth ?? d, daysInMonth(ny, nm))
  return fromUtc(Date.UTC(ny, nm, nd))
}

/** 0 = Monday … 6 = Sunday, the Norwegian week. */
export const weekday = (day: Day) => (new Date(toUtc(day)).getUTCDay() + 6) % 7

const WEEKDAY_SHORT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** The next `target` weekday on or after `from`. */
const onOrAfter = (from: Day, target: number) => addDays(from, (target - weekday(from) + 7) % 7)

/** The next `target` weekday after `from` (never `from` itself). */
const after = (from: Day, target: number) => addDays(from, ((target - weekday(from) + 6) % 7) + 1)

/** This coming Saturday, or today if it's already the weekend. */
export function weekendOf(today: Day): Day {
  return weekday(today) >= 5 ? today : onOrAfter(today, 5)
}

/** Monday of next week. */
export const nextWeek = (today: Day): Day => after(today, 0)

/** The next time the month reaches `dayOfMonth`, today included. */
function nextDayOfMonth(today: Day, dayOfMonth: number): Day {
  const [y, m, d] = today.split('-').map(Number)
  if (d <= dayOfMonth && dayOfMonth <= daysInMonth(y, m - 1)) return fromUtc(Date.UTC(y, m - 1, dayOfMonth))
  return addMonths(fromUtc(Date.UTC(y, m - 1, 1)), 1, dayOfMonth)
}

// ---------------------------------------------------------------------------
// Reading what someone typed
// ---------------------------------------------------------------------------

export interface Repeat {
  every: number
  unit: RepeatUnit
}

export interface Person {
  id: string
  username: string
  display_name: string
}

/** One thing the add box picked out of the text, shown as a chip. */
export type Found = 'due' | 'repeat' | 'who'

export interface ReadJob {
  name: string
  due_on: Day | null
  repeat: Repeat | null
  assigned_to: string | null
  /** The words each piece was read from, to show on its chip. */
  words: Partial<Record<Found, string>>
}

const NUMBER_WORDS: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }
const num = (s: string) => NUMBER_WORDS[s] ?? Number(s)
// Short forms too, but not "sat" or "sun", which are words of their own.
const WEEKDAY_PATTERN = '(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thur|thu|friday|fri|saturday|sunday)'
const weekdayIndex = (word: string) => WEEKDAY_SHORT.indexOf(word.slice(0, 3).toLowerCase())

const unitOf = (word: string): RepeatUnit => (word.startsWith('day') ? 'day' : word.startsWith('week') ? 'week' : 'month')

interface Rule {
  kind: 'due' | 'repeat'
  pattern: RegExp
  read: (m: RegExpMatchArray, today: Day) => { due?: Day; repeat?: Repeat }
}

// Each rule is tried at the end of the text, then at the start, so "Call mum
// tomorrow" and "Tomorrow call mum" both work, but a word in the middle of a
// name ("Fix Friday's lamp") is left alone.
const RULES: Rule[] = [
  // Repeats, the more particular first
  {
    kind: 'repeat',
    pattern: /(?:on )?the (\d{1,2})(?:st|nd|rd|th)? (?:of )?every month/,
    read: (m, today) => ({ repeat: { every: 1, unit: 'month' }, due: nextDayOfMonth(today, Math.min(num(m[1]), 31)) }),
  },
  { kind: 'repeat', pattern: /(?:every ?day|daily)/, read: () => ({ repeat: { every: 1, unit: 'day' } }) },
  { kind: 'repeat', pattern: /(?:every week|weekly)/, read: () => ({ repeat: { every: 1, unit: 'week' } }) },
  { kind: 'repeat', pattern: /(?:every month|monthly)/, read: () => ({ repeat: { every: 1, unit: 'month' } }) },
  { kind: 'repeat', pattern: /every other (day|week|month)/, read: (m) => ({ repeat: { every: 2, unit: unitOf(m[1]) } }) },
  {
    kind: 'repeat',
    pattern: /every (\d{1,2}|two|three|four|five|six) (days|weeks|months)/,
    read: (m) => ({ repeat: { every: Math.min(Math.max(num(m[1]), 1), 52), unit: unitOf(m[2]) } }),
  },
  {
    kind: 'repeat',
    pattern: new RegExp(`every (other )?${WEEKDAY_PATTERN}`),
    read: (m, today) => ({ repeat: { every: m[1] ? 2 : 1, unit: 'week' }, due: onOrAfter(today, weekdayIndex(m[2])) }),
  },
  { kind: 'repeat', pattern: /every weekend/, read: (_, today) => ({ repeat: { every: 1, unit: 'week' }, due: weekendOf(today) }) },
  // Days
  { kind: 'due', pattern: /(?:by |for )?(?:today|tonight)/, read: (_, today) => ({ due: today }) },
  { kind: 'due', pattern: /(?:by |for |from |starting )?tomorrow/, read: (_, today) => ({ due: addDays(today, 1) }) },
  { kind: 'due', pattern: /(?:by |for |at |on )?(?:the |this )?weekend/, read: (_, today) => ({ due: weekendOf(today) }) },
  { kind: 'due', pattern: /(?:by |for |from |starting )?next week/, read: (_, today) => ({ due: nextWeek(today) }) },
  {
    kind: 'due',
    pattern: /in (\d{1,2}|a|one|two|three|four|five|six) (days?|weeks?)/,
    read: (m, today) => ({ due: addDays(today, num(m[1]) * (m[2].startsWith('week') ? 7 : 1)) }),
  },
  {
    kind: 'due',
    pattern: new RegExp(`(?:by |for |on |from |starting )?next ${WEEKDAY_PATTERN}`),
    read: (m, today) => ({ due: after(today, weekdayIndex(m[1])) }),
  },
  {
    kind: 'due',
    pattern: new RegExp(`(?:by |for |on |this |from |starting )?${WEEKDAY_PATTERN}`),
    read: (m, today) => ({ due: onOrAfter(today, weekdayIndex(m[1])) }),
  },
  {
    kind: 'due',
    pattern: /(?:by |for |on |from |starting )?the (\d{1,2})(?:st|nd|rd|th)/,
    read: (m, today) => ({ due: nextDayOfMonth(today, Math.min(num(m[1]), 31)) }),
  },
]

const COMPILED = RULES.map((rule) => ({
  ...rule,
  atEnd: new RegExp(`(?:^|\\s)${rule.pattern.source}[.!]?$`, 'i'),
  atStart: new RegExp(`^${rule.pattern.source}(?:\\s|,|$)`, 'i'),
}))

function findPerson(word: string, people: Person[]): Person | undefined {
  const w = word.toLowerCase()
  return people.find((p) => p.username.toLowerCase() === w || p.display_name.toLowerCase() === w)
}

/**
 * Reads what someone typed into the add box. "Fix the tap friday" is "Fix
 * the tap", due Friday; "Bins every 2 weeks @radek" repeats every two weeks
 * and is for Radek. A repeat with no day starts today.
 *
 * `ignore` leaves a piece in the name, for when someone taps its chip away.
 */
export function readJob(text: string, today: Day, people: Person[] = [], ignore: Found[] = []): ReadJob | null {
  let rest = text.trim().replace(/\s+/g, ' ')
  const words: ReadJob['words'] = {}
  let due: Day | null = null
  let repeat: Repeat | null = null
  let assigned: string | null = null

  // An @name is taken out before the days are read, so it can sit anywhere.
  // One that isn't used (unknown, or its chip tapped away) goes back in: at
  // the end if that's where it was, otherwise it was never taken out.
  let leftover = ''
  const at = rest.match(/(?:^|\s)@(\S+)$/) ?? rest.match(/(?:^|\s)@(\S+)/)
  if (at) {
    const person = findPerson(at[1].replace(/[.,!]$/, ''), people)
    const use = person !== undefined && !ignore.includes('who')
    const atEnd = (at.index ?? 0) + at[0].length === rest.length
    if (use || atEnd) {
      rest = (rest.slice(0, at.index) + rest.slice((at.index ?? 0) + at[0].length)).trim().replace(/\s+/g, ' ')
      if (use) {
        assigned = person.id
        words.who = `@${at[1]}`
      } else leftover = `@${at[1]}`
    }
  }

  // Keep taking pieces off either end until nothing more matches.
  for (let changed = true; changed; ) {
    changed = false
    for (const rule of COMPILED) {
      if (ignore.includes(rule.kind)) continue
      if (rule.kind === 'repeat' ? repeat : due) continue
      const end = rest.match(rule.atEnd)
      const start = end ? null : rest.match(rule.atStart)
      const m = end ?? start
      if (!m) continue
      // "every saturday" with its repeat chip tapped away stays as typed.
      if (end && /\bevery( other)?$/i.test(rest.slice(0, m.index).trim())) continue
      const groups = (end ? m[0].trim() : m[0].trim().replace(/,$/, '')).match(new RegExp(rule.pattern.source, 'i'))
      if (!groups) continue
      const got = rule.read(groups, today)
      const remaining = (end ? rest.slice(0, m.index) : rest.slice(m[0].length)).trim().replace(/^,\s*|,\s*$/g, '')
      if (!remaining) continue
      if (got.repeat) {
        repeat = got.repeat
        words.repeat = m[0].trim().replace(/[,.!]$/, '')
        if (got.due && !due) due = got.due
      } else if (got.due) {
        due = got.due
        words.due = m[0].trim().replace(/[,.!]$/, '')
      }
      rest = remaining
      changed = true
    }
  }

  if (leftover) rest = rest ? `${rest} ${leftover}` : leftover
  if (!rest) return null
  if (repeat && !due) due = today
  return { name: rest.charAt(0).toUpperCase() + rest.slice(1), due_on: due, repeat, assigned_to: assigned, words }
}

/** The job columns for what was read. */
export function jobFields(read: ReadJob, takeTurns = false): JobFields {
  return {
    ...NO_JOB_FIELDS,
    due_on: read.due_on,
    assigned_to: read.assigned_to,
    repeat_every: read.repeat?.every ?? null,
    repeat_unit: read.repeat?.unit ?? null,
    take_turns: takeTurns && read.repeat !== null,
  }
}

// ---------------------------------------------------------------------------
// Ticking
// ---------------------------------------------------------------------------

const step = (day: Day, every: number, unit: RepeatUnit, times: number) =>
  unit === 'day' ? addDays(day, every * times) : unit === 'week' ? addDays(day, 7 * every * times) : addMonths(day, every * times)

/**
 * When a repeating job comes back. It counts on from the day it was due, not
 * from today, so Saturday's hoovering done on Thursday comes back the
 * Saturday after. A job that ran late skips to the next day still ahead, so
 * it never comes back already late. Months count from the due day each time
 * (31 Jan, 28 Feb, 31 Mar).
 */
export function nextDue(due: Day | null, every: number, unit: RepeatUnit, today: Day): Day {
  const from = due ?? today
  let times = 1
  let next = step(from, every, unit, times)
  while (next <= today) next = step(from, every, unit, ++times)
  return next
}

/** Whose turn it is next: the other one of us. */
export function nextTurn(current: string | null, people: Person[], me: string): string | null {
  const others = people.filter((p) => p.id !== (current ?? me))
  return others[0]?.id ?? current
}

export type TickJob = Pick<ListItem, 'got' | keyof JobFields>

/**
 * The change one tick sends. A one-off job is done; a repeating one moves on
 * to its next day, and to the other person if we take turns. `undo` puts it
 * back.
 */
export function tickChange(
  job: TickJob,
  today: Day,
  people: Person[],
  me: string,
  now = new Date(),
): { change: Partial<JobFields> & { got?: number }; undo: Partial<JobFields> & { got?: number }; repeats: boolean } {
  if (job.repeat_every && job.repeat_unit) {
    const change: Partial<JobFields> = {
      due_on: nextDue(job.due_on, job.repeat_every, job.repeat_unit, today),
      last_done_at: now.toISOString(),
    }
    const undo: Partial<JobFields> = { due_on: job.due_on, last_done_at: job.last_done_at }
    if (job.take_turns) {
      change.assigned_to = nextTurn(job.assigned_to, people, me)
      undo.assigned_to = job.assigned_to
    }
    return { change, undo, repeats: true }
  }
  return { change: { got: 1 }, undo: { got: job.got }, repeats: false }
}

// ---------------------------------------------------------------------------
// Sorting into days
// ---------------------------------------------------------------------------

export type GroupKey = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'someday' | 'done'

export const GROUP_TITLES: Record<GroupKey, string> = {
  late: 'Running late',
  today: 'Today',
  tomorrow: 'Tomorrow',
  week: 'This week',
  later: 'Later',
  someday: 'Someday',
  done: 'Done this week',
}

const GROUP_ORDER: GroupKey[] = ['late', 'today', 'tomorrow', 'week', 'later', 'someday', 'done']

/** How long a done job stays on the list. */
export const DONE_DAYS = 7

export type GroupJob = Pick<ListItem, 'id' | 'got' | 'quantity' | 'done_at' | 'created_at' | keyof JobFields>

const isDone = (job: GroupJob) => job.done_at !== null || job.got >= job.quantity

export function groupOf(job: GroupJob, today: Day): GroupKey {
  if (isDone(job)) return 'done'
  if (!job.due_on) return 'someday'
  const days = daysBetween(today, job.due_on)
  if (days < 0) return 'late'
  if (days === 0) return 'today'
  if (days === 1) return 'tomorrow'
  // The rest of this week runs to Sunday.
  if (days <= 6 - weekday(today)) return 'week'
  return 'later'
}

/** Whether a job shows on "Just mine": it's for me, or for either of us. */
export const isMine = (job: Pick<JobFields, 'assigned_to'>, me: string) => job.assigned_to === null || job.assigned_to === me

/**
 * The jobs in their day groups, in order, leaving out empty groups and jobs
 * done more than a week ago. Within a group: by day, then oldest first; done
 * jobs newest first.
 */
export function groupJobs<T extends GroupJob>(
  jobs: T[],
  today: Day,
  now: Date = new Date(),
): { key: GroupKey; title: string; jobs: T[] }[] {
  const byGroup = new Map<GroupKey, T[]>()
  const cutoff = now.getTime() - DONE_DAYS * DAY_MS
  for (const job of jobs) {
    const key = groupOf(job, today)
    if (key === 'done' && job.done_at && new Date(job.done_at).getTime() < cutoff) continue
    byGroup.set(key, [...(byGroup.get(key) ?? []), job])
  }
  return GROUP_ORDER.filter((key) => byGroup.has(key)).map((key) => {
    const list = byGroup.get(key) ?? []
    list.sort((a, b) =>
      key === 'done'
        ? (b.done_at ?? '').localeCompare(a.done_at ?? '')
        : (a.due_on ?? '').localeCompare(b.due_on ?? '') || a.created_at.localeCompare(b.created_at),
    )
    return { key, title: GROUP_TITLES[key], jobs: list }
  })
}

/** For Everything and the room: how many are due today, and how many are late. */
export function todayCounts(jobs: GroupJob[], today: Day): { today: number; late: number } {
  let dueToday = 0
  let late = 0
  for (const job of jobs) {
    const key = groupOf(job, today)
    if (key === 'today') dueToday++
    else if (key === 'late') late++
  }
  return { today: dueToday, late }
}

// ---------------------------------------------------------------------------
// Words on screen
// ---------------------------------------------------------------------------

/** "Today", "Tomorrow", "Yesterday", "Friday" (this week), or "Fri 4 Dec". */
export function dayLabel(day: Day, today: Day): string {
  const days = daysBetween(today, day)
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days === -1) return 'Yesterday'
  if (days > 1 && days < 7) return WEEKDAY_NAMES[weekday(day)]
  const [y, m, d] = day.split('-').map(Number)
  const short = `${WEEKDAY_NAMES[weekday(day)].slice(0, 3)} ${d} ${MONTHS[m - 1]}`
  return y === Number(today.slice(0, 4)) ? short : `${short} ${y}`
}

/** For the toast when a repeating job moves on: "See you tomorrow", "See you Saturday", "See you on Wed 9 Dec". */
export function seeYou(day: Day, today: Day): string {
  const label = dayLabel(day, today)
  if (label === 'Tomorrow') return 'See you tomorrow'
  if (/\d/.test(label)) return `See you on ${label}`
  return `See you ${label}`
}

/** "Every day", "Every week", "Every 2 weeks", "Every month". */
export function repeatLabel(every: number, unit: RepeatUnit): string {
  return every === 1 ? `Every ${unit}` : `Every ${every} ${unit}s`
}

/** For Everything and the room: "2 for today", "All done for today", plus "1 running late". */
export function todayBlurb(counts: { today: number; late: number }): string {
  const main = counts.today === 0 ? 'All done for today' : `${counts.today} for today`
  return counts.late ? `${main} · ${counts.late} running late` : main
}
