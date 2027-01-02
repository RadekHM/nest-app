import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import App from '../App'
import type { CoinJar } from '../lib/coins'
import { DIDEM, fakeApi, RADEK } from '../test/fakeApi'

const JAR: CoinJar = {
  coins: 2035,
  people: [
    { person: RADEK.id, coins: 15, week: 5 },
    { person: null, coins: 20, week: 20 },
  ],
  rates: [
    { reason: 'todos.done', coins: 10 },
    { reason: 'games.champ', coins: 3 },
    { reason: 'todos.brand_new', coins: 7 },
  ],
}

describe('the coin jar', () => {
  test('Home shows what we have; a tap shows who earned it and how to earn more', async () => {
    const { api } = fakeApi({ loggedIn: true, enabled: ['todos'], coins: JAR })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Our coins: 2,035' }))

    const sheet = within(screen.getByRole('dialog', { name: 'Our coin jar' }))
    expect(sheet.getByText('Radek').closest('li')).toHaveTextContent('5 coins')
    expect(sheet.getByText('Didem').closest('li')).toHaveTextContent('0 coins')
    expect(sheet.getByText('Together').closest('li')).toHaveTextContent('20 coins')
    // Only modules that are on, and nothing this version has no words for.
    expect(sheet.getByText('Finish a job')).toBeInTheDocument()
    expect(sheet.queryByText('Find the Daily Champ')).not.toBeInTheDocument()
    expect(sheet.queryByText(/brand/)).not.toBeInTheDocument()

    fireEvent.click(sheet.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  test('coins I earn pop up and join together; the other person’s only fill the jar', async () => {
    const { api, coins } = fakeApi({ loggedIn: true, enabled: ['todos'], coins: JAR })
    render(<App api={api} />)
    await screen.findByRole('button', { name: 'Our coins: 2,035' })

    act(() => coins.earn({ person: DIDEM.id, reason: 'todos.done', coins: 10 }))
    await screen.findByRole('button', { name: 'Our coins: 2,045' })
    expect(screen.queryByText(/for the jar/)).not.toBeInTheDocument()

    act(() => coins.earn({ person: RADEK.id, reason: 'todos.done', coins: 10 }))
    expect(screen.getByText('10 coins for the jar')).toBeInTheDocument()
    act(() => coins.earn({ person: RADEK.id, reason: 'games.champ', coins: 3 }))
    expect(screen.getByText('13 coins for the jar')).toBeInTheDocument()
    await screen.findByRole('button', { name: 'Our coins: 2,058' })
  })

  test('without signal it shows the jar from last time', async () => {
    window.localStorage.setItem('nest.coins', JSON.stringify(JAR))
    const { api } = fakeApi({ loggedIn: true })
    api.coinJar.mockRejectedValue(new Error('offline'))
    render(<App api={api} />)
    expect(await screen.findByRole('button', { name: 'Our coins: 2,035' })).toBeInTheDocument()
  })
})
