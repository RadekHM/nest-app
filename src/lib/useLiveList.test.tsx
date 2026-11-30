import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { DIDEM, fakeApi, itemRow, LIST_ID } from '../test/fakeApi'
import { NestProvider } from './nest'
import { useNest } from './nest-context'
import { useLiveList } from './useLiveList'

function Probe() {
  const list = useLiveList(LIST_ID)
  return (
    <div>
      <ul>
        {list.items.map((i) => (
          <li key={i.id}>
            {i.name} {i.got}/{i.quantity}
            <button type="button" onClick={() => list.change(i.id, { got: i.got + 1 })}>
              tick {i.name}
            </button>
          </li>
        ))}
      </ul>
      <p>waiting {list.waiting}</p>
      <p>others {list.others.map((o) => o.user_id).join(',')}</p>
      <button type="button" onClick={() => list.add({ name: 'Eggs', quantity: 1, unit: null, note: null, section: 'dairy' })}>
        add eggs
      </button>
      <button type="button" onClick={list.finish}>
        finish
      </button>
    </div>
  )
}

function Ready() {
  const { state } = useNest()
  return state.status === 'ready' ? <Probe /> : null
}

function setup(items = [itemRow('Milk', { quantity: 2 })]) {
  const fake = fakeApi({ loggedIn: true, items })
  render(
    <NestProvider api={fake.api}>
      <Ready />
    </NestProvider>,
  )
  return fake
}

describe('a live list', () => {
  test('shows what is on the server', async () => {
    setup()
    expect(await screen.findByText(/Milk 0\/2/)).toBeInTheDocument()
  })

  test('an add shows at once and reaches the server', async () => {
    const { list } = setup()
    await screen.findByRole('button', { name: 'tick Milk' })
    fireEvent.click(screen.getByRole('button', { name: 'add eggs' }))
    expect(screen.getByText(/Eggs 0\/1/)).toBeInTheDocument()
    await waitFor(() => expect(list.items.map((i) => i.name)).toContain('Eggs'))
    expect(screen.getByText('waiting 0')).toBeInTheDocument()
  })

  test('without signal, changes wait on the phone and go when it comes back', async () => {
    const { list } = setup()
    await screen.findByRole('button', { name: 'tick Milk' })
    list.offline = true
    fireEvent.click(screen.getByRole('button', { name: 'tick Milk' }))
    fireEvent.click(screen.getByRole('button', { name: 'add eggs' }))
    expect(screen.getByText(/Milk 1\/2/)).toBeInTheDocument()
    expect(await screen.findByText('waiting 2')).toBeInTheDocument()
    expect(window.localStorage.getItem(`nest.outbox.${LIST_ID}`)).toContain('Eggs')

    list.offline = false
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(screen.getByText('waiting 0')).toBeInTheDocument())
    expect(list.items.find((i) => i.name === 'Milk')?.got).toBe(1)
    expect(list.items.map((i) => i.name)).toContain('Eggs')
  })

  test('opened without signal, it shows the saved list and fetches the new one later', async () => {
    window.localStorage.setItem(`nest.list.${LIST_ID}`, JSON.stringify([itemRow('Milk', { quantity: 2 })]))
    const fake = fakeApi({ loggedIn: true, items: [itemRow('Milk', { quantity: 2 }), itemRow('Bread', { added_by: DIDEM.id })] })
    fake.list.offline = true
    render(
      <NestProvider api={fake.api}>
        <Ready />
      </NestProvider>,
    )
    expect(await screen.findByText(/Milk 0\/2/)).toBeInTheDocument()
    expect(screen.queryByText(/Bread/)).not.toBeInTheDocument()

    fake.list.offline = false
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(await screen.findByText(/Bread 0\/1/)).toBeInTheDocument()
  })

  test("the other phone's changes arrive live", async () => {
    const { list } = setup()
    await screen.findByRole('button', { name: 'tick Milk' })
    act(() => list.live?.onRow(itemRow('Bread', { added_by: DIDEM.id })))
    expect(screen.getByText(/Bread 0\/1/)).toBeInTheDocument()
    act(() => list.live?.onRemove('item-bread'))
    expect(screen.queryByText(/Bread/)).not.toBeInTheDocument()
  })

  test('shows who else has the list open, but not ourselves', async () => {
    const { list } = setup()
    await screen.findByRole('button', { name: 'tick Milk' })
    act(() =>
      list.live?.onPresence([
        { user_id: 'u-radek', ticked_at: null },
        { user_id: DIDEM.id, ticked_at: null },
        { user_id: DIDEM.id, ticked_at: null },
      ]),
    )
    expect(screen.getByText(`others ${DIDEM.id}`)).toBeInTheDocument()
  })

  test('done shopping keeps what is still missing', async () => {
    const { list } = setup([itemRow('Milk', { quantity: 2, got: 1 }), itemRow('Bread', { got: 1 })])
    await screen.findByRole('button', { name: 'tick Milk' })
    fireEvent.click(screen.getByRole('button', { name: 'finish' }))
    expect(screen.queryByText(/Bread/)).not.toBeInTheDocument()
    expect(screen.getByText(/Milk 0\/1/)).toBeInTheDocument()
    await waitFor(() => expect(list.sent).toContainEqual({ kind: 'finish', list_id: LIST_ID }))
  })
})
