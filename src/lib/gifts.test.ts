import { describe, expect, test } from 'vitest'
import type { Occasion } from './api'
import { NO_WISH_FIELDS } from './live-list'
import { giftsBlurb, giftsLead, groupByPerson, initialsOf, nextOccasionText, peopleOf, tidyName } from './gifts'

const gift = (giftFor: string | null, extra: Partial<typeof NO_WISH_FIELDS & { created_at: string }> = {}) => ({
  ...NO_WISH_FIELDS,
  gift_for: giftFor,
  created_at: '2026-12-01T10:00:00Z',
  ...extra,
})

const christmas: Occasion = { id: 'xmas', name: 'Christmas', kind: 'christmas', for_person: null, month: 12, day: 24 }
const visit: Occasion = { id: 'visit', name: "Mum's visit", kind: 'other', for_person: null, month: 12, day: 10 }

describe('who a gift is for', () => {
  test('names are tidied and kept short', () => {
    expect(tidyName('  Mum   and Dad ')).toBe('Mum and Dad')
    expect(tidyName('   ')).toBeNull()
    expect(tidyName(null)).toBeNull()
    expect(tidyName('x'.repeat(50))).toHaveLength(40)
  })

  test('names given before: most used first, then newest, one per person', () => {
    const items = [
      gift('Ole', { created_at: '2026-11-01T00:00:00Z' }),
      gift('mum', { created_at: '2026-11-02T00:00:00Z' }),
      gift('Mum', { created_at: '2026-11-05T00:00:00Z' }),
      gift('Ayse', { created_at: '2026-11-10T00:00:00Z' }),
      gift(null),
    ]
    expect(peopleOf(items)).toEqual(['Mum', 'Ayse', 'Ole'])
  })

  test('initials for the badge', () => {
    expect(initialsOf('Mum and Dad')).toBe('MD')
    expect(initialsOf('ole')).toBe('O')
    expect(initialsOf('Aunt Ayse Kaya')).toBe('AA')
  })
})

describe('grouping', () => {
  test('by person, A to Z, with a total each, the undecided last', () => {
    const groups = groupByPerson(
      [
        gift('Ole', { price: 200, currency: 'NOK' }),
        gift(null, { price: 50, currency: 'NOK' }),
        gift('ayse', { price: 10, currency: 'EUR' }),
        gift('Ayse', { price: 100, currency: 'NOK' }),
        gift('Ole'),
      ],
      { EUR: 11.5 },
    )
    expect(groups.map((g) => [g.person, g.gifts.length, g.total])).toEqual([
      ['ayse', 2, 'About 215 kr'],
      ['Ole', 2, '200 kr'],
      [null, 1, '50 kr'],
    ])
  })
})

describe('the words', () => {
  test('the lead', () => {
    expect(giftsLead([], {})).toBe('Presents for the people we love')
    expect(giftsLead([gift('Mum', { price: 300, currency: 'NOK' })], {})).toBe('1 gift for 1 person · 300 kr')
    expect(giftsLead([gift('Mum'), gift('mum'), gift('Ole'), gift(null)], {})).toBe('4 gifts for 2 people')
  })

  test('the next occasion close by with gifts still to buy', () => {
    const today = new Date(2026, 11, 2)
    const open = [gift('Mum', { occasion_id: 'xmas' }), gift('Ole', { occasion_id: 'xmas' }), gift('Mum', { occasion_id: 'xmas' })]
    expect(nextOccasionText(open, [christmas, visit], today)).toBe('Christmas in 22 days: 2 people still to buy for')
    expect(nextOccasionText([gift('Mum', { occasion_id: 'visit' })], [christmas, visit], today)).toBe("Mum's visit in 8 days: 1 gift still to buy")
    expect(nextOccasionText([gift('Mum')], [christmas], today)).toBeNull()
    expect(nextOccasionText(open, [christmas], new Date(2026, 9, 1))).toBeNull()
  })

  test('the Home card', () => {
    expect(giftsBlurb(0)).toBeNull()
    expect(giftsBlurb(1)).toBe('1 gift to buy')
    expect(giftsBlurb(3)).toBe('3 gifts to buy')
  })
})
