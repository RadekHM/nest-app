import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'
import App from '../../App'
import { forgetRosterCheck, type ChampStats } from '../../lib/champ'
import { DIDEM, fakeApi, RADEK } from '../../test/fakeApi'

function open(hash: string, opts: Parameters<typeof fakeApi>[0] = {}) {
  window.location.hash = hash
  const fake = fakeApi({ loggedIn: true, enabled: ['games'], ...opts })
  render(<App api={fake.api} />)
  return fake
}

const pickChampion = async (typed: string, name: RegExp) => {
  fireEvent.change(await screen.findByLabelText('Guess a champion'), { target: { value: typed } })
  fireEvent.click(await within(screen.getByRole('list', { name: 'Champions' })).findByRole('button', { name }))
}

beforeEach(() => forgetRosterCheck())

describe('Daily Champ', () => {
  test('the games list shows it with what’s waiting', async () => {
    open('#/m/games', { gamesOff: ['doodle'] })
    const card = await screen.findByRole('button', { name: /Daily Champ/ })
    await waitFor(() => expect(card).toHaveTextContent("Guess today's champion"))
    expect(within(card).getByText('Your turn')).toBeInTheDocument()
  })

  test('a guess shows its tiles: the same, some in common, nothing in common, and the year', async () => {
    const fake = open('#/m/games/champ', { champAnswer: 103 })
    await pickChampion('kai', /Kai'Sa/)
    const card = await screen.findByRole('list', { name: "Kai'Sa's clues" })
    expect(within(card).getByLabelText('Range: Ranged, the same')).toHaveClass('tile--exact')
    expect(within(card).getByLabelText('Damage type: Mixed, some in common')).toHaveClass('tile--partial')
    expect(within(card).getByLabelText('Species: Human, not it')).toHaveClass('tile--none')
    expect(within(card).getByLabelText('Released: 2018, not it, it came out earlier')).toBeInTheDocument()
    expect(fake.api.champGuess).toHaveBeenCalledWith('champ-1', expect.any(String), 145)
    // Already guessed champions drop out of the list.
    fireEvent.change(screen.getByLabelText('Guess a champion'), { target: { value: 'kai' } })
    expect(await screen.findByText(/No champion by that name/)).toBeInTheDocument()
  })

  test('champions not ready yet can’t be picked', async () => {
    open('#/m/games/champ')
    fireEvent.change(await screen.findByLabelText('Guess a champion'), { target: { value: 'newc' } })
    expect(await screen.findByText(/No champion by that name/)).toBeInTheDocument()
  })

  test('Enter guesses the top match', async () => {
    const fake = open('#/m/games/champ')
    const box = await screen.findByLabelText('Guess a champion')
    await waitFor(() => expect(box).toBeEnabled())
    fireEvent.change(box, { target: { value: 'lu' } })
    fireEvent.submit(box.closest('form')!)
    await waitFor(() => expect(fake.api.champGuess).toHaveBeenCalledWith('champ-1', expect.any(String), 99))
  })

  test('finding it shows the champion, the time and the duel so far', async () => {
    open('#/m/games/champ', { champAnswer: 103 })
    await pickChampion('ah', /Ahri/)
    const found = await screen.findByRole('region', { name: "Today's champion" })
    expect(found).toHaveTextContent('Ahri')
    expect(found).toHaveTextContent('the Nine-Tailed Fox')
    expect(found).toHaveTextContent('Found in 1 guess · 1:15')
    const duel = screen.getByRole('region', { name: 'Today' })
    expect(duel).toHaveTextContent('Didem')
    expect(duel).toHaveTextContent('not started')
    expect(screen.queryByLabelText('Guess a champion')).not.toBeInTheDocument()
  })

  test('no signal keeps the guess and its id for the next tap', async () => {
    const fake = open('#/m/games/champ')
    await screen.findByLabelText('Guess a champion')
    fake.champ.offline = true
    await pickChampion('ga', /Garen/)
    expect(await screen.findByText('No signal. Garen is kept, tap it again.')).toBeInTheDocument()
    fake.champ.offline = false
    fireEvent.click(within(screen.getByRole('list', { name: 'Champions' })).getByRole('button', { name: /Garen/ }))
    await screen.findByRole('list', { name: "Garen's clues" })
    const ids = fake.api.champGuess.mock.calls.map((c) => c[1])
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe(ids[1])
  })

  test('hints open after 6, 12 and 18 guesses, and say what they are', async () => {
    const fake = open('#/m/games/champ', {
      champ: { me: { player: RADEK.id, started: true, solved: false, guesses: 6 } },
    })
    const hints = await screen.findByRole('list', { name: 'Hints' })
    expect(hints).toHaveTextContent('in 6 more guesses')
    expect(hints).toHaveTextContent('in 12 more guesses')
    fireEvent.click(within(hints).getByRole('button', { name: /Title/ }))
    await waitFor(() => expect(screen.getByRole('list', { name: 'Hints' })).toHaveTextContent('the Nine-Tailed Fox'))
    expect(fake.api.champHint).toHaveBeenCalledWith('champ-1', 'title')
  })

  test("once I've found it, I can see the other's guesses and yesterday's duel", async () => {
    open('#/m/games/champ', {
      me: DIDEM,
      champ: {
        me: { player: DIDEM.id, started: true, solved: true, guesses: 2, seconds: 40 },
        others: [{ player: RADEK.id, started: true, solved: true, guesses: 3, seconds: 95, hints: ['title'] }],
        outcome: { result: 'won', winner: DIDEM.id },
        champion: { key: 103, dd_id: 'Ahri', name: 'Ahri', title: 'the Nine-Tailed Fox' },
        yesterday: {
          round_id: 'y',
          day: '2026-11-30',
          champion: { key: 86, dd_id: 'Garen', name: 'Garen', title: 'The Might of Demacia' },
          outcome: { result: 'won', winner: RADEK.id },
          sides: [
            { player: RADEK.id, started: true, solved: true, guesses: 4, seconds: 61 },
            { player: DIDEM.id, started: true, solved: false, guesses: 9 },
          ],
        },
      },
      champGuesses: [
        {
          id: 'g1',
          player: RADEK.id,
          correct: false,
          created_at: '',
          result: { key: 238, dd_id: 'Zed', name: 'Zed', tiles: [{ trait: 'regions', value: ['Ionia'], match: 'exact' }] },
        },
      ],
    })
    const today = await screen.findByRole('region', { name: 'Today' })
    expect(today).toHaveTextContent('You won!')
    expect(today).toHaveTextContent('Radek3 guesses · 1:35Hints: title')
    fireEvent.click(screen.getByRole('button', { name: "See Radek's guesses" }))
    expect(screen.getByRole('list', { name: "Zed's clues" })).toBeInTheDocument()
    const yesterday = screen.getByRole('region', { name: 'Yesterday' })
    expect(yesterday).toHaveTextContent('Radek won')
    expect(yesterday).toHaveTextContent('Garen')
    expect(yesterday).toHaveTextContent("didn't find it in 9")
  })

  test('the Riot notice is on the page', async () => {
    open('#/m/games/champ')
    expect(await screen.findByText(/isn't endorsed by Riot Games/)).toBeInTheDocument()
  })

  test('a newer Data Dragon roster is sent to the database once', async () => {
    const fake = open('#/m/games/champ', { ddVersion: '15.25.1' })
    await waitFor(() => expect(fake.api.champRosterSync).toHaveBeenCalledTimes(1))
    expect(fake.champ.synced[0].version).toBe('15.25.1')
    expect(fake.champ.synced[0].roster.find((r) => r.id === 'Ahri')).toMatchObject({ key: '103' })
  })

  test('the same Data Dragon version sends nothing', async () => {
    const fake = open('#/m/games/champ', { ddVersion: '15.24.1' })
    await waitFor(() => expect(fake.api.ddragonVersion).toHaveBeenCalled())
    expect(fake.api.ddragonRoster).not.toHaveBeenCalled()
  })
})

describe('the head-to-head dashboard', () => {
  const stats: ChampStats = {
    period: 'all',
    days: 45,
    draws: 0,
    players: [
      { player: RADEK.id, wins: 24, played: 45, solved: 44, average_guesses: 4.2, perfect: 3, fastest_seconds: 38, longest_streak: 6, current_streak: 2 },
      { player: DIDEM.id, wins: 21, played: 45, solved: 45, average_guesses: 4.5, perfect: 5, fastest_seconds: 51, longest_streak: 8, current_streak: 0 },
    ],
  }

  test('wins side by side, then the rows, with a switch for the period', async () => {
    const fake = open('#/m/games/dashboards', { champStats: stats })
    const board = await screen.findByRole('region', { name: 'Daily Champ · head to head' })
    await waitFor(() => expect(within(board).getByRole('img', { name: 'Wins: you 24, Didem 21' })).toBeInTheDocument())
    const row = (label: string) => within(board).getByText(label).parentElement!
    expect(row('Average guesses')).toHaveTextContent('4.2Average guesses4.5')
    expect(row('Longest win streak')).toHaveTextContent('6Longest win streak8')
    expect(row('Perfect guesses')).toHaveTextContent('3Perfect guesses5')
    expect(row('Fastest solve')).toHaveTextContent('38 sFastest solve51 s')
    fireEvent.click(within(board).getByRole('tab', { name: 'This week' }))
    await waitFor(() => expect(fake.champ.periods).toEqual(['all', 'week']))
  })
})

describe('champions in Run the nest', () => {
  test('a new champion waits for its traits, and the admin puts it in the draw', async () => {
    const fake = open('#/admin')
    const panel = await screen.findByRole('region', { name: 'Daily Champ champions' })
    await waitFor(() => expect(panel).toHaveTextContent('5 in the daily draw, 1 waiting for their traits'))
    fireEvent.click(within(panel).getByRole('button', { name: /Newcomer/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Change Newcomer' })
    for (const [legend, value] of [
      ['Position', 'Mid'],
      ['Class', 'Mage'],
      ['Damage type', 'AP'],
      ['Species', 'Human'],
      ['Range', 'Ranged'],
      ['Resource', 'Mana'],
      ['Gender', 'Female'],
    ]) {
      fireEvent.click(within(within(sheet).getByRole('group', { name: legend })).getByRole('button', { name: value }))
    }
    fireEvent.change(within(sheet).getByLabelText('First released (year)'), { target: { value: '2026' } })
    fireEvent.change(within(sheet).getByLabelText('Lore fact 1 (without the name)'), { target: { value: 'A brand new mage.' } })
    fireEvent.click(within(sheet).getByRole('switch', { name: 'In the daily draw' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(fake.champ.saved).toHaveLength(1))
    expect(fake.champ.saved[0]).toEqual({
      key: 990,
      traits: {
        title: 'the Brand New',
        positions: ['Mid'],
        classes: ['Mage'],
        damage: 'AP',
        species: ['Human'],
        ranges: ['Ranged'],
        resources: ['Mana'],
        gender: 'Female',
        release_year: 2026,
        lore: ['A brand new mage.'],
        ready: true,
      },
    })
    expect(await screen.findByText('Newcomer is in the daily draw')).toBeInTheDocument()
  })

  test('Didem has no champion admin', async () => {
    open('#/m/games/champ', { me: DIDEM })
    await screen.findByLabelText('Guess a champion')
    expect(screen.queryByRole('region', { name: 'Daily Champ champions' })).not.toBeInTheDocument()
  })
})
