import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import App from '../../App'
import type { Profile, Rates, WishClaim } from '../../lib/api'
import type { ListItem } from '../../lib/live-list'
import { claimRow, DIDEM, fakeApi, itemRow, RADEK } from '../../test/fakeApi'

const wish = (name: string, extra: Partial<ListItem> = {}) => itemRow(name, { added_by: RADEK.id, ...extra })

const SOFA_PAGE = 'https://www.bohus.no/lisa-sofa'
const PAGES = {
  [SOFA_PAGE]: { name: 'Lisa corner sofa', image: 'https://cdn.bohus.no/lisa.jpg', price: 12990, currency: 'NOK' as const },
}

function open(
  items: ListItem[] = [
    wish('Sofa', { love: 3, rank: 1, price: 12000, currency: 'NOK' }),
    wish('Rug', { love: 2, rank: 1, price: 100, currency: 'EUR' }),
    wish('Lamp', { love: 2, rank: 2 }),
  ],
  opts: { claims?: WishClaim[]; me?: Profile; rates?: Rates; pages?: typeof PAGES } = {},
) {
  window.location.hash = '#/m/wishlists'
  const fake = fakeApi({ loggedIn: true, enabled: ['wishlists'], items, rates: { EUR: 11.5 }, pages: PAGES, ...opts })
  render(<App api={fake.api} />)
  return fake
}

const addBox = () => screen.getByRole('textbox', { name: /Add a (wish|secret gift idea)/ })
const type = (value: string) => fireEvent.change(addBox(), { target: { value } })
const submit = () => fireEvent.submit(addBox().closest('form') as HTMLFormElement)
const group = (name: string) => screen.getByRole('region', { name })
const shelf = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))

describe('the Ours shelf', () => {
  test('opens first: must haves on top, numbered, with the total in kroner', async () => {
    open()
    expect(await screen.findByText(/^3 for the home · About 13.150 kr$/)).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Ours' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['Must have', 'Want'])
    expect(within(group('Want')).getAllByLabelText(/^Number /).map((n) => n.textContent)).toEqual(['2', '3'])
  })

  test('typing a price and adding puts it at the bottom of its group', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    type('Dining table 4 990 kr')
    expect(screen.getByRole('button', { name: /^Price 4 990 kr\. Tap to remove$/ })).toBeInTheDocument()
    submit()
    expect(within(group('Want')).getByRole('button', { name: 'Open Dining table' })).toBeInTheDocument()
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Dining table')).toMatchObject({
        price: 4990,
        currency: 'NOK',
        wish_for: null,
        secret_from: null,
        love: 2,
        rank: 3,
      }),
    )
  })

  test('the priority can be picked while adding', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    type('Dishwasher')
    fireEvent.click(screen.getByRole('button', { name: 'Must have' }))
    submit()
    expect(within(group('Must have')).getByRole('button', { name: 'Open Dishwasher' })).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Dishwasher')).toMatchObject({ love: 3, rank: 2 }))
  })

  test('tapping the hearts moves a wish to the next priority', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    fireEvent.click(within(group('Want')).getAllByRole('button', { name: 'Want. Tap to change' })[1])
    expect(within(group('Must have')).getByRole('button', { name: 'Open Lamp' })).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Lamp')).toMatchObject({ love: 3, rank: 2 }))
  })

  test('Move up in the sheet changes the order', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Lamp' }))
    fireEvent.click(screen.getByRole('button', { name: 'Move up' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Lamp')?.rank).toBe(0))
  })

  test('Got it moves it to Got it, with Undo', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Lamp' }))
    fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
    expect(await screen.findByText('Lamp: got it!')).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Got it' })).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Lamp')?.got).toBe(1))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Lamp')?.got).toBe(0))
  })

  test('a shared wish someone is getting says so to both of us', async () => {
    open(undefined, { claims: [claimRow('item-sofa', { claimed_by: DIDEM.id })] })
    expect(await screen.findByText('Didem is getting it')).toBeInTheDocument()
  })

  test('prices with no rate yet are shown beside the total', async () => {
    open(undefined, { rates: {} })
    expect(await screen.findByText(/^3 for the home · 12.000 kr \+ €100$/)).toBeInTheDocument()
  })
})

describe('links', () => {
  test('a pasted link fills in the name, picture and price from the shop', async () => {
    const { list, api } = open()
    await screen.findByText(/3 for the home/)
    type(SOFA_PAGE)
    expect(screen.getByRole('status')).toHaveTextContent('Looking at the shop…')
    expect(await screen.findByText('Lisa corner sofa')).toBeInTheDocument()
    expect(screen.getByLabelText(/^Price from the shop 12.990 kr$/)).toBeInTheDocument()
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.link === SOFA_PAGE)).toMatchObject({
        name: 'Lisa corner sofa',
        image_url: 'https://cdn.bohus.no/lisa.jpg',
        price: 12990,
        currency: 'NOK',
      }),
    )
    expect(api.readLink).toHaveBeenCalledTimes(1)
  })

  test('what was typed wins over the shop', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    type(`Sofa for the cabin ${SOFA_PAGE} 9000 kr`)
    await screen.findByLabelText('Link to bohus.no. Tap to remove')
    await waitFor(() => expect(screen.queryByText('Looking at the shop…')).not.toBeInTheDocument())
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.link === SOFA_PAGE)).toMatchObject({ name: 'Sofa for the cabin', price: 9000, image_url: 'https://cdn.bohus.no/lisa.jpg' }),
    )
  })

  test('a shop that says nothing just keeps the link', async () => {
    const { list } = open()
    await screen.findByText(/3 for the home/)
    type('https://quiet.example.com/thing')
    await waitFor(() => expect(screen.queryByText('Looking at the shop…')).not.toBeInTheDocument())
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.link === 'https://quiet.example.com/thing')).toMatchObject({ name: 'Quiet.example.com', image_url: null }),
    )
  })

  test('a new link in the sheet fetches its picture', async () => {
    const { list } = open([wish('Sofa')])
    await screen.findByText(/1 for the home/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Sofa' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Link' }), { target: { value: SOFA_PAGE } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items[0]).toMatchObject({ link: SOFA_PAGE, image_url: 'https://cdn.bohus.no/lisa.jpg', price: 12990 }))
  })
})

describe('surprises', () => {
  const herWishes = () => [
    wish('Sofa', { love: 3, rank: 1 }),
    wish('Bag', { wish_for: DIDEM.id, added_by: DIDEM.id, link: 'https://www.xxl.no/bag' }),
    wish('Hat', { wish_for: DIDEM.id, added_by: DIDEM.id }),
  ]

  test('claiming her wish shows a shushing bird and is only on my phone', async () => {
    const { list } = open(herWishes())
    await screen.findByText(/1 for the home/)
    shelf('Didem')
    fireEvent.click(screen.getByRole('button', { name: 'Open Bag' }))
    expect(screen.getByText("Didem won't see that you are.")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: "I'll get this" }))
    expect(await screen.findByText("Shh… Didem won't see this.")).toBeInTheDocument()
    expect(screen.getByText("You're getting it")).toBeInTheDocument()
    await waitFor(() => expect(list.claimsSent).toEqual([{ kind: 'claim', item_id: 'item-bag' }]))
  })

  test('her own wishes are read only to me', async () => {
    open(herWishes())
    await screen.findByText(/1 for the home/)
    shelf('Didem')
    fireEvent.click(screen.getByRole('button', { name: 'Open Bag' }))
    expect(screen.queryByRole('textbox', { name: 'Wish' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Open xxl.no/ })).toHaveAttribute('href', 'https://www.xxl.no/bag')
    expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
  })

  test('a secret idea on her shelf is hidden from her', async () => {
    const { list } = open(herWishes())
    await screen.findByText(/1 for the home/)
    shelf('Didem')
    expect(screen.getByText("Didem's wishes. Only you can see what you're getting.")).toBeInTheDocument()
    type('That scarf from Oslo')
    expect(screen.getByText('Only you will see this')).toBeInTheDocument()
    submit()
    expect(await screen.findByText('Secret')).toBeInTheDocument()
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'That scarf from Oslo')).toMatchObject({ wish_for: DIDEM.id, secret_from: DIDEM.id }),
    )
  })

  test('bought, then given: the surprise is out, with Undo', async () => {
    const { list } = open(herWishes(), { claims: [claimRow('item-hat')] })
    await screen.findByText(/1 for the home/)
    shelf('Didem')
    fireEvent.click(screen.getByRole('button', { name: 'Open Hat' }))
    fireEvent.click(screen.getByRole('button', { name: 'I bought it' }))
    expect(await screen.findByRole('button', { name: 'Given!' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Given!' }))
    expect(await screen.findByText('Given! Didem can see it now.')).toBeInTheDocument()
    await waitFor(() =>
      expect(list.claimsSent).toEqual([
        { kind: 'state', item_id: 'item-hat', state: 'bought' },
        { kind: 'give', item_id: 'item-hat' },
      ]),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.claimsSent.at(-1)).toEqual({ kind: 'ungive', item_id: 'item-hat' }))
  })

  test('I hear when she got my surprise herself', async () => {
    open([wish('Bag', { wish_for: DIDEM.id, added_by: DIDEM.id, got: 1, done_at: new Date().toISOString(), done_by: DIDEM.id })], {
      claims: [claimRow('item-bag', { state: 'bought' })],
    })
    await screen.findByRole('tab', { name: 'Didem' })
    shelf('Didem')
    expect(await screen.findByText(/got/)).toHaveTextContent('Didem got Bag themselves.')
  })
})

describe('my own shelf', () => {
  test('a gift shows who it was from', async () => {
    open([wish('Necklace', { wish_for: DIDEM.id, added_by: DIDEM.id, got: 1, done_at: new Date().toISOString(), done_by: RADEK.id })], {
      me: DIDEM,
      claims: [claimRow('item-necklace', { state: 'given', given_at: new Date().toISOString() })],
    })
    await screen.findByRole('tab', { name: 'Mine' })
    shelf('Mine')
    expect(within(group('Gifts')).getByText(/From Radek/)).toBeInTheDocument()
  })

  test('my wish has no claim button, only a gentle hint', async () => {
    open([wish('Shoes', { wish_for: RADEK.id })])
    await screen.findByRole('tab', { name: 'Mine' })
    shelf('Mine')
    fireEvent.click(await screen.findByRole('button', { name: 'Open Shoes' }))
    expect(screen.queryByRole('button', { name: "I'll get this" })).not.toBeInTheDocument()
    expect(screen.getByText('Thinking of buying it yourself? Ask the nest first.')).toBeInTheDocument()
  })

  test('the price and link can be changed in the sheet', async () => {
    const { list } = open([wish('Shoes', { wish_for: RADEK.id })])
    await screen.findByRole('tab', { name: 'Mine' })
    shelf('Mine')
    fireEvent.click(await screen.findByRole('button', { name: 'Open Shoes' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Price' }), { target: { value: '89,90' } })
    fireEvent.click(screen.getByRole('button', { name: 'EUR' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Link' }), { target: { value: 'https://shop.example/shoes' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() =>
      expect(list.items[0]).toMatchObject({ price: 89.9, currency: 'EUR', link: 'https://shop.example/shoes' }),
    )
  })

  test('an empty shelf has a content bird', async () => {
    open([])
    await screen.findByRole('tab', { name: 'Mine' })
    shelf('Mine')
    expect(await screen.findByText('Nothing wished for. Lucky bird.')).toBeInTheDocument()
  })
})

describe('the Home card', () => {
  test('counts Ours and my surprises', async () => {
    window.location.hash = ''
    const fake = fakeApi({
      loggedIn: true,
      enabled: ['wishlists'],
      items: [wish('Sofa', { love: 3 }), wish('Rug'), wish('Bag', { wish_for: DIDEM.id })],
      claims: [claimRow('item-bag')],
    })
    render(<App api={fake.api} />)
    expect(await screen.findByText('2 for the home, 1 must have · 1 surprise on the way')).toBeInTheDocument()
  })
})
