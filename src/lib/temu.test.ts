import { describe, expect, test } from 'vitest'
import { NO_WISH_FIELDS } from './live-list'
import {
  basketLead,
  basketTotal,
  fromTemuPage,
  isTemuLink,
  readTemu,
  shortTitle,
  temuBlurb,
  temuIdOf,
  temuLink,
  wantedAlready,
} from './temu'
import { nameFromLink, splitBought } from './wishes'

const ID = '601099512345678'
const PAGE = `https://www.temu.com/no-en/adjustable-phone-stand-aluminum-alloy-desktop-holder-g-${ID}.html?_oak_mp_inf=abc&top_gallery_url=x`

describe('Temu item numbers', () => {
  test('from a product page link', () => {
    expect(temuIdOf(PAGE)).toBe(ID)
    expect(temuIdOf(`https://www.temu.com/goods.html?goods_id=${ID}`)).toBe(ID)
  })

  test('none in a share link or another shop', () => {
    expect(temuIdOf('https://temu.to/k/eabc123')).toBeNull()
    expect(temuIdOf('https://www.xxl.no/sko/p/1234567890')).toBeNull()
    expect(temuIdOf('not a link')).toBeNull()
  })

  test('which links are Temu', () => {
    expect(isTemuLink(PAGE)).toBe(true)
    expect(isTemuLink('https://temu.to/k/eabc123')).toBe(true)
    expect(isTemuLink('https://share.temu.com/x')).toBe(true)
    expect(isTemuLink('https://nottemu.com/x')).toBe(false)
  })

  test('the name in the link leaves the number out', () => {
    expect(nameFromLink(PAGE)).toBe('adjustable phone stand aluminum alloy desktop holder')
  })
})

describe('reading the Temu box', () => {
  test('a product link, kept without what Temu adds after the ?', () => {
    const read = readTemu(PAGE)
    expect(read).toMatchObject({
      name: 'Adjustable phone stand aluminum alloy',
      link: `https://www.temu.com/no-en/adjustable-phone-stand-aluminum-alloy-desktop-holder-g-${ID}.html`,
      temuId: ID,
      guessed: true,
    })
  })

  test('a long link copied from the browser, with ads and a share token', () => {
    const long =
      'https://www.temu.com/no-en/sturdy-washing-machine-bag-for-shoes-of--kind-features-a-zipper-closure-and-a-soft-protective-interior-perfect-for-sneakers-and-day-footwear-laundry-wash-bag-ideal-for-mothers-day-laundry-bags-g-601100218100590.html' +
      '?_oak_mp_inf=EO7W5&amp;top_gallery_url=https%3A%2F%2Fimg.kwcdn.com%2Fx.jpeg&amp;share_token=abc' +
      '&amp;_x_ads_channel=google'.repeat(30)
    expect(readTemu(long)).toMatchObject({
      name: 'Sturdy washing machine bag',
      temuId: '601100218100590',
      link: 'https://www.temu.com/no-en/sturdy-washing-machine-bag-for-shoes-of--kind-features-a-zipper-closure-and-a-soft-protective-interior-perfect-for-sneakers-and-day-footwear-laundry-wash-bag-ideal-for-mothers-day-laundry-bags-g-601100218100590.html',
    })
  })

  test('Temu’s page is read from the link as pasted, the short one is kept', () => {
    const pasted = `https://www.temu.com/no-en/shoe-bag-g-601100218100590.html?_oak_mp_inf=EO7W5&amp;share_token=abc&amp;refer_page_sn=15498`
    expect(readTemu(`Look ${pasted}`)).toMatchObject({
      link: 'https://www.temu.com/no-en/shoe-bag-g-601100218100590.html',
      readFrom: 'https://www.temu.com/no-en/shoe-bag-g-601100218100590.html?_oak_mp_inf=EO7W5&share_token=abc&refer_page_sn=15498',
    })
    expect(readTemu('https://share.temu.com/ZaapaKAo38B')?.readFrom).toBe('https://share.temu.com/ZaapaKAo38B')
  })

  test('a code alone isn’t looked up: Temu’s search has nothing to read', () => {
    expect(readTemu('PG1401549')?.readFrom).toBeNull()
    expect(readTemu('Shoe bag PG1401549')?.readFrom).toBeNull()
    expect(readTemu(ID)?.readFrom).toBe(temuLink(ID))
  })

  test('Temu’s share link', () => {
    expect(readTemu('https://share.temu.com/ZaapaKAo38B')).toMatchObject({ name: 'Temu item', temuId: null, link: 'https://share.temu.com/ZaapaKAo38B' })
  })

  test('the code Temu’s Copy ID gives', () => {
    for (const text of ['PG1401549', 'pg1401549', 'ID: PG1401549', 'Item ID PG1401549']) {
      expect(readTemu(text)).toMatchObject({
        name: 'Temu item',
        temuId: 'PG1401549',
        link: 'https://www.temu.com/search_result.html?search_key=PG1401549',
        guessed: true,
      })
    }
    expect(readTemu('Shoe bag PG1401549 39 kr')).toMatchObject({ name: 'Shoe bag', temuId: 'PG1401549', price: 39 })
  })

  test('a link with Temu’s own words around it', () => {
    const read = readTemu(`Check out this item on Temu! ${PAGE}`)
    expect(read).toMatchObject({ temuId: ID, guessed: true, name: 'Adjustable phone stand aluminum alloy' })
  })

  test('a share link: no number yet, named for now', () => {
    expect(readTemu('https://temu.to/k/eabc123')).toMatchObject({ name: 'Temu item', temuId: null, guessed: true })
  })

  test('a copied item number, alone or with a word before it', () => {
    for (const text of [ID, `ID: ${ID}`, `Goods ID ${ID}`]) {
      expect(readTemu(text)).toMatchObject({ name: 'Temu item', temuId: ID, link: temuLink(ID), guessed: true })
    }
  })

  test('a name with a number and a price', () => {
    expect(readTemu(`Phone stand ${ID} 49 kr`)).toMatchObject({
      name: 'Phone stand',
      price: 49,
      currency: 'NOK',
      temuId: ID,
      link: temuLink(ID),
      guessed: false,
    })
  })

  test('typed by hand like any wish, prices still read', () => {
    expect(readTemu('Garden lights 1200')).toMatchObject({ name: 'Garden lights', price: 1200, temuId: null, link: null })
    expect(readTemu('   ')).toBeNull()
  })
})

describe('short titles', () => {
  test.each([
    ['1pc Adjustable Phone Stand, Aluminum Alloy Desktop Holder For iPhone 15', 'Adjustable Phone Stand'],
    ['2 Pcs LED Strip Lights - USB Powered', 'LED Strip Lights'],
    ['Cute Cat Mug With Lid And Spoon', 'Cute Cat Mug'],
    ['Wireless Earbuds Bluetooth 5.3 Noise Cancelling Sport Headphones Waterproof', 'Wireless Earbuds Bluetooth 5.3 Noise'],
    ['scarf', 'Scarf'],
    ['', 'Temu item'],
  ])('%s → %s', (title, short) => {
    expect(shortTitle(title)).toBe(short)
  })
})

describe('what Temu’s page adds', () => {
  test('a share link finds its number and page from where it leads', () => {
    const read = readTemu('https://temu.to/k/eabc123')!
    const filled = fromTemuPage(read, { name: null, image: null, price: null, currency: null, url: PAGE })
    expect(filled).toMatchObject({ temuId: ID, link: PAGE.split('?')[0], name: 'Temu item' })
  })

  test('the page’s title, picture and price, without overriding what was typed', () => {
    const page = { name: '1pc Phone Stand, Desk', image: 'https://img.kwcdn.com/a.jpg', price: 49, currency: 'NOK' as const }
    expect(fromTemuPage(readTemu(PAGE)!, page)).toMatchObject({ name: 'Phone Stand', image: page.image, price: 49, currency: 'NOK' })
    expect(fromTemuPage(readTemu(`Stand 30 kr ${PAGE}`)!, page)).toMatchObject({ name: 'Stand', price: 30 })
  })
})

const item = (id: string, extra: Partial<typeof NO_WISH_FIELDS & { done_at: string | null; created_at: string; quantity: number }> = {}) => ({
  ...NO_WISH_FIELDS,
  id,
  done_at: null,
  created_at: '2026-12-01T10:00:00Z',
  quantity: 1,
  ...extra,
})

describe('the basket', () => {
  test('the same number is spotted only among what’s still wanted', () => {
    const items = [item('a', { temu_id: ID, done_at: '2026-11-01T00:00:00Z' }), item('b', { temu_id: ID })]
    expect(wantedAlready(items, ID)?.id).toBe('b')
    expect(wantedAlready(items, ID, 'b')).toBeNull()
    expect(wantedAlready(items, null)).toBeNull()
  })

  test('open oldest first, bought newest first and only the last 30 days', () => {
    const now = new Date('2026-12-02T12:00:00Z')
    const items = [
      item('new', { created_at: '2026-12-02T09:00:00Z' }),
      item('old', { created_at: '2026-11-20T09:00:00Z' }),
      item('bought', { done_at: '2026-12-01T00:00:00Z' }),
      item('earlier', { done_at: '2026-11-10T00:00:00Z' }),
      item('long ago', { done_at: '2026-10-01T00:00:00Z' }),
    ]
    const { open, bought } = splitBought(items, now)
    expect(open.map((i) => i.id)).toEqual(['old', 'new'])
    expect(bought.map((i) => i.id)).toEqual(['bought', 'earlier'])
  })

  test('the total counts how many of each', () => {
    const items = [item('a', { price: 49, currency: 'NOK', quantity: 2 }), item('b', { price: 10, currency: 'EUR' }), item('c')]
    expect(basketTotal(items, { EUR: 11.5 })).toBe('About 213 kr')
    expect(basketTotal([item('c')], {})).toBeNull()
  })

  test('the lead and the Home line', () => {
    expect(basketLead(0, null)).toBe('What we want in the next Temu order')
    expect(basketLead(12, 'About 640 kr')).toBe('12 for the next order · About 640 kr')
    expect(basketLead(1, null)).toBe('1 for the next order')
    expect(temuBlurb(3)).toBe('3 for Temu')
    expect(temuBlurb(0)).toBeNull()
  })
})
