// @vitest-environment node
//
// The words on the lock screen, from what the queue hands the notify function.
import { describe, expect, test } from 'vitest'
import { compose, dayWords, names, osloToday, type PushToSend, type QueuedEvent } from '../functions/notify/compose'

const TODAY = '2026-12-01' // a Tuesday

const job = (name: string, kind = 'assigned', extra: Record<string, unknown> = {}, actor: string | null = 'Radek'): QueuedEvent => ({
  module: 'todos',
  kind,
  actor,
  data: { name, ...extra },
})
const push = (events: QueuedEvent[], push_kind: PushToSend['push_kind'] = 'bundle'): PushToSend => ({
  log_id: 7,
  recipient: 'didem',
  push_kind,
  topic: `${events[0].module}.${events[0].kind}`,
  events,
})

describe('helpers', () => {
  test('days read like people say them', () => {
    expect(dayWords('2026-12-01', TODAY)).toBe('today')
    expect(dayWords('2026-12-02', TODAY)).toBe('tomorrow')
    expect(dayWords('2026-11-30', TODAY)).toBe('yesterday')
    expect(dayWords('2026-12-03', TODAY)).toBe('Thursday')
    expect(dayWords('2026-12-08', TODAY)).toBe('8 Dec')
    expect(dayWords('2027-01-04', TODAY)).toBe('4 Jan')
  })

  test('lists of names stay short', () => {
    expect(names(['Bins'])).toBe('Bins')
    expect(names(['Bins', 'Milk'])).toBe('Bins and Milk')
    expect(names(['Bins', 'Milk', 'Eggs'])).toBe('Bins, Milk and Eggs')
    expect(names(['Bins', 'Milk', 'Eggs', 'Rice', 'Feta'])).toBe('Bins, Milk, Eggs and 2 more')
  })

  test("today's date is Oslo's, not the server's", () => {
    // 23:30 UTC on 1 Dec is already 2 Dec in Oslo.
    expect(osloToday(new Date('2026-12-01T23:30:00Z'))).toBe('2026-12-02')
    expect(osloToday(new Date('2026-12-01T22:30:00Z'))).toBe('2026-12-01')
  })
})

describe('To-dos', () => {
  test('one job for you', () => {
    expect(compose(push([job('Call the dentist', 'assigned', { due_on: '2026-12-02' })]), TODAY)).toEqual({
      title: 'New job for you',
      body: 'Radek added a job for you: Call the dentist (tomorrow)',
      url: '#/m/todos',
      tag: 'todos.assigned-7',
    })
  })

  test('several jobs for you join into one', () => {
    const msg = compose(push([job('Call the dentist'), job('Fix the shelf')]), TODAY)
    expect(msg).toMatchObject({ title: '2 new jobs for you', body: 'Radek added 2 jobs for you: Call the dentist and Fix the shelf' })
  })

  test('your turn on a chore', () => {
    expect(compose(push([job('Bins', 'turn', { due_on: '2026-12-03' })]), TODAY)).toMatchObject({
      title: 'Your turn',
      body: 'Your turn: Bins (Thursday)',
    })
  })

  test('the morning push lists today and the late jobs', () => {
    const today = { module: 'todos', kind: 'today', actor: null, data: { today: ['Bins', 'Call the dentist'], late: ['Fix the shelf'] } }
    expect(compose(push([today], 'morning'), TODAY)).toEqual({
      title: 'Good morning',
      body: 'Today: Bins and Call the dentist. 1 running late: Fix the shelf.',
      url: '#/m/todos',
      tag: 'morning',
    })
  })

  test('the morning push also carries what waited overnight, one line each', () => {
    const today = { module: 'todos', kind: 'today', actor: null, data: { today: ['Bins'], late: [] } }
    const msg = compose(push([job('Call the dentist'), today], 'morning'), TODAY)
    expect(msg?.body).toBe('Radek added a job for you: Call the dentist\nToday: Bins.')
  })

  test('the evening push sums up the day', () => {
    const msg = compose(
      push([job('Clean the oven', 'added', {}, 'Didem'), job('Fix the shelf', 'finished', {}, 'Didem')], 'evening'),
      TODAY,
    )
    expect(msg).toEqual({
      title: 'Today in Nest',
      body: 'Didem added a job: Clean the oven\nDidem finished Fix the shelf',
      url: '#/m/todos',
      tag: 'evening',
    })
  })
})

describe('Groceries', () => {
  const g = (kind: string, data: Record<string, unknown>, actor = 'Didem'): QueuedEvent => ({ module: 'groceries', kind, actor, data })

  test('things added while you shop', () => {
    const msg = compose(push([g('while_shopping', { name: 'Oat milk' }), g('while_shopping', { name: 'Lemons' })]), TODAY)
    expect(msg).toMatchObject({ title: 'While you shop', body: 'Didem added Oat milk and Lemons', url: '#/m/groceries' })
  })

  test('things gathered over 10 minutes, one line per list', () => {
    const msg = compose(
      push([
        g('added', { name: 'Eggs', list: 'Groceries' }),
        g('added', { name: 'Feta', list: 'Groceries' }),
        g('added', { name: 'Screws', list: 'Hardware' }),
      ]),
      TODAY,
    )
    expect(msg).toMatchObject({
      title: 'Shopping lists',
      body: 'Didem added 2 things to Groceries: Eggs and Feta\nDidem added 1 thing to Hardware: Screws',
    })
  })

  test('a list is cleared', () => {
    const done = g('done', { list: 'Groceries', found: 12, missing: ['Feta', 'Dill'], missing_count: 2 }, 'Radek')
    expect(compose(push([done]), TODAY)).toMatchObject({
      title: 'Shopping done',
      body: 'Radek is done shopping: 12 things in the basket, 2 not found (Feta and Dill)',
    })
    const all = g('done', { list: 'Hardware', found: 1, missing: [], missing_count: 0 }, 'Radek')
    expect(compose(push([all]), TODAY)?.body).toBe('Radek finished Hardware: 1 thing in the basket, everything found')
  })
})

describe('Games', () => {
  const g = (kind: string, data: Record<string, unknown> = {}, actor: string | null = 'Didem'): QueuedEvent => ({
    module: 'games',
    kind,
    actor,
    data,
  })

  test('your move', () => {
    expect(compose(push([g('drawing')]), TODAY)?.body).toBe('Didem drew something for you. Can you guess it?')
    expect(compose(push([g('guessed', { won: true, tries: 3 })]), TODAY)?.body).toBe('Didem guessed your drawing in 3 tries')
    expect(compose(push([g('guessed', { won: true, tries: 1 })]), TODAY)?.body).toBe('Didem guessed your drawing in 1 try')
    expect(compose(push([g('guessed', { won: false, tries: 10 })]), TODAY)?.body).toBe('Didem ran out of guesses on your drawing')
    expect(compose(push([g('champ_solved', { guesses: 4 })]), TODAY)?.body).toBe(
      "Didem found today's champion in 4 guesses. Your turn!",
    )
  })

  test('the morning line and the 21:00 reminder', () => {
    expect(compose(push([g('today', { draw: true, champ: true }, null)], 'morning'), TODAY)?.body).toBe(
      'Your turn to draw in Doodle today. A new champion is up.',
    )
    expect(compose(push([g('today', { draw: false, champ: false }, null)], 'morning'), TODAY)).toBeNull()
    expect(compose(push([g('reminder', { move: 'guess', streak: true }, null)], 'at'), TODAY)).toMatchObject({
      title: 'Doodle',
      body: "Today's drawing is waiting for your guess. Finish before midnight to keep your streak.",
    })
  })

  test('who won Daily Champ', () => {
    const r = (result: string) => g('champ_result', { result, mine: 3, theirs: 5, other: 'Didem' }, null)
    expect(compose(push([r('won')], 'evening'), TODAY)?.body).toBe('Daily Champ: you won today (3 vs 5 guesses)')
    expect(compose(push([r('lost')], 'evening'), TODAY)?.body).toBe('Daily Champ: Didem won today (3 vs 5 guesses)')
    expect(compose(push([r('nobody')]), TODAY)?.body).toBe("Daily Champ: neither of you found today's champion")
  })
})

describe('Wishes', () => {
  const w = (kind: string, data: Record<string, unknown>, actor: string | null = 'Didem'): QueuedEvent => ({
    module: 'wishlists',
    kind,
    actor,
    data,
  })

  test('new wishes, with how many are must-haves', () => {
    expect(compose(push([w('added', { name: 'Scarf', love: 2 })], 'evening'), TODAY)?.body).toBe('Didem added a wish: Scarf')
    expect(compose(push([w('added', { name: 'Bag', love: 3 }), w('added', { name: 'Scarf', love: 2 })], 'evening'), TODAY)?.body).toBe(
      'Didem added 2 wishes (1 must have): Bag and Scarf',
    )
    expect(compose(push([w('ours', { name: 'Robot vacuum' }, 'Radek')], 'evening'), TODAY)?.body).toBe('Radek added to Ours: Robot vacuum')
  })

  test('the evening before a special day', () => {
    const tomorrow = w(
      'tomorrow',
      { occasion: "Didem's birthday", people: [{ name: 'Didem', wishes: 5, must: 2 }], surprises: 1 },
      null,
    )
    expect(compose(push([tomorrow], 'evening'), TODAY)?.body).toBe(
      "Didem's birthday is tomorrow. Didem has 5 wishes, 2 must haves. 1 surprise still to buy.",
    )
    const empty = w('tomorrow', { occasion: 'Christmas', people: [{ name: 'Radek', wishes: 0, must: 0 }], surprises: 0 }, null)
    expect(compose(push([empty], 'evening'), TODAY)?.body).toBe("Christmas is tomorrow. Radek hasn't wished for anything yet.")
  })

  test('09:00 on the day', () => {
    const day = (occasion: string, occasion_kind: string, mine = false) =>
      compose(push([w('today', { occasion, occasion_kind, mine }, null)], 'at'), TODAY)
    expect(day("Didem's birthday", 'birthday', true)).toMatchObject({ title: "Didem's birthday", body: 'Happy birthday!' })
    expect(day("Didem's birthday", 'birthday')?.body).toBe("It's Didem's birthday today.")
    expect(day('Christmas', 'christmas')?.body).toBe('Merry Christmas!')
    expect(day('Our anniversary', 'anniversary')?.body).toBe('Happy anniversary!')
    expect(day("Mum's visit", 'other')?.body).toBe("Today: Mum's visit")
  })
})

describe('Recipes', () => {
  const r = (kind: string, title: string, actor = 'Radek'): QueuedEvent => ({ module: 'recipes', kind, actor, data: { title } })

  test('new recipes, hearts and cooking', () => {
    expect(compose(push([r('added', 'Lahmacun', 'Didem'), r('added', 'Menemen', 'Didem')], 'evening'), TODAY)?.body).toBe(
      'Didem added 2 recipes: Lahmacun and Menemen',
    )
    expect(compose(push([r('hearted', 'Lahmacun'), r('hearted', 'Lahmacun')], 'evening'), TODAY)?.body).toBe('Radek loved your Lahmacun')
    expect(compose(push([r('cooked', 'Menemen')], 'evening'), TODAY)?.body).toBe('Radek cooked your Menemen')
  })
})

describe('anything else', () => {
  test('a module without its own words still says something', () => {
    const e = { module: 'finances', kind: 'spent', actor: 'Didem', data: {} }
    expect(compose(push([e, e]), TODAY)).toMatchObject({ title: 'Money', body: '2 updates in Money', url: '#/m/finances' })
  })

  test('nothing to say means no push', () => {
    const empty = { module: 'todos', kind: 'today', actor: null, data: { today: [], late: [] } }
    expect(compose(push([empty], 'morning'), TODAY)).toBeNull()
  })

  test('two modules in one summary open Home', () => {
    const msg = compose(push([job('Bins', 'added'), { module: 'finances', kind: 'x', actor: null, data: {} }], 'evening'), TODAY)
    expect(msg?.url).toBe('#/')
  })

  test('long bodies are cut to fit', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ module: `m${i}`, kind: 'x', actor: null, data: {} }))
    expect(compose(push(many, 'evening'), TODAY)!.body.length).toBeLessThanOrEqual(300)
  })
})
