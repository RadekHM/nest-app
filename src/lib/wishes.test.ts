import { describe, expect, test } from 'vitest'
import type { Occasion, WishClaim } from './api'
import { NO_WISH_FIELDS } from './live-list'
import {
  bottomRank,
  claimView,
  formatPrice,
  gotItThemselves,
  groupByLove,
  inNok,
  loveOf,
  moveWithin,
  nextStep,
  readAmount,
  readWish,
  shelfOf,
  shelfOrder,
  shopName,
  splitShelf,
  surprisesInProgress,
  totalOf,
  totalText,
  wishesBlurb,
  daysUntil,
  whenText,
  upcoming,
  suggestedName,
  giftsFor,
  giftsText,
  soonText,
  daysInMonth,
  nameFromLink,
} from './wishes'

const ME = 'u-radek'
const HER = 'u-didem'

const claim = (item_id: string, extra: Partial<WishClaim> = {}): WishClaim => ({
  item_id,
  claimed_by: ME,
  state: 'claimed',
  was_secret: false,
  given_at: null,
  created_at: '2026-11-28T10:00:00Z',
  occasion_id: null,
  ...extra,
})

describe('reading amounts', () => {
  test.each([
    ['1200', 1200],
    ['1 200', 1200],
    ['1.200', 1200],
    ['1,200', 1200],
    ['12 490', 12490],
    ['89.90', 89.9],
    ['89,90', 89.9],
    ['1.299,50', 1299.5],
    ['1200,-', 1200],
    ['5', 5],
  ])('%s is %s', (text, n) => {
    expect(readAmount(text)).toBe(n)
  })

  test.each(['', 'abc', '1,2345', '12.34.56'])('%s is not an amount', (text) => {
    expect(readAmount(text)).toBeNull()
  })
})

describe('reading what was typed', () => {
  test.each([
    ['Running shoes 1200 kr', 'Running shoes', 1200, 'NOK'],
    ['Running shoes 1 200 kr', 'Running shoes', 1200, 'NOK'],
    ['Running shoes 1200,-', 'Running shoes', 1200, 'NOK'],
    ['Running shoes kr 1200', 'Running shoes', 1200, 'NOK'],
    ['Running shoes 1200 NOK', 'Running shoes', 1200, 'NOK'],
    ['Running shoes 1200', 'Running shoes', 1200, 'NOK'],
    ['Lamp €89', 'Lamp', 89, 'EUR'],
    ['Lamp 89.90€', 'Lamp', 89.9, 'EUR'],
    ['Lamp 89 eur', 'Lamp', 89, 'EUR'],
    ['Lamp 89,90 euro', 'Lamp', 89.9, 'EUR'],
    ['Headphones $45', 'Headphones', 45, 'USD'],
    ['Headphones 45 usd', 'Headphones', 45, 'USD'],
    ['Headphones 45 dollars', 'Headphones', 45, 'USD'],
    ['€89 lamp', 'Lamp', 89, 'EUR'],
    ['2490 kr rug', 'Rug', 2490, 'NOK'],
  ])('%s', (text, name, price, currency) => {
    expect(readWish(text)).toMatchObject({ name, price, currency })
  })

  test('small bare numbers stay in the name', () => {
    expect(readWish('iPhone 15')).toMatchObject({ name: 'iPhone 15', price: null })
    expect(readWish('Airpods 2')).toMatchObject({ name: 'Airpods 2', price: null })
  })

  test('a price alone is not a wish', () => {
    expect(readWish('1200 kr')).toMatchObject({ name: '1200 kr', price: null })
    expect(readWish('   ')).toBeNull()
  })

  test('a pasted link is kept as the link, named after the shop', () => {
    expect(readWish('https://www.xxl.no/sko/123')).toMatchObject({
      name: 'Xxl.no',
      link: 'https://www.xxl.no/sko/123',
      words: { link: 'xxl.no' },
    })
    expect(readWish('Shoes https://www.xxl.no/sko/123 1200 kr')).toMatchObject({
      name: 'Shoes',
      link: 'https://www.xxl.no/sko/123',
      price: 1200,
    })
  })

  test('a link alone takes its name from the address when it can', () => {
    const komplett =
      'https://www.komplett.no/product/1345963/datautstyr/skrivereskannere/3d-printere/bambu-lab-p1s-combo-3d-skriver?queryid=28c7&utm_source=google'
    expect(readWish(komplett)).toMatchObject({ name: 'Bambu lab p1s combo 3d skriver', link: komplett, guessed: true })
    expect(readWish('Printer ' + komplett)).toMatchObject({ name: 'Printer', guessed: false })
  })

  test.each([
    ['https://www.ikea.com/no/en/p/billy-bookcase-white-00263850/', 'billy bookcase white'],
    ['https://www.amazon.de/Kindle-Paperwhite-Signature-Edition/dp/B0CFPJYX7P', 'Kindle Paperwhite Signature Edition'],
    ['https://www.elkjop.no/product/tv/sony-bravia-7-65%C2%A8-k65xr70/779543', 'sony bravia 7 65¨ k65xr70'],
    ['https://shop.no/vare/fin_lampe.html', 'fin lampe'],
    ['https://www.xxl.no/p/1234567', null],
    ['https://www.xxl.no/sko', null],
  ])('%s is named %s', (link, name) => {
    expect(nameFromLink(link)).toBe(name)
  })

  test('a chip tapped away leaves its words in the name', () => {
    expect(readWish('Running shoes 1200 kr', ['price'])).toMatchObject({ name: 'Running shoes 1200 kr', price: null })
    expect(readWish('Look https://a.no/x', ['link'])).toMatchObject({ name: 'Look https://a.no/x', link: null })
  })

  test('the chips show what was read', () => {
    expect(readWish('Lamp €89')?.words).toEqual({ price: '€89' })
  })

  test('names are cut to fit', () => {
    expect(readWish('x'.repeat(100))?.name).toHaveLength(80)
  })
})

describe('shops', () => {
  test.each([
    ['https://www.xxl.no/a', 'xxl.no'],
    ['https://m.ikea.com/no/no/p/x', 'ikea.com'],
    ['https://elkjop.no/', 'elkjop.no'],
    ['not a link', null],
  ])('%s', (link, shop) => {
    expect(shopName(link)).toBe(shop)
  })
})

describe('prices', () => {
  test('formats each currency its own way', () => {
    expect(formatPrice(1200, 'NOK')).toBe('1 200 kr')
    expect(formatPrice(89.9, 'EUR')).toBe('€89.90')
    expect(formatPrice(45, 'USD')).toBe('$45')
    expect(formatPrice(12, null)).toBe('12 kr')
  })

  test('converts to kroner when there is a rate', () => {
    expect(inNok(100, 'EUR', { EUR: 11.5 })).toBe(1150)
    expect(inNok(100, 'NOK', {})).toBe(100)
    expect(inNok(100, 'USD', { EUR: 11.5 })).toBeNull()
  })

  test('the total adds up kroner and converts the rest', () => {
    const total = totalOf(
      [
        { price: 1000, currency: 'NOK' },
        { price: 100, currency: 'EUR' },
        { price: null, currency: null },
      ],
      { EUR: 11.5 },
    )
    expect(total).toEqual({ nok: 2150, converted: true, extra: [] })
    expect(totalText(total)).toBe('About 2 150 kr')
  })

  test('prices with no rate yet are shown beside the total', () => {
    const total = totalOf(
      [
        { price: 1000, currency: 'NOK' },
        { price: 45, currency: 'USD' },
        { price: 5, currency: 'USD' },
      ],
      {},
    )
    expect(total.extra).toEqual([{ currency: 'USD', price: 50 }])
    expect(totalText(total)).toBe('1 000 kr + $50')
    expect(totalText(totalOf([{ price: 5, currency: 'USD' }], {}))).toBe('$5')
  })

  test('no prices, no total', () => {
    expect(totalText(totalOf([{ price: null, currency: null }], {}))).toBeNull()
  })
})

const wish = (id: string, love: number | null, rank: number | null, created = '2026-11-28T10:00:00Z') => ({
  ...NO_WISH_FIELDS,
  id,
  love,
  rank,
  created_at: created,
})

describe('priority and order', () => {
  test('no priority means want', () => {
    expect(loveOf({ love: null })).toBe(2)
    expect(loveOf({ love: 3 })).toBe(3)
  })

  test('must haves first, each group in its own order, new ones at the bottom', () => {
    const groups = groupByLove([
      wish('a', 1, null),
      wish('b', 3, 2),
      wish('c', 3, 1),
      wish('d', 3, null, '2026-11-28T09:00:00Z'),
      wish('e', 3, null, '2026-11-28T11:00:00Z'),
      wish('f', null, null),
    ])
    expect(groups.map((g) => [g.name, g.wishes.map((w) => w.id)])).toEqual([
      ['Must have', ['c', 'b', 'd', 'e']],
      ['Want', ['f']],
      ['Nice to have', ['a']],
    ])
    expect(shelfOrder([wish('x', 1, null), wish('y', 3, null)]).map((w) => w.id)).toEqual(['y', 'x'])
  })

  test('a new wish goes below the lowest one in its group', () => {
    expect(bottomRank([])).toBe(1)
    expect(bottomRank([wish('a', 2, 1), wish('b', 2, 3.5)])).toBe(4)
    expect(bottomRank([wish('a', 2, null)])).toBe(1)
  })

  test('a drag sets one rank, halfway between the new neighbours', () => {
    const group = [wish('a', 2, 1), wish('b', 2, 2), wish('c', 2, 3)]
    expect(moveWithin(group, 'c', 0)).toEqual([{ id: 'c', rank: 0 }])
    expect(moveWithin(group, 'c', 1)).toEqual([{ id: 'c', rank: 1.5 }])
    expect(moveWithin(group, 'a', 2)).toEqual([{ id: 'a', rank: 4 }])
    expect(moveWithin(group, 'b', 1)).toEqual([])
  })

  test('without ranks, the group is numbered afresh', () => {
    const group = [wish('a', 2, null, '1'), wish('b', 2, null, '2'), wish('c', 2, null, '3')]
    expect(moveWithin(group, 'c', 0)).toEqual([
      { id: 'c', rank: 1 },
      { id: 'a', rank: 2 },
      { id: 'b', rank: 3 },
    ])
  })
})

describe('shelves', () => {
  test('Ours, mine or theirs', () => {
    expect(shelfOf({ wish_for: null }, ME)).toBe('ours')
    expect(shelfOf({ wish_for: ME }, ME)).toBe('mine')
    expect(shelfOf({ wish_for: HER }, ME)).toBe('theirs')
  })

  const NOW = new Date('2026-12-30T12:00:00Z')
  const item = (id: string, done_at: string | null, wish_for: string | null = ME) => ({ id, done_at, wish_for })

  test('open wishes, recent Got it, and gifts from the last year', () => {
    const claims = new Map([
      ['gift', claim('gift', { claimed_by: HER, state: 'given', given_at: '2026-12-24T18:00:00Z' })],
      ['oldgift', claim('oldgift', { claimed_by: HER, state: 'given', given_at: '2025-12-24T18:00:00Z' })],
    ])
    const view = splitShelf(
      [
        item('open', null),
        item('got', '2026-12-20T10:00:00Z'),
        item('oldgot', '2026-11-01T10:00:00Z'),
        item('gift', '2026-12-24T18:00:00Z'),
        item('oldgift', '2025-12-24T18:00:00Z'),
      ],
      claims,
      NOW,
    )
    expect(view.open.map((w) => w.id)).toEqual(['open'])
    expect(view.gotIt.map((w) => w.id)).toEqual(['got'])
    expect(view.gifts.map((w) => w.id)).toEqual(['gift'])
  })
})

describe('surprises', () => {
  test('claimed, then bought, then given', () => {
    expect(nextStep('claimed')).toEqual({ state: 'bought', label: 'I bought it' })
    expect(nextStep('bought')).toEqual({ state: 'given', label: 'Given!' })
    expect(nextStep('given')).toBeNull()
  })

  test('how a claim looks to each of us', () => {
    expect(claimView({ wish_for: HER }, undefined, ME)).toEqual({ kind: 'none' })
    expect(claimView({ wish_for: HER }, claim('x'), ME).kind).toBe('mine')
    expect(claimView({ wish_for: null }, claim('x', { claimed_by: HER }), ME).kind).toBe('theirs')
    expect(claimView({ wish_for: ME }, claim('x', { claimed_by: HER, state: 'given' }), ME).kind).toBe('gift')
  })

  test('you hear when they got your surprise themselves', () => {
    const done = { done_at: '2026-12-01T10:00:00Z', done_by: HER, wish_for: HER }
    expect(gotItThemselves(done, claim('x'), ME)).toBe(true)
    expect(gotItThemselves(done, claim('x', { state: 'given' }), ME)).toBe(false)
    expect(gotItThemselves({ ...done, done_at: null }, claim('x'), ME)).toBe(false)
    expect(gotItThemselves(done, undefined, ME)).toBe(false)
  })

  test('surprises in progress count only gifts for the other person', () => {
    const wishes = [
      { id: 'a', wish_for: HER },
      { id: 'b', wish_for: HER },
      { id: 'c', wish_for: null },
      { id: 'd', wish_for: HER },
    ]
    const claims = new Map([
      ['a', claim('a')],
      ['b', claim('b', { state: 'given', given_at: '2026-12-01T00:00:00Z' })],
      ['c', claim('c')],
    ])
    expect(surprisesInProgress(wishes, claims, ME)).toBe(1)
  })
})

describe('the Home card', () => {
  test.each([
    [{ ours: 0, mustHave: 0, surprises: 0 }, 'Nothing wished for'],
    [{ ours: 5, mustHave: 0, surprises: 0 }, '5 for the home'],
    [{ ours: 5, mustHave: 2, surprises: 0 }, '5 for the home, 2 must have'],
    [{ ours: 5, mustHave: 2, surprises: 1 }, '5 for the home, 2 must have · 1 surprise on the way'],
    [{ ours: 0, mustHave: 0, surprises: 2 }, 'Nothing wished for · 2 surprises on the way'],
  ])('%o', (counts, text) => {
    expect(wishesBlurb(counts)).toBe(text)
  })
})

describe('occasions', () => {
  // 29 November 2026, in the afternoon.
  const today = new Date(2026, 10, 29, 15, 30)
  const day = (month: number, d: number, extra: Partial<Occasion> = {}): Occasion => ({
    id: `o-${month}-${d}`,
    name: `Day ${d}/${month}`,
    kind: 'other',
    for_person: null,
    month,
    day: d,
    ...extra,
  })

  test.each([
    [11, 29, 0, 'today'],
    [11, 30, 1, 'tomorrow'],
    [12, 24, 25, 'in 25 days'],
    [1, 27, 59, 'in 59 days'],
    [1, 28, 60, 'on 28 January'],
    [11, 28, 364, 'on 28 November'],
  ])('%i/%i comes in %i days: %s', (month, d, days, text) => {
    expect(daysUntil(day(month, d), today)).toBe(days)
    expect(whenText(day(month, d), today)).toBe(text)
  })

  test('29 February falls on the 28th in other years', () => {
    // 2027 isn't a leap year; 2028 is.
    expect(daysUntil(day(2, 29), today)).toBe(daysUntil(day(2, 28), today))
    expect(daysUntil(day(2, 29), new Date(2027, 2, 1))).toBe(365)
    expect(daysUntil(day(2, 29), new Date(2028, 1, 1))).toBe(28)
  })

  test('counts whole days across the clock change', () => {
    expect(daysUntil(day(4, 1), new Date(2027, 2, 1, 23, 59))).toBe(31)
  })

  test('the soonest comes first', () => {
    const list = [day(3, 14), day(12, 24), day(11, 29)]
    expect(upcoming(list, today).map((o) => o.id)).toEqual(['o-11-29', 'o-12-24', 'o-3-14'])
  })

  test('months have their real number of days', () => {
    expect([2, 4, 12].map(daysInMonth)).toEqual([29, 30, 31])
  })

  test('a name to start from', () => {
    expect(suggestedName('birthday', { display_name: 'Didem' })).toBe("Didem's birthday")
    expect(suggestedName('anniversary', undefined)).toBe('Our anniversary')
    expect(suggestedName('other', undefined)).toBe('')
  })

  test('only my own gifts for a day are counted, and not the given ones', () => {
    const claims = [
      claim('a', { occasion_id: 'x' }),
      claim('b', { occasion_id: 'x', state: 'bought' }),
      claim('c', { occasion_id: 'x', state: 'given' }),
      claim('d', { occasion_id: 'x', claimed_by: HER }),
      claim('e', { occasion_id: 'y' }),
    ]
    expect(giftsFor('x', claims, ME)).toEqual({ planned: 2, ready: 1 })
  })

  test.each([
    [0, 0, null],
    [1, 1, '1 gift ready'],
    [2, 0, '2 gifts planned'],
    [3, 1, '3 gifts planned, 1 ready'],
  ])('%i planned, %i ready: %s', (planned, ready, text) => {
    expect(giftsText({ planned, ready })).toBe(text)
  })

  test('the Home card tells the giver about the next day close by', () => {
    const christmas = day(12, 24, { id: 'xmas', name: 'Christmas', kind: 'christmas' })
    const claims = [claim('a', { occasion_id: 'xmas', state: 'bought' })]
    expect(soonText([christmas, day(3, 14)], claims, ME, today)).toBe('Christmas in 25 days, 1 gift ready')
    // On the other phone the day is the same, but nothing about the gift.
    expect(soonText([christmas], claims, HER, today)).toBe('Christmas in 25 days')
    // Further off than a month: nothing.
    expect(soonText([christmas], claims, ME, new Date(2026, 9, 1))).toBeNull()
    expect(wishesBlurb({ ours: 2, mustHave: 0, surprises: 1, soon: 'Christmas in 25 days, 1 gift ready' })).toBe(
      '2 for the home · Christmas in 25 days, 1 gift ready',
    )
  })
})
