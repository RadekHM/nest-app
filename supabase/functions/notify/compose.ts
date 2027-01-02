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

// ---------------------------------------------------------------------------
// Groceries
// ---------------------------------------------------------------------------

/** "Groceries", or the list's own name, said the way a sentence needs it. */
const listName = (e: QueuedEvent) => text(e.data.list) || 'Groceries'

const groceries: Composer = (kind, events) => {
  switch (kind) {
    case 'while_shopping': {
      const things = events.map((e) => text(e.data.name)).filter(Boolean)
      return { title: 'While you shop', line: `${who(events)} added ${names(things, 4)}` }
    }
    case 'added': {
      // One line per list, in the order things were added.
      const lists = new Map<string, string[]>()
      for (const e of events) lists.set(listName(e), [...(lists.get(listName(e)) ?? []), text(e.data.name)])
      const lines = [...lists].map(
        ([list, things]) => `${who(events)} added ${things.length} ${plural(things.length, 'thing')} to ${list}: ${names(things)}`,
      )
      return { title: lists.size === 1 ? [...lists.keys()][0] : 'Shopping lists', line: lines.join('\n') }
    }
    case 'done': {
      const lines = events.map((e) => {
        const found = Number(e.data.found) || 0
        const missing = Array.isArray(e.data.missing) ? e.data.missing.map(text) : []
        const missingCount = Number(e.data.missing_count) || missing.length
        const where = listName(e) === 'Groceries' ? 'is done shopping' : `finished ${listName(e)}`
        const basket = `${found} ${plural(found, 'thing')} in the basket`
        const notFound = missingCount
          ? `, ${missingCount} not found (${names(missing, 3)}${missingCount > missing.length ? ', …' : ''})`
          : ', everything found'
        return `${e.actor ?? 'Someone'} ${where}: ${basket}${notFound}`
      })
      return { title: 'Shopping done', line: lines.join('\n') }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Games (never the word or the champion: a locked phone shows these)
// ---------------------------------------------------------------------------

const games: Composer = (kind, events) => {
  const last = events[events.length - 1]
  switch (kind) {
    case 'drawing':
      return { title: 'Doodle', line: `${who(events)} drew something for you. Can you guess it?` }
    case 'guessed': {
      if (last.data.won !== true) return { title: 'Doodle', line: `${who(events)} ran out of guesses on your drawing` }
      const tries = Number(last.data.tries) || 1
      return { title: 'Doodle', line: `${who(events)} guessed your drawing in ${tries} ${plural(tries, 'try', 'tries')}` }
    }
    case 'champ_solved': {
      const n = Number(last.data.guesses) || 1
      return { title: 'Daily Champ', line: `${who(events)} found today's champion in ${n} ${plural(n, 'guess', 'guesses')}. Your turn!` }
    }
    case 'today': {
      const parts = []
      if (last.data.draw === true) parts.push('Your turn to draw in Doodle today.')
      if (last.data.champ === true) parts.push('A new champion is up.')
      return parts.length ? { title: 'Games', line: parts.join(' ') } : null
    }
    case 'reminder': {
      const move =
        last.data.move === 'guess' ? "Today's drawing is waiting for your guess." : "Your turn to draw: today's Doodle is waiting."
      const streak = last.data.streak === true ? ' Finish before midnight to keep your streak.' : ''
      return { title: 'Doodle', line: `${move}${streak}` }
    }
    case 'champ_result': {
      const mine = Number(last.data.mine) || 0
      const theirs = Number(last.data.theirs) || 0
      const score = `(${mine} vs ${theirs} ${plural(theirs, 'guess', 'guesses')})`
      if (last.data.result === 'draw') return { title: 'Daily Champ', line: `Daily Champ: a draw today ${score}` }
      if (last.data.result === 'nobody') return { title: 'Daily Champ', line: "Daily Champ: neither of you found today's champion" }
      if (last.data.result === 'won') return { title: 'Daily Champ', line: `Daily Champ: you won today ${score}` }
      return { title: 'Daily Champ', line: `Daily Champ: ${text(last.data.other) || 'the other player'} won today ${score}` }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Wishes (never a surprise to the person it's for: the database sees to who
// gets what, so these only word it)
// ---------------------------------------------------------------------------

interface WishPerson {
  name: string
  wishes: number
  must: number
}

const wishlists: Composer = (kind, events) => {
  const things = [...new Set(events.map((e) => text(e.data.name)).filter(Boolean))]
  const n = things.length
  switch (kind) {
    case 'added': {
      const must = events.filter((e) => Number(e.data.love) === 3).length
      const mustText = must ? ` (${must} must ${plural(must, 'have', 'haves')})` : ''
      return n === 1
        ? { title: 'New wish', line: `${who(events)} added a wish${mustText}: ${things[0]}` }
        : { title: 'New wishes', line: `${who(events)} added ${n} wishes${mustText}: ${names(things)}` }
    }
    case 'ours':
      return { title: 'Ours', line: `${who(events)} added to Ours: ${names(things)}` }
    case 'tomorrow': {
      const lines = events.map((e) => {
        const people = Array.isArray(e.data.people) ? (e.data.people as WishPerson[]) : []
        const parts = [`${text(e.data.occasion) || 'A special day'} is tomorrow.`]
        for (const p of people) {
          const wishes = Number(p.wishes) || 0
          const must = Number(p.must) || 0
          if (!wishes) parts.push(`${p.name} hasn't wished for anything yet.`)
          else parts.push(`${p.name} has ${wishes} ${plural(wishes, 'wish', 'wishes')}${must ? `, ${must} must ${plural(must, 'have', 'haves')}` : ''}.`)
        }
        const surprises = Number(e.data.surprises) || 0
        if (surprises) parts.push(`${surprises} ${plural(surprises, 'surprise')} still to buy.`)
        return parts.join(' ')
      })
      return { title: 'Tomorrow', line: lines.join('\n') }
    }
    case 'today': {
      const lines = events.map((e) => {
        const name = text(e.data.occasion) || 'A special day'
        switch (e.data.occasion_kind) {
          case 'birthday':
            return e.data.mine === true ? 'Happy birthday!' : `It's ${name} today.`
          case 'christmas':
            return `Merry ${name}!`
          case 'anniversary':
            return 'Happy anniversary!'
          default:
            return `Today: ${name}`
        }
      })
      const title = events.length === 1 ? text(events[0].data.occasion) || 'Nest' : 'Today'
      return { title, line: lines.join('\n') }
    }
    default:
      return null
  }
}

// ---------------------------------------------------------------------------
// Recipes
// ---------------------------------------------------------------------------

const recipes: Composer = (kind, events) => {
  const titles = [...new Set(events.map((e) => text(e.data.title)).filter(Boolean))]
  const n = titles.length
  if (!n) return null
  switch (kind) {
    case 'added':
      return n === 1
        ? { title: 'New recipe', line: `${who(events)} added a recipe: ${titles[0]}` }
        : { title: 'New recipes', line: `${who(events)} added ${n} recipes: ${names(titles)}` }
    case 'hearted':
      return n === 1
        ? { title: 'Recipes', line: `${who(events)} loved your ${titles[0]}` }
        : { title: 'Recipes', line: `${who(events)} loved ${n} of your recipes: ${names(titles)}` }
    case 'cooked':
      return { title: 'Recipes', line: `${who(events)} cooked your ${names(titles)}` }
    default:
      return null
  }
}

const COMPOSERS: Record<string, Composer> = { todos, groceries, games, wishlists, recipes }

const MODULE_NAMES: Record<string, string> = {
  todos: 'To-dos',
  groceries: 'Groceries',
  wishlists: 'Wishes',
  recipes: 'Recipes',
  games: 'Games',
  finances: 'Money',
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
