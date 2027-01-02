import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import App from '../../App'
import { DIDEM, fakeApi, RADEK } from '../../test/fakeApi'

// The test browser can't paint; the boards work without it.
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
})

const CHOICES = [
  { word: 'cat', level: 1 as const, category: 'Animals' },
  { word: 'cactus', level: 2 as const, category: 'Outdoors' },
  { word: 'time machine', level: 3 as const, category: 'Things' },
]

const DRAWING = [{ c: '#23302a', w: 14, p: [100, 100, 500, 500, 900, 100] }]

function open(hash: string, opts: Parameters<typeof fakeApi>[0] = {}) {
  window.location.hash = hash
  const fake = fakeApi({ loggedIn: true, enabled: ['games'], ...opts })
  render(<App api={fake.api} />)
  return fake
}

function drawOnBoard() {
  const canvas = screen.getByLabelText('Drawing board')
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
  fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 40, clientY: 40, pointerType: 'touch' })
  fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 200, clientY: 200, pointerType: 'touch' })
  fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'touch' })
}

describe('the games list', () => {
  test('shows Doodle with what’s waiting and the streak', async () => {
    open('#/m/games', { doodle: { state: 'drawing', drawer: RADEK.id, choices: CHOICES } })
    const card = await screen.findByRole('button', { name: /Doodle/ })
    await waitFor(() => expect(card).toHaveTextContent('Your turn to draw'))
    expect(card).toHaveTextContent('Streak 3 · 1 pillow')
    expect(within(card).getByText('Your turn')).toBeInTheDocument()
  })

  test('a game that’s switched off isn’t there', async () => {
    open('#/m/games', { gamesOff: ['doodle', 'champ'] })
    expect(await screen.findByText('No games are switched on right now.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Doodle/ })).not.toBeInTheDocument()
  })

  test('the toggle shows the dashboards, one per game', async () => {
    open('#/m/games', {
      doodleStats: { won: [4, 2, 1], lost: 1, missed: 0, points: 11, average_guesses: 2.5, drawings: 8 },
    })
    fireEvent.click(await screen.findByRole('tab', { name: 'Dashboards' }))
    const board = await screen.findByRole('region', { name: 'Doodle · together' })
    await waitFor(() => expect(within(board).getByText('11')).toBeInTheDocument())
    expect(within(board).getByText('Words guessed').nextSibling).toHaveTextContent('7')
    expect(within(board).getByText('Average guesses').nextSibling).toHaveTextContent('2.5')
    expect(within(board).getByText('Best streak').nextSibling).toHaveTextContent('5')
    expect(window.location.hash).toBe('#/m/games/dashboards')
  })
})

describe('drawing', () => {
  test('the drawer picks a word, draws it and sends it', async () => {
    const { api, games } = open('#/m/games/doodle', { doodle: { state: 'drawing', drawer: RADEK.id, choices: CHOICES } })
    expect(await screen.findByRole('region', { name: 'Pick a word' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /cactus/ }))
    await waitFor(() => expect(api.doodlePick).toHaveBeenCalledWith('round-1', 1))
    const send = await screen.findByRole('button', { name: 'Send it' })
    expect(screen.getByText('cactus')).toBeInTheDocument()
    expect(send).toBeDisabled()
    drawOnBoard()
    expect(send).toBeEnabled()
    fireEvent.click(send)
    await waitFor(() => expect(api.doodleSend).toHaveBeenCalled())
    expect(games.strokes).toEqual([{ c: '#23302a', w: 14, p: [100, 100, 500, 500] }])
    expect(await screen.findByText(/Watch Didem's guesses come in/)).toBeInTheDocument()
    // The draft on the phone is gone once it's sent.
    expect(window.localStorage.getItem('nest.doodle.draft')).toBeNull()
  })

  test('the guesser waits while the drawer draws', async () => {
    open('#/m/games/doodle', { me: DIDEM, doodle: { state: 'drawing', drawer: RADEK.id } })
    expect(await screen.findByText(/Radek is drawing\. It'll appear here/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Drawing board')).not.toBeInTheDocument()
  })

  test('the drawer sees guesses arrive live', async () => {
    const { games } = open('#/m/games/doodle', {
      doodle: { state: 'guessing', drawer: RADEK.id, word: 'cactus', level: 2 },
      doodleStrokes: DRAWING,
    })
    expect(await screen.findByText(/Watch Didem's guesses come in/)).toBeInTheDocument()
    act(() =>
      games.live?.onGuess({ id: 'g1', round_id: 'round-1', player: DIDEM.id, guess: 'tree', correct: false, created_at: '' }),
    )
    expect(within(screen.getByRole('list', { name: 'Guesses' })).getByText('tree')).toBeInTheDocument()
  })
})

describe('the streak', () => {
  test('grows as a bird in a nest, with pillows saved', async () => {
    open('#/m/games/doodle', {
      doodle: { state: 'drawing', drawer: RADEK.id, choices: CHOICES, streak: { current: 7, best: 9, pillows: 2, won_toward_pillow: 0 } },
    })
    const streak = await screen.findByRole('region', { name: 'Streak 7, best 9, 2 of 3 pillows' })
    expect(streak).toHaveClass('streak--chick', 'streak--fresh')
    expect(streak).toHaveTextContent('Hatched!')
    expect(streak).toHaveTextContent('7 more wins until it grows feathers')
    expect(streak.querySelectorAll('.pillow--full')).toHaveLength(2)
  })
})

describe('guessing', () => {
  const asGuesser = (extra: Parameters<typeof fakeApi>[0] = {}) =>
    open('#/m/games/doodle', {
      me: DIDEM,
      doodle: { state: 'guessing', drawer: RADEK.id, wrong: 0, hint: {} },
      doodleWord: 'cactus',
      doodleStrokes: DRAWING,
      ...extra,
    })

  const guess = (text: string) => {
    fireEvent.change(screen.getByLabelText('Your guess'), { target: { value: text } })
    fireEvent.click(screen.getByRole('button', { name: 'Guess' }))
  }

  test('the drawing replays, and wrong guesses count down', async () => {
    asGuesser()
    expect(await screen.findByRole('img', { name: "Radek's drawing" })).toBeInTheDocument()
    expect(screen.getByText(/10 guesses left · Hint in 3 more guesses/)).toBeInTheDocument()
    guess('tree')
    expect(await screen.findByText(/9 guesses left · Hint in 2 more guesses/)).toBeInTheDocument()
    expect(within(screen.getByRole('list', { name: 'Guesses' })).getByText('tree')).toBeInTheDocument()
    expect(screen.getByLabelText('Your guess')).toHaveValue('')
  })

  test('hints show once earned', async () => {
    asGuesser({ doodle: { state: 'guessing', drawer: RADEK.id, wrong: 7, hint: { pattern: '______', first: 'C', category: 'Outdoors' } } })
    const hints = await screen.findByLabelText('Hints')
    expect(hints).toHaveTextContent('_ _ _ _ _ _')
    expect(hints).toHaveTextContent('Starts with C')
    expect(hints).toHaveTextContent('Outdoors')
    expect(screen.getByText('3 guesses left')).toBeInTheDocument()
  })

  test('the right guess hatches the egg and shows the word', async () => {
    asGuesser()
    await screen.findByLabelText('Your guess')
    guess('Cactus')
    expect(await screen.findByText('You got it!')).toBeInTheDocument()
    expect(screen.getByText('The word was')).toBeInTheDocument()
    expect(screen.getByText(/2 points for us/)).toBeInTheDocument()
    expect(screen.queryByLabelText('Your guess')).not.toBeInTheDocument()
  })

  test('without signal the guess is kept, and sent again with the same id', async () => {
    const { api, games } = asGuesser()
    await screen.findByLabelText('Your guess')
    games.offline = true
    guess('tree')
    expect(await screen.findByText('No signal. Your guess is kept, tap Guess again.')).toBeInTheDocument()
    expect(screen.getByLabelText('Your guess')).toHaveValue('tree')
    games.offline = false
    fireEvent.click(screen.getByRole('button', { name: 'Guess' }))
    await waitFor(() => expect(api.doodleGuess).toHaveBeenCalledTimes(2))
    const [first, second] = vi.mocked(api.doodleGuess).mock.calls
    expect(second[1]).toBe(first[1])
  })
})

describe('the Sketchbook and our words', () => {
  test('lists the drawings, and opens one to watch again', async () => {
    open('#/m/games/sketchbook', {
      sketchbook: [
        { round_id: 'r2', day: '2026-11-30', drawer: DIDEM.id, state: 'won', points: 3, word: 'volcano', level: 3, strokes: DRAWING },
        { round_id: 'r1', day: '2026-11-29', drawer: RADEK.id, state: 'lost', points: null, word: 'kite', level: 1, strokes: DRAWING },
      ],
    })
    const page = await screen.findByRole('button', { name: 'volcano by Didem, Monday 30 November' })
    expect(screen.getByRole('button', { name: 'kite by Radek, Sunday 29 November' })).toHaveTextContent('Not guessed')
    fireEvent.click(page)
    expect(await screen.findByRole('heading', { name: 'Volcano' })).toBeInTheDocument()
    expect(screen.getByText(/Drawn by Didem · Guessed · 3 points · Hard/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Watch again' })).toBeInTheDocument()
  })

  test('words of our own can be added and removed', async () => {
    const { games } = open('#/m/games/words', { ourWords: [{ id: 'w1', word: 'Our café', level: 2 }] })
    expect(await screen.findByText('Our café')).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText('A word of ours'), { target: { value: '  Grandma’s   cat ' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Hard' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add word' }))
    expect(await screen.findByText('Grandma’s cat')).toBeInTheDocument()
    expect(games.ourWords.at(-1)).toMatchObject({ word: 'Grandma’s cat', level: 3 })

    fireEvent.change(screen.getByLabelText('A word of ours'), { target: { value: 'our café' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add word' }))
    expect(await screen.findByText('"our café" is already one of ours')).toBeInTheDocument()
  })
})

describe('Run the nest', () => {
  test('the admin switches games on and off', async () => {
    const { games } = open('#/admin')
    const panel = await screen.findByRole('region', { name: 'Games' })
    const doodle = within(panel).getByRole('switch', { name: 'Doodle' })
    await waitFor(() => expect(doodle).toHaveAttribute('aria-checked', 'true'))
    fireEvent.click(doodle)
    await waitFor(() => expect(games.switches.doodle).toBe(false))
    expect(doodle).toHaveAttribute('aria-checked', 'false')
  })

  test('a reset warns with what goes, and needs a 2 second hold', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      const { games } = open('#/admin', { resetCounts: { rounds: 14, guesses: 63, drawings: 6, streak: 4, pillows: 1 } })
      fireEvent.click(await screen.findByRole('button', { name: 'Reset Doodle' }))
      const sheet = await screen.findByRole('dialog', { name: 'Reset Doodle' })
      expect(await within(sheet).findByText('14 rounds, 63 guesses, 6 drawings, streak 4, 1 pillow')).toBeInTheDocument()

      const hold = within(sheet).getByRole('button', { name: 'Hold to reset Doodle' })
      // Letting go early does nothing.
      fireEvent.pointerDown(hold)
      act(() => {
        vi.advanceTimersByTime(1000)
      })
      fireEvent.pointerUp(hold)
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      expect(games.resets).toEqual([])

      fireEvent.pointerDown(hold)
      act(() => {
        vi.advanceTimersByTime(2000)
      })
      await waitFor(() => expect(games.resets).toEqual(['doodle']))
      expect(await screen.findByText(/Doodle starts fresh/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  test('Didem doesn’t get the games settings', async () => {
    open('#/admin', { me: DIDEM })
    expect(await screen.findByText('Admins only')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Games' })).not.toBeInTheDocument()
  })
})

describe('Everything and the room', () => {
  test('the Games line says what’s waiting', async () => {
    open('#/all', { me: DIDEM, doodle: { state: 'guessing', drawer: RADEK.id } })
    expect(await screen.findByText('Doodle: Radek drew something for you')).toBeInTheDocument()
    expect(await screen.findByText("Daily Champ: Guess today's champion")).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Home' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Games' })).toHaveAccessibleDescription('your turn'))
  })
})
