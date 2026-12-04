// @vitest-environment node
//
// The read-link Edge Function's page and rate readers, on pages shaped like
// real shops publish them.
import { describe, expect, test } from 'vitest'
import { cleanName, fetchable, followLink, parseNorgesBank, priceOf, readPage } from '../functions/read-link/parse.ts'

const PAGE = 'https://www.shop.no/sofa/123'

describe('reading a shop page', () => {
  test('schema.org Product data wins', () => {
    const html = `<html><head>
      <title>Lisa corner sofa | Shop</title>
      <meta property="og:title" content="Something else">
      <script type="application/ld+json">
        {"@context":"https://schema.org","@type":"Product","name":"Lisa corner sofa",
         "image":["https://cdn.shop.no/lisa.jpg"],
         "offers":{"@type":"Offer","price":"12990.00","priceCurrency":"NOK"}}
      </script></head><body></body></html>`
    expect(readPage(html, PAGE)).toEqual({ name: 'Lisa corner sofa', image: 'https://cdn.shop.no/lisa.jpg', price: 12990, currency: 'NOK' })
  })

  test('products inside a @graph, with a list of offers', () => {
    const html = `<script type="application/ld+json">{"@graph":[{"@type":"WebPage"},{"@type":["Product","Thing"],"name":"Lamp",
      "image":{"@type":"ImageObject","url":"/img/lamp.png"},"offers":[{"@type":"AggregateOffer","lowPrice":89.9,"priceCurrency":"EUR"}]}]}</script>`
    expect(readPage(html, PAGE)).toEqual({ name: 'Lamp', image: 'https://www.shop.no/img/lamp.png', price: 89.9, currency: 'EUR' })
  })

  test('Open Graph tags when there is no product data', () => {
    const html = `<meta property="og:title" content="Running shoes &amp; socks – XXL">
      <meta property="og:image" content="http://img.xxl.no/shoe.jpg">
      <meta property="product:price:amount" content="1 299,-">
      <meta property="product:price:currency" content="NOK">`
    expect(readPage(html, PAGE)).toEqual({ name: 'Running shoes & socks', image: 'https://img.xxl.no/shoe.jpg', price: 1299, currency: 'NOK' })
  })

  test('a price in a currency we don’t keep is left out', () => {
    const html = `<meta property="og:title" content="Tea"><meta property="product:price:amount" content="5"><meta property="product:price:currency" content="GBP">`
    expect(readPage(html, PAGE)).toMatchObject({ name: 'Tea', price: null, currency: null })
  })

  test('just a title still gives a name', () => {
    expect(readPage('<title>  Nice   thing | Shop </title>', PAGE)).toEqual({ name: 'Nice thing', image: null, price: null, currency: null })
  })

  test('a price in a currency we don’t keep says why it was left out', () => {
    const why: string[] = []
    const html = `<meta property="og:title" content="Shoe bag"><meta property="product:price:amount" content="4.99"><meta property="product:price:currency" content="GBP">`
    expect(readPage(html, PAGE, (w) => why.push(w))).toMatchObject({ price: null, currency: null })
    expect(why).toEqual(['price left out: currency GBP'])
  })

  test('broken JSON-LD is skipped', () => {
    const html = `<script type="application/ld+json">{oops</script><meta property="og:title" content="Kettle">`
    expect(readPage(html, PAGE).name).toBe('Kettle')
  })

  test('names are cleaned and cut to fit', () => {
    expect(cleanName('Shoes - Nike - XXL')).toBe('Shoes - Nike')
    expect(cleanName('x'.repeat(100))).toHaveLength(80)
    expect(cleanName('')).toBeNull()
  })

  test.each([
    ['12990.00', 12990],
    ['12 990,-', 12990],
    ['1.299,50', 1299.5],
    [89.9, 89.9],
    ['', null],
    [-5, null],
  ])('price %s', (value, n) => {
    expect(priceOf(value)).toBe(n)
  })
})

describe('which links are fetched', () => {
  test.each([
    ['https://www.xxl.no/sko', true],
    ['http://shop.example.com/a', true],
    ['https://shop.no:443/a', true],
    ['ftp://shop.no/a', false],
    ['https://localhost/a', false],
    ['https://127.0.0.1/a', false],
    ['https://169.254.169.254/latest', false],
    ['https://[::1]/a', false],
    ['https://printer.local/a', false],
    ['https://intranet/a', false],
    ['https://user:pw@shop.no/a', false],
    ['https://shop.no:8080/a', false],
    ['not a link', false],
  ])('%s', (link, ok) => {
    expect(fetchable(link) !== null).toBe(ok)
  })
})

describe('Norges Bank rates', () => {
  // The shape of https://data.norges-bank.no/api/data/EXR/B.EUR+USD.NOK.SP?format=sdmx-json&lastNObservations=1
  const answer = {
    data: {
      dataSets: [
        {
          series: {
            '0:0:0:0': { attributes: [0, 0, 0, 0], observations: { '0': ['11.7215'] } },
            '0:1:0:0': { attributes: [0, 0, 0, 0], observations: { '0': ['10.9870'] } },
          },
        },
      ],
      structure: {
        dimensions: {
          series: [
            { id: 'FREQ', values: [{ id: 'B' }] },
            { id: 'BASE_CUR', values: [{ id: 'EUR' }, { id: 'USD' }] },
            { id: 'QUOTE_CUR', values: [{ id: 'NOK' }] },
            { id: 'TENOR', values: [{ id: 'SP' }] },
          ],
          observation: [{ id: 'TIME_PERIOD', values: [{ id: '2026-11-27' }] }],
        },
        attributes: {
          series: [
            { id: 'DECIMALS', values: [{ id: '4' }] },
            { id: 'CALCULATED', values: [{ id: 'false' }] },
            { id: 'UNIT_MULT', values: [{ id: '0' }] },
            { id: 'COLLECTION', values: [{ id: 'C' }] },
          ],
        },
      },
    },
  }

  test('reads one rate per currency with its date', () => {
    expect(parseNorgesBank(answer)).toEqual([
      { currency: 'EUR', nok: 11.7215, rate_date: '2026-11-27' },
      { currency: 'USD', nok: 10.987, rate_date: '2026-11-27' },
    ])
  })

  test('a rate quoted per 100 units is divided', () => {
    const per100 = structuredClone(answer)
    per100.data.structure.attributes.series[2].values = [{ id: '0' }, { id: '2' }]
    per100.data.dataSets[0].series['0:1:0:0'].attributes = [0, 0, 1, 0]
    per100.data.dataSets[0].series['0:1:0:0'].observations = { '0': ['1098.70'] }
    expect(parseNorgesBank(per100)[1]).toEqual({ currency: 'USD', nok: 10.987, rate_date: '2026-11-27' })
  })

  test('anything unexpected gives no rates rather than wrong ones', () => {
    expect(parseNorgesBank(null)).toEqual([])
    expect(parseNorgesBank({ data: {} })).toEqual([])
  })
})

describe('following a link', () => {
  const start = new URL('https://temu.to/k/eabc123')
  const page = 'https://www.temu.com/no/phone-stand-g-601099512345678.html'
  const redirect = (to: string, status = 302) => new Response(null, { status, headers: { location: to } })
  const html = () => new Response('<title>Stand</title>', { status: 200, headers: { 'content-type': 'text/html' } })

  test('a share link is followed to the page, one hop at a time', async () => {
    const asked: string[] = []
    const hops: string[] = []
    const answers: Record<string, () => Response> = {
      [start.href]: () => redirect('https://share.temu.com/x?y=1'),
      'https://share.temu.com/x?y=1': () => redirect(page, 301),
      [page]: html,
    }
    const got = await followLink(
      start,
      async (url, init) => {
        expect(init.redirect).toBe('manual')
        asked.push(url)
        return answers[url]()
      },
      {},
      (u) => hops.push(u.href),
    )
    expect(asked).toEqual([start.href, 'https://share.temu.com/x?y=1', page])
    expect(hops).toEqual(['https://share.temu.com/x?y=1', page])
    expect(got.url.href).toBe(page)
    expect(got.res?.status).toBe(200)
    expect(got.hops).toBe(2)
  })

  test('a redirect somewhere private is not followed', async () => {
    const got = await followLink(start, async () => redirect('http://127.0.0.1/admin'), {})
    expect(got.res).toBeNull()
    expect(got.url.href).toBe(start.href)
  })

  test('a relative redirect stays on the same site', async () => {
    const got = await followLink(start, async (url) => (url === start.href ? redirect('/goods.html?goods_id=601099512345678') : html()), {})
    expect(got.url.href).toBe('https://temu.to/goods.html?goods_id=601099512345678')
  })

  test('endless redirects stop after five', async () => {
    let n = 0
    const got = await followLink(start, async () => redirect(`https://loop.example.com/${++n}`), {})
    expect(got.res).toBeNull()
    expect(n).toBe(6)
  })
})
