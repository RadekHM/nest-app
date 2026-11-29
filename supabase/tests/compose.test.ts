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

describe('anything else', () => {
  test('a module without its own words still says something', () => {
    const e = { module: 'groceries', kind: 'added', actor: 'Didem', data: {} }
    expect(compose(push([e, e]), TODAY)).toMatchObject({ title: 'Groceries', body: '2 updates in Groceries', url: '#/m/groceries' })
  })

  test('nothing to say means no push', () => {
    const empty = { module: 'todos', kind: 'today', actor: null, data: { today: [], late: [] } }
    expect(compose(push([empty], 'morning'), TODAY)).toBeNull()
  })

  test('two modules in one summary open Home', () => {
    const msg = compose(push([job('Bins', 'added'), { module: 'games', kind: 'x', actor: null, data: {} }], 'evening'), TODAY)
    expect(msg?.url).toBe('#/')
  })

  test('long bodies are cut to fit', () => {
    const many = Array.from({ length: 40 }, (_, i) => ({ module: `m${i}`, kind: 'x', actor: null, data: {} }))
    expect(compose(push(many, 'evening'), TODAY)!.body.length).toBeLessThanOrEqual(300)
  })
})
