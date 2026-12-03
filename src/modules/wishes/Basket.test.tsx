import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import App from '../../App'
import type { LinkInfo } from '../../lib/api'
import type { ListItem } from '../../lib/live-list'
import { writeLocal } from '../../lib/storage'
import { DIDEM, fakeApi, itemRow, RADEK, TEMU_LIST_ID } from '../../test/fakeApi'

const ID = '601099512345678'
const PAGE = `https://www.temu.com/no/phone-stand-aluminum-g-${ID}.html`
const SHARE = 'https://temu.to/k/eabc123'
const PAGES: Record<string, LinkInfo> = {
  [PAGE]: { name: '1pc Adjustable Phone Stand, Aluminum Alloy Holder For Desk', image: 'https://img.kwcdn.com/stand.jpg', price: 49, currency: 'NOK' },
  // Temu won't show us the page, but the share link says where it leads.
  [SHARE]: { name: null, image: null, price: null, currency: null, url: PAGE },
}

const temu = (name: string, extra: Partial<ListItem> = {}) => itemRow(name, { list_id: TEMU_LIST_ID, added_by: RADEK.id, ...extra })

function open(items: ListItem[] = [temu('Cable ties', { price: 25, currency: 'NOK', quantity: 2, created_at: '2026-11-30T10:00:00Z' })]) {
  writeLocal('nest.wishes.shelf', 'temu')
  window.location.hash = '#/m/wishlists'
  const fake = fakeApi({ loggedIn: true, enabled: ['wishlists'], items, rates: { EUR: 11.5 }, pages: PAGES })
  render(<App api={fake.api} />)
  return fake
}

const addBox = () => screen.getByRole('textbox', { name: 'Add to the next Temu order' })
const type = (value: string) => fireEvent.change(addBox(), { target: { value } })
const submit = () => fireEvent.submit(addBox().closest('form') as HTMLFormElement)

afterEach(() => {
  vi.useRealTimers()
  writeLocal('nest.wishes.shelf', null)
})

describe('the Temu tab', () => {
  test('is the last tab, with the count and the total', async () => {
    open()
    expect(await screen.findByText('1 for the next order · 50 kr')).toBeInTheDocument()
    expect(screen.getAllByRole('tab').map((t) => t.getAttribute('aria-label'))).toEqual(['Ours', 'Mine', 'Didem', 'Gifts', 'Temu'])
    expect(screen.getByRole('tab', { name: 'Temu' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('2 × 25 kr')).toBeInTheDocument()
  })

  test('switching tabs is remembered', async () => {
    open()
    await screen.findByText(/for the next order/)
    fireEvent.click(screen.getByRole('tab', { name: 'Ours' }))
    expect(await screen.findByRole('textbox', { name: 'Add a wish' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('tab', { name: 'Temu' }))
    expect(await screen.findByText(/for the next order/)).toBeInTheDocument()
  })

  test('a pasted link brings its picture, a short name and the price', async () => {
    const { list } = open()
    await screen.findByText(/for the next order/)
    type(PAGE)
    expect(await screen.findByText('Adjustable Phone Stand')).toBeInTheDocument()
    expect(screen.getByLabelText('Price on Temu 49 kr')).toBeInTheDocument()
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.temu_id === ID)).toMatchObject({
        list_id: TEMU_LIST_ID,
        name: 'Adjustable Phone Stand',
        price: 49,
        currency: 'NOK',
        image_url: 'https://img.kwcdn.com/stand.jpg',
        link: PAGE,
        wish_for: null,
        secret_from: null,
      }),
    )
    expect(screen.getByText('2 for the next order · 99 kr')).toBeInTheDocument()
  })

  test('a link with Temu’s extras is read as pasted and kept short', async () => {
    const { list, api } = open()
    await screen.findByText(/for the next order/)
    type(`${PAGE}?share_token=abc&amp;refer_page_sn=1`)
    await waitFor(() => expect(api.readLink).toHaveBeenCalledWith(`${PAGE}?share_token=abc&refer_page_sn=1`))
    submit()
    await waitFor(() => expect(list.items.find((i) => i.temu_id === ID)?.link).toBe(PAGE))
  })

  test('a copied item number works on its own', async () => {
    const { list } = open()
    await screen.findByText(/for the next order/)
    type(`ID: ${ID}`)
    submit()
    await waitFor(() => expect(list.items.find((i) => i.temu_id === ID)).toMatchObject({ name: 'Temu item', link: expect.stringContaining(ID) }))
  })

  test('a share link finds its item number from where it leads', async () => {
    const { list } = open()
    await screen.findByText(/for the next order/)
    type(`Check out this item on Temu! ${SHARE}`)
    await waitFor(() => expect(screen.queryByText('Looking at Temu…')).not.toBeInTheDocument())
    submit()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Temu item')).toMatchObject({ temu_id: ID, link: PAGE }))
  })

  test('a code from Temu’s Copy ID, and the same code again', async () => {
    const { list } = open([temu('Shoe bag', { temu_id: 'PG1401549', added_by: DIDEM.id })])
    await screen.findByText(/for the next order/)
    type('pg1401549')
    expect(await screen.findByText('Didem added this already')).toBeInTheDocument()
    type('PG1401550')
    submit()
    await waitFor(() => expect(list.items.find((i) => i.temu_id === 'PG1401550')).toMatchObject({ name: 'Temu item', link: expect.stringContaining('search_key=PG1401550') }))
  })

  test('the same item twice: says who added it, and +1 wants two', async () => {
    const { list } = open([temu('Phone stand', { temu_id: ID, added_by: DIDEM.id })])
    await screen.findByText(/for the next order/)
    type(PAGE)
    expect(await screen.findByText('Didem added this already')).toBeInTheDocument()
    submit()
    expect(await screen.findByText('Didem added Phone stand already')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: '+1' }))
    await waitFor(() => expect(list.items.filter((i) => i.list_id === TEMU_LIST_ID)).toMatchObject([{ name: 'Phone stand', quantity: 2 }]))
  })

  test('a share link that turns out to be wanted already is taken back off', async () => {
    const { list, api } = open([temu('Phone stand', { temu_id: ID })])
    vi.mocked(api.readLink).mockImplementation(() => new Promise((done) => setTimeout(() => done(PAGES[SHARE]), 50)))
    await screen.findByText(/for the next order/)
    type(SHARE)
    submit()
    expect(await screen.findByText('You added Phone stand already')).toBeInTheDocument()
    await waitFor(() => expect(list.items.filter((i) => i.list_id === TEMU_LIST_ID)).toHaveLength(1))
  })

  test('ticking it bought moves it to Bought, with who and Undo', async () => {
    const { list } = open()
    await screen.findByText(/for the next order/)
    fireEvent.click(screen.getByRole('button', { name: 'Bought Cable ties' }))
    expect(await screen.findByText('Cable ties: bought!')).toBeInTheDocument()
    await waitFor(() => expect(list.items[0]).toMatchObject({ got: 2 }))
    fireEvent.click(screen.getByRole('button', { name: /^Bought \(1\)$/ }))
    expect(within(screen.getByRole('region', { name: 'Bought' })).getByText(/^Bought by you/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items[0]).toMatchObject({ got: 0, done_at: null }))
  })

  test('the sheet changes how many and the price, and shows who added it', async () => {
    const { list } = open([temu('Cable ties', { added_by: DIDEM.id })])
    await screen.findByText(/for the next order/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Cable ties' }))
    expect(screen.getByText(/Added by Didem/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'One more' }))
    fireEvent.click(screen.getByRole('button', { name: 'One more' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Price each' }), { target: { value: '19,90' } })
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items[0]).toMatchObject({ quantity: 3, price: 19.9, currency: 'NOK' }))
  })

  test('a long Temu name can be shortened in the sheet', async () => {
    const { list } = open([temu('1pc Adjustable Phone Stand, Aluminum Alloy Holder For Desk')])
    await screen.findByText(/for the next order/)
    fireEvent.click(screen.getByRole('button', { name: /^Open 1pc/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Shorten the name' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items[0].name).toBe('Adjustable Phone Stand'))
  })

  test('removing has Undo', async () => {
    const { list } = open()
    await screen.findByText(/for the next order/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Cable ties' }))
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(list.items).toHaveLength(0))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items).toMatchObject([{ name: 'Cable ties', quantity: 2 }]))
  })

  test('bought more than 30 days ago is gone from the fold', async () => {
    open([temu('Old thing', { got: 1, done_at: '2026-01-01T00:00:00Z', done_by: RADEK.id })])
    expect(await screen.findByText('Nothing for the next order yet. Paste a Temu link or an item number.')).toBeInTheDocument()
  })

  test('an empty basket has a bird in a box', async () => {
    open([])
    expect(await screen.findByText('Nothing for the next order yet. Paste a Temu link or an item number.')).toBeInTheDocument()
    await act(async () => {})
  })
})

describe('shared from the Temu app', () => {
  test('waits in the add box, read and ready to add', async () => {
    writeLocal('nest.shared', `Found this on Temu ${PAGE}`)
    const { list } = open([])
    expect(await screen.findByDisplayValue(`Found this on Temu ${PAGE}`)).toBeInTheDocument()
    expect(await screen.findByText('Adjustable Phone Stand')).toBeInTheDocument()
    submit()
    await waitFor(() => expect(list.items[0]).toMatchObject({ temu_id: ID, name: 'Adjustable Phone Stand' }))
    expect(localStorage.getItem('nest.shared')).toBeNull()
  })
})
