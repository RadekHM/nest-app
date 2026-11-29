// Turns what the queue hands over into the words on the lock screen. Pure
// functions, so the tests (Node) and the notify function (Deno) share them.
//
// Each module writes one self-contained line per kind ("Radek added a job
// for you: Call the dentist (tomorrow)"). A bundle shows that line under a
// short title; the 10:00 and 22:00 pushes show one line per kind.
// Game answers never go in a push: it can be read on a locked phone.

export interface QueuedEvent {
  module: string
  kind: string
  /** Display name of who did it, or null when Nest itself did. */
  actor: string | null
  data: Record<string, unknown>
  at?: string
}

export interface PushToSend {
  log_id: number
  recipient: string
  push_kind: 'bundle' | 'morning' | 'evening' | 'at'
  topic: string
  events: QueuedEvent[]
}

export interface Message {
  title: string
  body: string
  /** A screen inside Nest, like '#/m/todos'. */
  url: string
  /** A newer notification with the same tag replaces the older one. */
  tag: string
}

interface Part {
  title: string
  line: string
}

type Composer = (kind: string, events: QueuedEvent[], today: string) => Part | null

const MAX_BODY = 300
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "today", "tomorrow", "Thursday" (within a week) or "3 Dec". Days are plain dates. */
export function dayWords(day: string, today: string): string {
  const d = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10))
  const t = Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10))
  const diff = Math.round((d - t) / 86_400_000)
  if (diff === 0) return 'today'
  if (diff === 1) return 'tomorrow'
  if (diff === -1) return 'yesterday'
  const date = new Date(d)
  if (diff > 1 && diff < 7) return WEEKDAYS[date.getUTCDay()]
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}`
}

/** "Bins, Milk and Eggs", or "Bins, Milk, Eggs and 3 more". */
export function names(list: string[], max = 3): string {
  const shown = list.slice(0, max)
  const rest = list.length - shown.length
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`
  if (shown.length <= 1) return shown.join('')
  return `${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`
}

const text = (v: unknown) => (typeof v === 'string' ? v : '')
const who = (events: QueuedEvent[]) => events.find((e) => e.actor)?.actor ?? 'Someone'
const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many)

// ---------------------------------------------------------------------------
// To-dos
// ---------------------------------------------------------------------------

const todos: Composer = (kind, events, today) => {
  const jobs = events.map((e) => text(e.data.name)).filter(Boolean)
  const when = (e: QueuedEvent) => {
    const due = text(e.data.due_on)
    return due ? ` (${dayWords(due, today)})` : ''
  }
  const n = jobs.length
  switch (kind) {
    case 'assigned':
      return n === 1
        ? { title: 'New job for you', line: `${who(events)} added a job for you: ${jobs[0]}${when(events[0])}` }
        : { title: `${n} new jobs for you`, line: `${who(events)} added ${n} jobs for you: ${names(jobs)}` }
    case 'turn':
      return n === 1
        ? { title: 'Your turn', line: `Your turn: ${jobs[0]}${when(events[0])}` }
        : { title: 'Your turn', line: `Your turn: ${names(jobs)}` }
    case 'added':
      return n === 1
        ? { title: 'New job', line: `${who(events)} added a job: ${jobs[0]}` }
        : { title: `${n} new jobs`, line: `${who(events)} added ${n} jobs: ${names(jobs)}` }
    case 'finished':
      return { title: 'Job done', line: `${who(events)} finished ${names(jobs)}` }
    case 'today': {
      const due = events.flatMap((e) => (Array.isArray(e.data.today) ? e.data.today.map(text) : []))
      const late = events.flatMap((e) => (Array.isArray(e.data.late) ? e.data.late.map(text) : []))
      if (!due.length && !late.length) return null
      const parts = []
      if (due.length) parts.push(`Today: ${names(due)}.`)
      if (late.length) parts.push(`${late.length} running late: ${names(late, 2)}.`)
      return { title: 'Jobs for today', line: parts.join(' ') }
    }
    default:
      return null
  }
}

const COMPOSERS: Record<string, Composer> = { todos }

const MODULE_NAMES: Record<string, string> = {
  todos: 'To-dos',
  groceries: 'Groceries',
  wishlists: 'Wishes',
  recipes: 'Recipes',
  games: 'Games',
}

/** One part per module and kind, in the order they first happened. */
function parts(events: QueuedEvent[], today: string): { module: string; part: Part }[] {
  const groups = new Map<string, QueuedEvent[]>()
  for (const e of events) {
    const key = `${e.module}.${e.kind}`
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  const out: { module: string; part: Part }[] = []
  for (const group of groups.values()) {
    const { module, kind } = group[0]
    const composer = COMPOSERS[module]
    // A module that knows the kind may decide there's nothing to say; one
    // that doesn't (yet) gets a plain count, so nothing silently disappears.
    const part = composer
      ? composer(kind, group, today)
      : {
          title: MODULE_NAMES[module] ?? 'Nest',
          line: `${group.length} ${plural(group.length, 'update')} in ${MODULE_NAMES[module] ?? module}`,
        }
    if (part) out.push({ module, part })
  }
  return out
}

const clip = (s: string) => (s.length > MAX_BODY ? `${s.slice(0, MAX_BODY - 1)}…` : s)

/** The notification for one push, or null when there's nothing worth saying. */
export function compose(push: PushToSend, today: string): Message | null {
  const found = parts(push.events, today)
  if (!found.length) return null
  const modules = [...new Set(found.map((f) => f.module))]
  const url = modules.length === 1 ? `#/m/${modules[0]}` : '#/'

  if (push.push_kind === 'bundle' || push.push_kind === 'at') {
    const [first] = found
    return {
      title: found.length === 1 ? first.part.title : 'Nest',
      body: clip(found.map((f) => f.part.line).join('\n')),
      url,
      tag: `${push.topic}-${push.log_id}`,
    }
  }

  const title = push.push_kind === 'morning' ? 'Good morning' : 'Today in Nest'
  return {
    title,
    body: clip(found.map((f) => f.part.line).join('\n')),
    url,
    tag: push.push_kind,
  }
}

/** Today's date in Oslo, as 'YYYY-MM-DD'. */
export function osloToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Oslo' }).format(now)
}
