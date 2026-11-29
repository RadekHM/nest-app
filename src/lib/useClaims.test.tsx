import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { claimRow, fakeApi, itemRow } from '../test/fakeApi'
import { NestProvider } from './nest'
import { useNest } from './nest-context'
import { applyClaimOp, useClaims } from './useClaims'

function Probe() {
  const claims = useClaims('v1')
  return (
    <div>
      <ul>
        {[...claims.byWish.values()].map((c) => (
          <li key={c.item_id}>
            {c.item_id} {c.state}
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => claims.send({ kind: 'claim', item_id: 'item-bag' })}>
        claim bag
      </button>
      <button type="button" onClick={() => claims.send({ kind: 'give', item_id: 'item-bag' })}>
        give bag
      </button>
    </div>
  )
}

function Ready() {
  const { state } = useNest()
  return state.status === 'ready' ? <Probe /> : null
}

function setup(claims = [claimRow('item-hat', { state: 'bought' })]) {
  const fake = fakeApi({ loggedIn: true, items: [itemRow('Bag', { wish_for: 'u-didem' })], claims })
  render(
    <NestProvider api={fake.api}>
      <Ready />
    </NestProvider>,
  )
  return fake
}

describe('claims', () => {
  test('shows what the server lets us see', async () => {
    setup()
    expect(await screen.findByText('item-hat bought')).toBeInTheDocument()
  })

  test('a claim shows at once and reaches the server', async () => {
    const { list } = setup()
    await screen.findByText('item-hat bought')
    fireEvent.click(screen.getByRole('button', { name: 'claim bag' }))
    expect(screen.getByText('item-bag claimed')).toBeInTheDocument()
    await waitFor(() => expect(list.claims.map((c) => c.item_id)).toContain('item-bag'))
  })

  test('without signal, a claim waits on the phone and goes when it comes back', async () => {
    const { list } = setup()
    await screen.findByText('item-hat bought')
    list.offline = true
    fireEvent.click(screen.getByRole('button', { name: 'claim bag' }))
    expect(screen.getByText('item-bag claimed')).toBeInTheDocument()
    await waitFor(() => expect(window.localStorage.getItem('nest.claims.outbox.u-radek')).toContain('item-bag'))

    list.offline = false
    await act(async () => window.dispatchEvent(new Event('online')))
    await waitFor(() => expect(list.claims.map((c) => c.item_id)).toContain('item-bag'))
    expect(window.localStorage.getItem('nest.claims.outbox.u-radek')).toBeNull()
  })

  test('giving ticks the wish on the server', async () => {
    const { list } = setup([claimRow('item-bag', { state: 'bought' })])
    await screen.findByText('item-bag bought')
    fireEvent.click(screen.getByRole('button', { name: 'give bag' }))
    expect(screen.getByText('item-bag given')).toBeInTheDocument()
    await waitFor(() => expect(list.items[0].got).toBe(1))
  })
})

describe('applying a claim change', () => {
  const now = '2026-12-24T18:00:00Z'

  test('claim, move on, drop', () => {
    let claims = applyClaimOp([], { kind: 'claim', item_id: 'a' }, 'me', now)
    expect(claims).toEqual([claimRow('a', { claimed_by: 'me', created_at: now })])
    // Claiming again changes nothing.
    expect(applyClaimOp(claims, { kind: 'claim', item_id: 'a' }, 'me', now)).toBe(claims)
    claims = applyClaimOp(claims, { kind: 'state', item_id: 'a', state: 'bought' }, 'me', now)
    expect(claims[0].state).toBe('bought')
    claims = applyClaimOp(claims, { kind: 'give', item_id: 'a' }, 'me', now)
    expect(claims[0]).toMatchObject({ state: 'given', given_at: now })
    claims = applyClaimOp(claims, { kind: 'ungive', item_id: 'a' }, 'me', now)
    expect(claims[0]).toMatchObject({ state: 'bought', given_at: null })
    expect(applyClaimOp(claims, { kind: 'drop', item_id: 'a' }, 'me', now)).toEqual([])
  })
})
