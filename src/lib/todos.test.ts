import { describe, expect, test } from 'vitest'
import {
  addMonths,
  dayLabel,
  dayOf,
  groupJobs,
  isMine,
  jobFields,
  nextDue,
  nextTurn,
  readJob,
  repeatLabel,
  seeYou,
  tickChange,
  todayBlurb,
  todayCounts,
  weekday,
  weekendOf,
  type GroupJob,
} from './todos'
import { NO_JOB_FIELDS } from './live-list'

// Wednesday 2 December 2026.
const WED = '2026-12-02'
const PEOPLE = [
  { id: 'u-radek', username: 'radek', display_name: 'Radek' },
  { id: 'u-didem', username: 'didem', display_name: 'Didem' },
]

const read = (text: string, today = WED, ignore: Parameters<typeof readJob>[3] = []) => readJob(text, today, PEOPLE, ignore)

describe('days', () => {
  test('weeks start on Monday', () => {
    expect(weekday('2026-11-30')).toBe(0)
    expect(weekday(WED)).toBe(2)
    expect(weekday('2026-12-06')).toBe(6)
  })

  test('the day a moment falls on uses the phone’s own clock', () => {
    expect(dayOf(new Date(2026, 11, 2, 23, 59))).toBe(WED)
    expect(dayOf(new Date(2026, 11, 3, 0, 1))).toBe('2026-12-03')
  })

  test('a month on keeps the day, or takes the last day of a short month', () => {
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29')
    expect(addMonths('2026-11-30', 14)).toBe('2028-01-30')
  })

  test('the weekend is this coming Saturday, or today at the weekend', () => {
    expect(weekendOf(WED)).toBe('2026-12-05')
    expect(weekendOf('2026-12-05')).toBe('2026-12-05')
    expect(weekendOf('2026-12-06')).toBe('2026-12-06')
  })
})

describe('reading what was typed', () => {
  test.each([
    ['Paint the shed', 'Paint the shed', null],
    ['Call the dentist tomorrow', 'Call the dentist', '2026-12-03'],
    ['Tomorrow call mum', 'Call mum', '2026-12-03'],
    ['Fix the tap friday', 'Fix the tap', '2026-12-04'],
    ['Fix the tap Friday.', 'Fix the tap', '2026-12-04'],
    ['Fix the tap fri', 'Fix the tap', '2026-12-04'],
    ['Send the forms by thursday', 'Send the forms', '2026-12-03'],
    ['Water plants wednesday', 'Water plants', WED],
    ['Water plants next wednesday', 'Water plants', '2026-12-09'],
    ['Book flights next week', 'Book flights', '2026-12-07'],
    ['Clean the car at the weekend', 'Clean the car', '2026-12-05'],
    ['Wrap presents this weekend', 'Wrap presents', '2026-12-05'],
    ['Post the letter today', 'Post the letter', WED],
    ['Renew passport in 2 weeks', 'Renew passport', '2026-12-16'],
    ['Return the parcel in three days', 'Return the parcel', '2026-12-05'],
    ['Pay rent on the 1st', 'Pay rent', '2027-01-01'],
    ['Pay the gym on the 2nd', 'Pay the gym', WED],
    ['Insurance on the 31st', 'Insurance', '2026-12-31'],
  ])('“%s” is “%s”, due %s', (text, name, due) => {
    expect(read(text)).toMatchObject({ name, due_on: due, repeat: null, assigned_to: null })
  })

  test.each([
    ['Hoover every saturday', 'Hoover', '2026-12-05', 1, 'week'],
    ['Hoover every Saturday', 'Hoover', '2026-12-05', 1, 'week'],
    ['Water plants every wednesday', 'Water plants', WED, 1, 'week'],
    ['Bins every other monday', 'Bins', '2026-12-07', 2, 'week'],
    ['Bins every 2 weeks', 'Bins', WED, 2, 'week'],
    ['Feed the fish every day', 'Feed the fish', WED, 1, 'day'],
    ['Feed the fish daily', 'Feed the fish', WED, 1, 'day'],
    ['Change sheets weekly', 'Change sheets', WED, 1, 'week'],
    ['Check the smoke alarm every 6 months', 'Check the smoke alarm', WED, 6, 'month'],
    ['Pay rent on the 1st of every month', 'Pay rent', '2027-01-01', 1, 'month'],
    ['Pay rent every month on the 1st', 'Pay rent', '2027-01-01', 1, 'month'],
    ['Pay rent on the 1st every month', 'Pay rent', '2027-01-01', 1, 'month'],
    ['Big shop every weekend', 'Big shop', '2026-12-05', 1, 'week'],
  ])('“%s” is “%s” from %s, every %i %s', (text, name, due, every, unit) => {
    expect(read(text)).toMatchObject({ name, due_on: due, repeat: { every, unit } })
  })

  test('a repeat that starts from a given day', () => {
    expect(read('Bins every 2 weeks from friday')).toMatchObject({
      name: 'Bins',
      due_on: '2026-12-04',
      repeat: { every: 2, unit: 'week' },
    })
    expect(read('Gym every monday starting next week')).toMatchObject({ name: 'Gym', due_on: '2026-12-07' })
    expect(read('Bins friday every 2 weeks')).toMatchObject({
      name: 'Bins',
      due_on: '2026-12-04',
      repeat: { every: 2, unit: 'week' },
    })
  })

  test('@name makes it for one of us, by username or name, anywhere in the text', () => {
    expect(read('Bins every 2 weeks @radek')).toMatchObject({ name: 'Bins', assigned_to: 'u-radek' })
    expect(read('@Didem call the plumber tomorrow')).toMatchObject({
      name: 'Call the plumber',
      assigned_to: 'u-didem',
      due_on: '2026-12-03',
    })
    expect(read('Email @someone about it')).toMatchObject({ name: 'Email @someone about it', assigned_to: null })
    expect(read('Call the plumber tomorrow @bob')).toMatchObject({
      name: 'Call the plumber @bob',
      due_on: '2026-12-03',
      assigned_to: null,
    })
  })

  test('the chips show the words each piece came from', () => {
    expect(read('Bins friday every 2 weeks @radek')?.words).toEqual({
      who: '@radek',
      repeat: 'every 2 weeks',
      due: 'friday',
    })
  })

  test('a word in the middle of a name is left alone', () => {
    expect(read('Fix Friday’s lamp')).toMatchObject({ name: 'Fix Friday’s lamp', due_on: null })
    expect(read('Buy a weekly planner for mum')).toMatchObject({ name: 'Buy a weekly planner for mum', repeat: null })
  })

  test('sat and sun are words, not days', () => {
    expect(read('Clean the sun lounger')).toMatchObject({ due_on: null })
    expect(read('Put the cover on the sun')).toMatchObject({ name: 'Put the cover on the sun', due_on: null })
  })

  test('only a date is not a job, so it stays the name', () => {
    expect(read('Tomorrow')).toMatchObject({ name: 'Tomorrow', due_on: null })
    expect(read('  ')).toBeNull()
  })

  test('a chip tapped away puts its words back into the name', () => {
    expect(read('Clean the car at the weekend', WED, ['due'])).toMatchObject({
      name: 'Clean the car at the weekend',
      due_on: null,
    })
    expect(read('Bins every 2 weeks @radek', WED, ['who'])).toMatchObject({
      name: 'Bins @radek',
      assigned_to: null,
      repeat: { every: 2, unit: 'week' },
    })
    expect(read('Hoover every saturday', WED, ['repeat'])).toMatchObject({
      name: 'Hoover every saturday',
      due_on: null,
      repeat: null,
    })
  })

  test('the name gets a capital first letter and single spaces', () => {
    expect(read('  fix   the   tap  ')?.name).toBe('Fix the tap')
  })

  test('the columns for what was read; taking turns only with a repeat', () => {
    const bins = read('Bins every 2 weeks @radek')
    expect(bins && jobFields(bins, true)).toEqual({
      due_on: WED,
      assigned_to: 'u-radek',
      repeat_every: 2,
      repeat_unit: 'week',
      take_turns: true,
      last_done_at: null,
    })
    const shed = read('Paint the shed')
    expect(shed && jobFields(shed, true)).toEqual(NO_JOB_FIELDS)
  })
})

describe('repeating jobs', () => {
  test('a weekly job done on the day comes back a week later', () => {
    expect(nextDue('2026-12-05', 1, 'week', '2026-12-05')).toBe('2026-12-12')
  })

  test('done early, it counts on from the day it was due', () => {
    expect(nextDue('2026-12-05', 1, 'week', '2026-12-03')).toBe('2026-12-12')
  })

  test('done late, it skips to the next day still ahead', () => {
    expect(nextDue('2026-11-07', 1, 'week', WED)).toBe('2026-12-05')
    expect(nextDue('2026-11-28', 1, 'week', '2026-12-05')).toBe('2026-12-12')
  })

  test('every few days and every few weeks', () => {
    expect(nextDue(WED, 3, 'day', WED)).toBe('2026-12-05')
    expect(nextDue(WED, 2, 'week', WED)).toBe('2026-12-16')
  })

  test('months keep the day they were first due on', () => {
    expect(nextDue('2027-01-31', 1, 'month', '2027-01-31')).toBe('2027-02-28')
    expect(nextDue('2027-01-31', 1, 'month', '2027-03-01')).toBe('2027-03-31')
    expect(nextDue('2026-12-01', 3, 'month', WED)).toBe('2027-03-01')
  })

  test('a repeat with no day counts from today', () => {
    expect(nextDue(null, 1, 'week', WED)).toBe('2026-12-09')
  })

  test('taking turns hands it to the other one of us', () => {
    expect(nextTurn('u-radek', PEOPLE, 'u-radek')).toBe('u-didem')
    expect(nextTurn('u-didem', PEOPLE, 'u-radek')).toBe('u-radek')
    expect(nextTurn(null, PEOPLE, 'u-radek')).toBe('u-didem')
    expect(nextTurn('u-radek', [PEOPLE[0]], 'u-radek')).toBe('u-radek')
  })
})

describe('ticking', () => {
  const NOW = new Date('2026-12-02T12:00:00Z')
  const DONE = { last_done_at: NOW.toISOString() }

  const job = { ...NO_JOB_FIELDS, got: 0 }

  test('a one-off job is done, and undo un-ticks it', () => {
    expect(tickChange({ ...job, due_on: WED }, WED, PEOPLE, 'u-radek')).toEqual({
      change: { got: 1 },
      undo: { got: 0 },
      repeats: false,
    })
  })

  test('a repeating job moves on instead of being done', () => {
    const hoover = { ...job, due_on: '2026-12-05', repeat_every: 1, repeat_unit: 'week' as const }
    expect(tickChange(hoover, WED, PEOPLE, 'u-radek', NOW)).toEqual({
      change: { due_on: '2026-12-12', ...DONE },
      undo: { due_on: '2026-12-05', last_done_at: null },
      repeats: true,
    })
  })

  test('and goes to the other person when we take turns', () => {
    const bins = {
      ...job,
      due_on: WED,
      assigned_to: 'u-didem',
      repeat_every: 2,
      repeat_unit: 'week' as const,
      take_turns: true,
    }
    expect(tickChange(bins, WED, PEOPLE, 'u-radek', NOW)).toEqual({
      change: { due_on: '2026-12-16', assigned_to: 'u-radek', ...DONE },
      undo: { due_on: WED, assigned_to: 'u-didem', last_done_at: null },
      repeats: true,
    })
  })
})

describe('sorting into days', () => {
  const NOW = new Date('2026-12-02T12:00:00Z')
  let n = 0
  const job = (due_on: string | null, extra: Partial<GroupJob> = {}): GroupJob => ({
    ...NO_JOB_FIELDS,
    id: `job-${++n}`,
    got: 0,
    quantity: 1,
    done_at: null,
    created_at: `2026-11-${String(10 + n).padStart(2, '0')}T10:00:00Z`,
    due_on,
    ...extra,
  })

  test('jobs fall into their groups, in order, with empty groups left out', () => {
    const jobs = [
      job(null),
      job('2026-12-20'),
      job('2026-12-06'),
      job('2026-12-04'),
      job('2026-12-03'),
      job(WED),
      job('2026-11-30'),
      job(WED, { got: 1, done_at: '2026-12-01T09:00:00Z' }),
    ]
    expect(groupJobs(jobs, WED, NOW).map((g) => [g.title, g.jobs.map((j) => j.due_on)])).toEqual([
      ['Running late', ['2026-11-30']],
      ['Today', [WED]],
      ['Tomorrow', ['2026-12-03']],
      ['This week', ['2026-12-04', '2026-12-06']],
      ['Later', ['2026-12-20']],
      ['Someday', [null]],
      ['Done this week', [WED]],
    ])
  })

  test('on a Sunday, the week is over: Monday is tomorrow and the rest is later', () => {
    const groups = groupJobs([job('2026-12-07'), job('2026-12-08')], '2026-12-06', NOW)
    expect(groups.map((g) => g.key)).toEqual(['tomorrow', 'later'])
  })

  test('within a day, the oldest job comes first; done jobs newest first', () => {
    const a = job(WED)
    const b = job(WED)
    const old = job(null, { got: 1, done_at: '2026-11-30T09:00:00Z' })
    const recent = job(null, { got: 1, done_at: '2026-12-02T09:00:00Z' })
    const groups = groupJobs([b, recent, a, old], WED, NOW)
    expect(groups.find((g) => g.key === 'today')?.jobs).toEqual([a, b])
    expect(groups.find((g) => g.key === 'done')?.jobs).toEqual([recent, old])
  })

  test('jobs done more than a week ago are hidden', () => {
    const groups = groupJobs([job(null, { got: 1, done_at: '2026-11-24T09:00:00Z' })], WED, NOW)
    expect(groups).toEqual([])
  })

  test('“Just mine” shows my jobs and ones for either of us', () => {
    expect(isMine({ assigned_to: 'u-radek' }, 'u-radek')).toBe(true)
    expect(isMine({ assigned_to: null }, 'u-radek')).toBe(true)
    expect(isMine({ assigned_to: 'u-didem' }, 'u-radek')).toBe(false)
  })

  test('the Home card counts today and late, not done or later', () => {
    const counts = todayCounts(
      [job(WED), job(WED), job('2026-11-30'), job('2026-12-03'), job(WED, { got: 1, done_at: NOW.toISOString() })],
      WED,
    )
    expect(counts).toEqual({ today: 2, late: 1 })
    expect(todayBlurb(counts)).toBe('2 for today · 1 running late')
    expect(todayBlurb({ today: 0, late: 0 })).toBe('All done for today')
  })
})

describe('words on screen', () => {
  test('days near today by name, further away by date', () => {
    expect(dayLabel(WED, WED)).toBe('Today')
    expect(dayLabel('2026-12-03', WED)).toBe('Tomorrow')
    expect(dayLabel('2026-12-01', WED)).toBe('Yesterday')
    expect(dayLabel('2026-12-05', WED)).toBe('Saturday')
    expect(dayLabel('2026-12-09', WED)).toBe('Wed 9 Dec')
    expect(dayLabel('2026-11-27', WED)).toBe('Fri 27 Nov')
    expect(dayLabel('2027-01-01', WED)).toBe('Fri 1 Jan 2027')
  })

  test('where a repeating job went', () => {
    expect(seeYou('2026-12-03', WED)).toBe('See you tomorrow')
    expect(seeYou('2026-12-05', WED)).toBe('See you Saturday')
    expect(seeYou('2026-12-16', WED)).toBe('See you on Wed 16 Dec')
  })

  test('repeats', () => {
    expect(repeatLabel(1, 'day')).toBe('Every day')
    expect(repeatLabel(1, 'week')).toBe('Every week')
    expect(repeatLabel(2, 'week')).toBe('Every 2 weeks')
    expect(repeatLabel(6, 'month')).toBe('Every 6 months')
  })
})
