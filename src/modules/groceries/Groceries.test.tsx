import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import App from '../../App'
import type { MemoryRow } from '../../lib/api'
import { fakeApi, itemRow } from '../../test/fakeApi'

afterEach(() => {
  vi.useRealTimers()
})

function open(items = [itemRow('Milk', { quantity: 2, section: 'dairy' }), itemRow('Bananas', { section: 'fruit_veg' })], memory: MemoryRow[] = []) {
  window.location.hash = '#/m/groceries'
  const fake = fakeApi({ loggedIn: true, enabled: ['groceries'], items })
  fake.list.memory = memory
  render(<App api={fake.api} />)
  return fake
}

const addBox = () => screen.getByLabelText('Add to the list')
const type = (value: string) => fireEvent.change(addBox(), { target: { value } })
const submit = () => fireEvent.submit(addBox().closest('form') as HTMLFormElement)

describe('the grocery list', () => {
  test('groups what we need by shop section, in shop order', async () => {
    open()
    await screen.findByText('2 things to get')
    const sections = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(sections).toEqual(['Fruit & veg', 'Dairy & eggs'])
    expect(within(screen.getByRole('region', { name: 'Dairy & eggs' })).getByText('× 2')).toBeInTheDocument()
  })

  test('typing "2 eggs" adds two eggs under dairy', async () => {
    const { list } = open()
    await screen.findByText('2 things to get')
    type('2 eggs')
    submit()
    const dairy = screen.getByRole('region', { name: 'Dairy & eggs' })
    expect(within(dairy).getByRole('button', { name: 'Edit Eggs' })).toHaveTextContent('× 2')
    expect(addBox()).toHaveValue('')
    await waitFor(() => expect(list.items.find((i) => i.name === 'Eggs')).toMatchObject({ quantity: 2, section: 'dairy' }))
  })

  test('adding something already on the list asks for more of it instead', async () => {
    const { list } = open()
    await screen.findByText('2 things to get')
    type('milk')
    submit()
    expect(await screen.findByRole('status')).toHaveTextContent('Milk: 3 now')
    await waitFor(() => expect(list.items.find((i) => i.name === 'Milk')?.quantity).toBe(3))
    expect(list.items.filter((i) => i.name === 'Milk')).toHaveLength(1)
  })

  test('each tick finds one, and a fully found item goes to the basket', async () => {
    open()
    await screen.findByText('2 things to get')
    fireEvent.click(screen.getByRole('button', { name: 'Tick Milk' }))
    expect(await screen.findByText('1 of 2 found')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Tick Milk' }))
    const basket = await screen.findByRole('region', { name: 'In the basket' })
    expect(within(basket).getByRole('button', { name: 'Edit Milk' })).toBeInTheDocument()
    expect(screen.getByText('1 thing to get')).toBeInTheDocument()
  })

  test('a part-found item can be taken back to none found', async () => {
    const { list } = open([itemRow('Milk', { quantity: 2, got: 1, section: 'dairy' })])
    expect(await screen.findByText('1 of 2 found')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Take one Milk back' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Milk')?.got).toBe(0))
    expect(screen.queryByText('1 of 2 found')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Take one Milk back' })).not.toBeInTheDocument()
  })

  test('a mis-tap in the basket puts one back', async () => {
    open([itemRow('Bread', { got: 1, section: 'bread' }), itemRow('Salt')])
    const basket = await screen.findByRole('region', { name: 'In the basket' })
    fireEvent.click(within(basket).getByRole('button', { name: 'Put back Bread' }))
    expect(await screen.findByRole('region', { name: 'Bread & bakery' })).toBeInTheDocument()
  })

  test('ticking the last thing hatches the chick', async () => {
    open([itemRow('Bread', { section: 'bread' })])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Bread' }))
    expect(await screen.findByText('All done!')).toBeInTheDocument()
  })

  test('ticking the last two right after each other hatches it too', async () => {
    open([itemRow('Bread', { section: 'bread' }), itemRow('Salt')])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Bread' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tick Salt' }))
    expect(await screen.findByText('All done!')).toBeInTheDocument()
  })

  test('removing the last thing is no reason to celebrate', async () => {
    open([itemRow('Bread', { section: 'bread' })])
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Bread' }))
    fireEvent.click(screen.getByRole('button', { name: /Remove/ }))
    expect(await screen.findByText('Nothing to get right now')).toBeInTheDocument()
    expect(screen.queryByText('All done!')).not.toBeInTheDocument()
  })

  test('done shopping keeps the rest for next time, and can be undone', async () => {
    const { list } = open([itemRow('Milk', { quantity: 3, got: 2, section: 'dairy' }), itemRow('Bread', { got: 1, section: 'bread' })])
    fireEvent.click(await screen.findByRole('button', { name: 'Done shopping' }))
    expect(await screen.findByRole('status')).toHaveTextContent('1 left for next time')
    expect(screen.queryByText('Bread')).not.toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Dairy & eggs' })).getByRole('button', { name: 'Edit Milk' })).not.toHaveTextContent('× ')
    await waitFor(() => expect(list.sent).toContainEqual({ kind: 'finish', list_id: 'list-1' }))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('region', { name: 'In the basket' })).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Bread')).toMatchObject({ got: 1 }))
    expect(list.items.find((i) => i.name === 'Milk')).toMatchObject({ quantity: 3, got: 2 })
  })

  test('an item can be renamed, noted and moved; removing it can be undone', async () => {
    const { list } = open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Bananas' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit Bananas' })
    fireEvent.change(within(sheet).getByLabelText('Note'), { target: { value: 'ripe ones' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'One more' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Other' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Bananas')).toMatchObject({ note: 'ripe ones', quantity: 2, section: 'other' }))
    expect(screen.getByText('ripe ones')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Edit Bananas' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(screen.queryByRole('button', { name: 'Edit Bananas' })).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('button', { name: 'Edit Bananas' })).toBeInTheDocument()
  })

  test('suggests things we have bought before, and usuals in one tap', async () => {
    const memory: MemoryRow[] = [
      { name_key: 'oat milk', name: 'Oat milk', section: 'dairy', times_added: 5, last_added_at: '2026-11-20T10:00:00Z' },
      { name_key: 'halloumi', name: 'Halloumi', section: 'dairy', times_added: 3, last_added_at: '2026-11-20T10:00:00Z' },
      { name_key: 'bananas', name: 'Bananas', section: 'fruit_veg', times_added: 9, last_added_at: '2026-11-20T10:00:00Z' },
    ]
    const { list } = open(undefined, memory)
    const usuals = await screen.findByRole('region', { name: 'Usuals' })
    // Bananas are already on the list, so they aren't offered again.
    expect(within(usuals).getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Oat milk', 'Halloumi'])

    type('hal')
    fireEvent.click(within(screen.getByRole('list', { name: 'Suggestions' })).getByRole('button', { name: 'Halloumi' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Halloumi')?.section).toBe('dairy'))
  })

  test('says when the other person is shopping', async () => {
    const { list } = open()
    await screen.findByText('2 things to get')
    act(() => list.live?.onPresence([{ user_id: 'u-didem', ticked_at: '2026-11-28T18:00:00Z' }]))
    expect(screen.getByText('Didem is shopping')).toBeInTheDocument()
  })

  test('an empty list is a quiet nest', async () => {
    open([])
    expect(await screen.findByText('Nothing to buy')).toBeInTheDocument()
    expect(screen.getByText('Nothing to get right now')).toBeInTheDocument()
  })
})

test('without signal, the usuals come from last time', async () => {
  const coffee = { name_key: 'coffee', name: 'Coffee', section: 'dry_goods', times_added: 4, last_added_at: '2026-11-20T10:00:00Z', usually_at_home: false }
  window.localStorage.setItem('nest.groceries.memory', JSON.stringify([coffee]))
  const fake = open()
  vi.mocked(fake.api.groceryMemory).mockRejectedValue(new Error('offline'))
  expect(await screen.findByRole('button', { name: 'Add Coffee' })).toBeInTheDocument()
})

describe('Everything', () => {
  test('shows how many things to get', async () => {
    window.location.hash = '#/all'
    const fake = fakeApi({ loggedIn: true, enabled: ['groceries'], items: [itemRow('Milk'), itemRow('Eggs'), itemRow('Bread', { got: 1 })] })
    render(<App api={fake.api} />)
    const card = await screen.findByRole('button', { name: /^Groceries/ })
    await waitFor(() => expect(card).toHaveTextContent('2 things to get'))
  })
})

describe('our own lists', () => {
  const IKEA = { id: 'list-ikea', name: 'IKEA' }

  function openWithIkea() {
    window.location.hash = '#/m/groceries'
    const fake = fakeApi({
      loggedIn: true,
      enabled: ['groceries'],
      shopping: [IKEA],
      items: [itemRow('Milk', { section: 'dairy' }), itemRow('Lamp', { list_id: IKEA.id }), itemRow('Hooks', { list_id: IKEA.id, quantity: 4 })],
    })
    fake.list.memory = [{ name_key: 'coffee', name: 'Coffee', section: 'dry_goods', times_added: 4, last_added_at: '2026-11-20T10:00:00Z' }]
    render(<App api={fake.api} />)
    return fake
  }

  const tab = (name: RegExp) => within(screen.getByRole('navigation', { name: 'Lists' })).getByRole('button', { name })

  test('each list has a tab with what is left on it', async () => {
    openWithIkea()
    await screen.findByText('1 thing to get')
    await waitFor(() => expect(tab(/^IKEA/)).toHaveTextContent('IKEA2'))
    expect(tab(/^Groceries/)).toHaveAttribute('aria-current', 'page')
  })

  test('our own list is a plain checklist without shop sections or usuals', async () => {
    const { list } = openWithIkea()
    await screen.findByRole('region', { name: 'Usuals' })
    fireEvent.click(tab(/^IKEA/))
    expect(await screen.findByRole('heading', { name: 'IKEA' })).toBeInTheDocument()
    expect(await screen.findByText('2 things to get')).toBeInTheDocument()
    expect(screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))).toEqual(['To get'])

    type('2 frames')
    submit()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Frames')).toMatchObject({ list_id: IKEA.id, section: 'other', quantity: 2 }))
    fireEvent.click(screen.getByRole('button', { name: 'Edit Lamp' }))
    expect(within(screen.getByRole('dialog')).queryByText('Section')).not.toBeInTheDocument()
  })

  test('the phone remembers which list was open', async () => {
    openWithIkea()
    fireEvent.click(await screen.findByRole('button', { name: /^IKEA/ }))
    expect(window.localStorage.getItem('nest.groceries.current')).toBe(IKEA.id)
  })

  test('a new list opens straight away', async () => {
    const { api } = openWithIkea()
    await screen.findByText('1 thing to get')
    fireEvent.click(tab(/New list/))
    const sheet = screen.getByRole('dialog', { name: 'New list' })
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: '  Pharmacy ' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create' }))
    expect(await screen.findByRole('heading', { name: 'Pharmacy' })).toBeInTheDocument()
    expect(api.createShoppingList).toHaveBeenCalledWith('hh', expect.any(String), 'Pharmacy', 2)
    expect(await screen.findByText('Nothing on this list')).toBeInTheDocument()
  })

  test('a list can be renamed, and removed with Undo', async () => {
    const { api } = openWithIkea()
    fireEvent.click(await screen.findByRole('button', { name: /^IKEA/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Change IKEA' }))
    const sheet = screen.getByRole('dialog', { name: 'Change IKEA' })
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: 'IKEA Furuset' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))
    expect(await screen.findByRole('heading', { name: 'IKEA Furuset' })).toBeInTheDocument()
    expect(api.renameList).toHaveBeenCalledWith(IKEA.id, 'IKEA Furuset')

    fireEvent.click(screen.getByRole('button', { name: 'Change IKEA Furuset' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove list' }))
    expect(await screen.findByRole('heading', { name: 'Groceries' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^IKEA/ })).not.toBeInTheDocument()

    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(await screen.findByRole('heading', { name: 'IKEA Furuset' })).toBeInTheDocument()
    expect(api.archiveList).toHaveBeenLastCalledWith(IKEA.id, false)
  })

  test('the main list cannot be renamed or removed', async () => {
    openWithIkea()
    await screen.findByText('1 thing to get')
    expect(screen.queryByRole('button', { name: /^Change/ })).not.toBeInTheDocument()
  })

  test('Everything and the basket in the room add up every list', async () => {
    window.location.hash = '#/all'
    const fake = fakeApi({
      loggedIn: true,
      enabled: ['groceries'],
      shopping: [IKEA],
      items: [itemRow('Milk'), itemRow('Lamp', { list_id: IKEA.id }), itemRow('Hooks', { list_id: IKEA.id })],
    })
    render(<App api={fake.api} />)
    const card = await screen.findByRole('button', { name: /^Groceries/ })
    await waitFor(() => expect(card).toHaveTextContent('3 things to get'))

    fireEvent.click(screen.getByRole('button', { name: 'Home' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Groceries' })).toHaveAccessibleDescription('3 to get'))
  })
})
