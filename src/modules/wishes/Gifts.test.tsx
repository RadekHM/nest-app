import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test } from 'vitest'
import App from '../../App'
import type { LinkInfo, Occasion } from '../../lib/api'
import type { ListItem } from '../../lib/live-list'
import { writeLocal } from '../../lib/storage'
import { DIDEM, fakeApi, GIFT_LIST_ID, itemRow, occasionRow, RADEK } from '../../test/fakeApi'

const SCARF_PAGE = 'https://www.cos.com/scarf'
const PAGES: Record<string, LinkInfo> = {
  [SCARF_PAGE]: { name: 'Wool scarf', image: 'https://cdn.cos.com/scarf.jpg', price: 590, currency: 'NOK' },
}

const christmas = occasionRow('Christmas', { kind: 'christmas', month: 12, day: 24 })
const herBirthday = occasionRow("Didem's birthday", { kind: 'birthday', for_person: DIDEM.id, month: 3, day: 14 })

const gift = (name: string, extra: Partial<ListItem> = {}) => itemRow(name, { list_id: GIFT_LIST_ID, added_by: RADEK.id, ...extra })

function open(
  items: ListItem[] = [
    gift('Book', { gift_for: 'Ole', price: 200, currency: 'NOK', created_at: '2026-11-20T10:00:00Z' }),
    gift('Gloves', { gift_for: 'Mum', price: 300, currency: 'NOK', created_at: '2026-11-21T10:00:00Z', added_by: DIDEM.id }),
    gift('Tea', { gift_for: 'Mum', price: 10, currency: 'EUR', occasion_id: christmas.id, created_at: '2026-11-22T10:00:00Z' }),
  ],
  occasions: Occasion[] = [christmas, herBirthday],
) {
  writeLocal('nest.wishes.shelf', 'gifts')
  window.location.hash = '#/m/wishlists'
  const fake = fakeApi({ loggedIn: true, enabled: ['wishlists'], items, occasions, rates: { EUR: 11.5 }, pages: PAGES })
  render(<App api={fake.api} />)
  return fake
}

const addBox = () => screen.getByRole('textbox', { name: 'Add a gift idea' })
const type = (value: string) => fireEvent.change(addBox(), { target: { value } })
const submit = () => fireEvent.submit(addBox().closest('form') as HTMLFormElement)
const forRow = () => screen.getByRole('group', { name: 'For' })

afterEach(() => writeLocal('nest.wishes.shelf', null))

describe('the Gifts tab', () => {
  test('gifts by who they are for, with a total each', async () => {
    open()
    expect(await screen.findByText('3 gifts for 2 people · About 615 kr')).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: 'Gifts' })).toHaveAttribute('aria-selected', 'true')
    const mum = screen.getByRole('region', { name: 'Mum' })
    expect(within(mum).getByText('About 415 kr')).toBeInTheDocument()
    expect(within(mum).getByText('For Christmas')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Ole' })).getByRole('button', { name: 'Open Book' })).toBeInTheDocument()
  })

  test('a gift for someone we bought for before, for Christmas', async () => {
    const { list } = open()
    await screen.findByText(/3 gifts/)
    fireEvent.click(within(forRow()).getByRole('button', { name: 'Mum' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Occasion' })).getByRole('button', { name: 'Christmas' }))
    type('Scarf 300 kr')
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Scarf')).toMatchObject({
        list_id: GIFT_LIST_ID,
        gift_for: 'Mum',
        occasion_id: christmas.id,
        price: 300,
        wish_for: null,
        secret_from: null,
      }),
    )
    // Still picked for the next one.
    expect(within(forRow()).getByRole('button', { name: 'Mum' })).toHaveAttribute('aria-pressed', 'true')
  })

  test('someone new, with a pasted link filling in the shop’s details', async () => {
    const { list } = open()
    await screen.findByText(/3 gifts/)
    fireEvent.click(within(forRow()).getByRole('button', { name: '+ Someone new' }))
    fireEvent.change(screen.getByRole('textbox', { name: 'Who is it for' }), { target: { value: '  Aunt   Ayse ' } })
    type(SCARF_PAGE)
    expect(await screen.findByText('Wool scarf')).toBeInTheDocument()
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.link === SCARF_PAGE)).toMatchObject({ name: 'Wool scarf', gift_for: 'Aunt Ayse', price: 590, image_url: 'https://cdn.cos.com/scarf.jpg' }),
    )
    expect(await screen.findByRole('region', { name: 'Aunt Ayse' })).toBeInTheDocument()
  })

  test('our own birthdays are not offered, Christmas is', async () => {
    open()
    await screen.findByText(/3 gifts/)
    const when = screen.getByRole('group', { name: 'Occasion' })
    expect(within(when).getByRole('button', { name: 'Christmas' })).toBeInTheDocument()
    expect(within(when).queryByRole('button', { name: "Didem's birthday" })).not.toBeInTheDocument()
  })

  test('a gift with nobody picked goes under Not sure who yet', async () => {
    const { list } = open([])
    expect(await screen.findByText('No gift ideas yet. Who are we buying for?')).toBeInTheDocument()
    type('Candle')
    submit()
    expect(await screen.findByRole('region', { name: 'Not sure who yet' })).toBeInTheDocument()
    await waitFor(() => expect(list.items[0]).toMatchObject({ name: 'Candle', gift_for: null }))
  })

  test('the next occasion close by says how many are left to buy for', async () => {
    open(undefined, [occasionRow('Christmas', { id: christmas.id, kind: 'christmas', ...soon(10) })])
    expect(await screen.findByText(/^Christmas in 10 days: 1 gift still to buy$/)).toBeInTheDocument()
  })

  test('bought: who bought it, kept with who it was for, with Undo', async () => {
    const { list } = open()
    await screen.findByText(/3 gifts/)
    fireEvent.click(screen.getByRole('button', { name: 'Bought Book' }))
    expect(await screen.findByText('Book: bought!')).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Book')?.done_by).toBe(RADEK.id))
    fireEvent.click(screen.getByRole('button', { name: /^Bought \(1\)$/ }))
    expect(within(screen.getByRole('region', { name: 'Bought' })).getByText(/^Bought by you · .* · for Ole$/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Book')?.done_at).toBeNull())
  })

  test('the sheet changes who it is for and the occasion', async () => {
    const { list } = open()
    await screen.findByText(/3 gifts/)
    fireEvent.click(screen.getByRole('button', { name: 'Open Book' }))
    expect(screen.getByText(/Added by you/)).toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('group', { name: 'People' })).getByRole('button', { name: 'Mum' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Christmas' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Book')).toMatchObject({ gift_for: 'Mum', occasion_id: christmas.id }))
  })

  test('shows who added each gift', async () => {
    open()
    await screen.findByText(/3 gifts/)
    const gloves = screen.getByRole('button', { name: 'Open Gloves' })
    expect(within(gloves).getByText(/Didem/)).toBeInTheDocument()
  })
})

/** A month and day this many days from today. */
function soon(days: number): { month: number; day: number } {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return { month: d.getMonth() + 1, day: d.getDate() }
}
