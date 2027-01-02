import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import App from '../App'
import { NO_COINS } from '../lib/coins'
import type { SketchbookPage } from '../lib/games'
import { oneAtATime } from '../lib/one-at-a-time'
import { DIDEM, fakeApi, RADEK } from '../test/fakeApi'
import { FIRST_ROOM, rowOf, withThing, type LivingRoom } from './living'

const SHOP = [
  { item: 'armchair', price: 220 },
  { item: 'cactus', price: 50 },
  { item: 'fireplace', price: 1000 },
  { item: 'retro_tv', price: 260 },
  { item: 'hearts', price: 120 },
  { item: 'stripes', price: 80 },
]

beforeEach(() => {
  localStorage.clear()
  // No canvas in the test browser.
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
})

async function home(living: Partial<LivingRoom> = {}, coins = 500, more: Parameters<typeof fakeApi>[0] = {}) {
  const fake = fakeApi({ ...more, loggedIn: true, enabled: ['games'], living: { shop: SHOP, ...living }, coins: { ...NO_COINS, coins } })
  render(<App api={fake.api} />)
  await screen.findByRole('button', { name: `Our coins: ${coins}` })
  return fake
}
const tap = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }))
const place = (name: string) => screen.getByRole('button', { name }).getAttribute('transform')
const shopIsIn = () => waitFor(() => expect(screen.queryByText(/The magpie is out/)).not.toBeInTheDocument())

describe("the magpie's shop", () => {
  test('buying puts the thing in the room, ready to move, and Undo gives it back', async () => {
    const { room } = await home()
    tap('Shop')
    await shopIsIn()
    tab('Furniture')
    expect(screen.getByText('500 to go')).toBeInTheDocument()
    tap('Buy Armchair for 220 coins')
    expect(await screen.findByText('Armchair is yours!')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Armchair' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Armchair', pressed: true })).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'Our coins: 280' })).toBeInTheDocument()

    tap('Undo')
    expect(await screen.findByRole('button', { name: 'Our coins: 500' })).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Armchair' })).not.toBeInTheDocument())
    expect(room.living.things).toEqual([])
    // What comes back isn't earned.
    expect(screen.queryByText('+220')).not.toBeInTheDocument()
  })

  test('new wallpaper goes up at once, and Undo brings back what was there', async () => {
    const { room } = await home({ wall: 'stripes', wall_colour: '#cde0ec', things: [{ item: 'stripes', x: 0, y: 0, colours: [], out: true, paid: 80 }] })
    tap('Shop')
    await shopIsIn()
    tab('Walls')
    tap(/Buy Little hearts/)
    expect(await screen.findByRole('heading', { name: 'The wall' })).toBeInTheDocument()
    expect(room.living.wall).toBe('hearts')
    tap('Undo')
    await waitFor(() => expect(room.living).toMatchObject({ wall: 'stripes', wall_colour: '#cde0ec' }))
    expect(rowOf(room.living, 'hearts')).toBeUndefined()
  })

  test('when the other phone was faster nothing is paid twice', async () => {
    const { api, room, coins } = await home()
    tap('Shop')
    await shopIsIn()
    room.living = withThing(room.living, 'cactus', { paid: 50 })
    tap(/Buy Cactus/)
    expect(await screen.findByText('Cactus: already yours!')).toBeInTheDocument()
    expect(coins.jar.coins).toBe(500)

    api.buyThing.mockResolvedValueOnce('not_enough')
    tap('Shop')
    tab('Furniture')
    tap(/Buy Armchair/)
    expect(await screen.findByText(/not enough coins/)).toBeInTheDocument()
  })

  test('without signal the shop says so', async () => {
    await home({ shop: [] })
    tap('Shop')
    expect(screen.getByText(/The magpie is out/)).toBeInTheDocument()
    tab('Furniture')
    expect(screen.getByText('Yours', { selector: 'h3' })).toBeInTheDocument()
  })
})

describe('decorating', () => {
  test('drag a thing, or move it with the arrow keys, and it stays there', async () => {
    const { api, room } = await home()
    tap('Decorate')
    const sofa = screen.getByRole('button', { name: 'Sofa' })
    fireEvent.pointerDown(sofa, { clientX: 100, clientY: 100 })
    fireEvent.pointerMove(sofa, { clientX: 102, clientY: 100 })
    fireEvent.pointerMove(sofa, { clientX: 140, clientY: 150 })
    expect(place('Sofa')).toBe('translate(233 518)')
    expect(api.placeThing).not.toHaveBeenCalled()
    fireEvent.pointerUp(sofa)
    await waitFor(() => expect(rowOf(room.living, 'sofa')).toMatchObject({ x: 233, y: 518, out: true }))

    fireEvent.keyDown(sofa, { key: 'ArrowLeft' })
    fireEvent.keyDown(sofa, { key: 'ArrowUp' })
    expect(place('Sofa')).toBe('translate(223 508)')
    await waitFor(() => expect(rowOf(room.living, 'sofa')).toMatchObject({ x: 223, y: 508 }))
    expect(place('Sofa')).toBe('translate(223 508)')
  })

  test('a tap picks a thing without moving it, and then it can be painted or put away', async () => {
    const { api, room } = await home()
    tap('Decorate')
    const sofa = screen.getByRole('button', { name: 'Sofa' })
    fireEvent.pointerDown(sofa, { clientX: 100, clientY: 100 })
    fireEvent.pointerUp(sofa)
    expect(api.placeThing).not.toHaveBeenCalled()

    tap('Colour 2')
    tap('Details 3')
    await waitFor(() => expect(rowOf(room.living, 'sofa')?.colours).toEqual(['#d9805f', '#cfe5d2']))
    expect(screen.getByRole('button', { name: 'Colour 2' })).toHaveAttribute('aria-pressed', 'true')

    tap('Put away')
    expect(screen.queryByRole('button', { name: 'Sofa', pressed: false })).not.toBeInTheDocument()
    fireEvent.click(within(screen.getByRole('group', { name: 'Put away' })).getByRole('button', { name: 'Sofa' }))
    expect(screen.getByRole('button', { name: 'Sofa', pressed: true })).toBeInTheDocument()
    await waitFor(() => expect(rowOf(room.living, 'sofa')).toMatchObject({ out: true, colours: ['#d9805f', '#cfe5d2'] }))
  })

  test('furniture opens nothing while decorating, and a shortcut always stays', async () => {
    await home()
    tap('Decorate')
    fireEvent.pointerDown(screen.getByRole('button', { name: 'TV' }))
    fireEvent.pointerUp(screen.getByRole('button', { name: 'TV' }))
    expect(screen.getByText(/It opens Games, so it stays/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Put away' })).not.toBeInTheDocument()
    tap('Done')
    expect(screen.getByRole('button', { name: 'Games' })).toBeInTheDocument()
  })

  test('tap the wall to change its colour', async () => {
    const { room } = await home()
    tap('Decorate')
    fireEvent.click(document.querySelector('.room__svg g')!)
    expect(screen.getByRole('heading', { name: 'The wall' })).toBeInTheDocument()
    tap('Colour 3')
    await waitFor(() => expect(room.living).toMatchObject({ wall: 'plain', wall_colour: '#f5e4b5' }))
  })

  test('giving a thing back fills the jar, and Undo buys it again in its own colours', async () => {
    const { room, coins } = await home({ things: [{ item: 'armchair', x: 150, y: 540, colours: ['#5f86ab'], out: true, paid: 220 }] })
    tap('Decorate')
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Armchair' }))
    tap(/Give back for 220/)
    expect(await screen.findByText('Armchair went back to the magpie.')).toBeInTheDocument()
    await waitFor(() => expect(coins.jar.coins).toBe(720))
    tap('Undo')
    await waitFor(() => expect(rowOf(room.living, 'armchair')).toMatchObject({ x: 150, y: 540, colours: ['#5f86ab'], paid: 220 }))
    expect(coins.jar.coins).toBe(500)
  })

  test('when saving fails it says so, and the room goes back to what it was', async () => {
    const { api } = await home()
    api.placeThing.mockRejectedValueOnce(new Error('offline'))
    tap('Decorate')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Sofa' }), { key: 'ArrowLeft' })
    expect(place('Sofa')).toBe('translate(183 468)')
    expect(await screen.findByText(/That didn't save/)).toBeInTheDocument()
    await waitFor(() => expect(place('Sofa')).toBe('translate(193 468)'))
  })
})

describe('on both phones', () => {
  test('what the other one changes shows here, and the room is there without signal', async () => {
    const { room } = await home()
    act(() => room.change(withThing(withThing(room.living, 'cactus', { paid: 50 }), 'retro_tv', { paid: 260 })))
    await waitFor(() => expect(localStorage.getItem('nest.room')).toContain('retro_tv'))
    tap('Decorate')
    expect(screen.getByRole('button', { name: 'Cactus' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Retro TV', pressed: false })).toBeInTheDocument()
  })

  test('an answer from before my change does not undo it', async () => {
    const { api } = await home()
    let answer: (room: LivingRoom) => void = () => {}
    api.livingRoom.mockImplementationOnce(() => new Promise((done) => (answer = done)))
    fireEvent(document, new Event('visibilitychange'))
    tap('Decorate')
    fireEvent.keyDown(screen.getByRole('button', { name: 'Sofa' }), { key: 'ArrowRight' })
    await act(async () => answer(FIRST_ROOM))
    expect(place('Sofa')).toBe('translate(203 468)')
  })
})

test('coins the shop gives back do not pop up', async () => {
  const { coins } = await home()
  act(() => coins.earn({ person: RADEK.id, reason: 'shop.returned', coins: 90 }))
  expect(await screen.findByRole('button', { name: 'Our coins: 590' })).toBeInTheDocument()
  expect(screen.queryByText('+90')).not.toBeInTheDocument()
})

describe('a doodle in a frame', () => {
  const page: SketchbookPage = { round_id: 'r1', day: '2026-12-01', drawer: DIDEM.id, state: 'won', points: 2, word: 'penguin', level: 2, strokes: [] }
  const frame = { item: 'doodle_frame', x: 150, y: 346, colours: [], out: true, paid: 100 }

  test('pick one from the Sketchbook, and tapping it on the wall plays it', async () => {
    const { room, api } = await home({ things: [frame] }, 500, { sketchbook: [page] })
    tap('Decorate')
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Doodle frame' }))
    fireEvent.click(await screen.findByRole('button', { name: 'penguin' }))
    await waitFor(() => expect(rowOf(room.living, 'doodle_frame')?.picture).toBe('r1'))
    await waitFor(() => expect(api.doodleDrawing).toHaveBeenCalledWith('r1'))
    tap('Done')
    tap('Doodle frame: watch the drawing')
    expect(await screen.findByRole('heading', { name: 'Penguin' })).toBeInTheDocument()
  })

  test('without drawings it says where they come from', async () => {
    await home({ things: [frame] })
    tap('Decorate')
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Doodle frame' }))
    expect(await screen.findByText(/Your drawings from Doodle go in here/)).toBeInTheDocument()
  })
})

describe('starting over, in Run the nest', () => {
  beforeEach(() => void (location.hash = '#/admin'))
  afterEach(() => void (location.hash = ''))

  test('says what goes, and only does it after a long press', async () => {
    const things = [{ item: 'cactus', x: 200, y: 500, colours: [], out: true, paid: 50 }]
    const { api } = fakeApi({ loggedIn: true, living: { things }, coins: { ...NO_COINS, coins: 320 } })
    render(<App api={api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Start over' }))
    expect(await screen.findByText('1 thing')).toBeInTheDocument()
    expect(screen.getByText('320')).toBeInTheDocument()
    const hold = screen.getByRole('button', { name: 'Hold to start over' })
    fireEvent.pointerDown(hold)
    fireEvent.pointerUp(hold)
    expect(api.roomReset).not.toHaveBeenCalled()
    fireEvent.pointerDown(hold)
    await waitFor(() => expect(api.roomReset).toHaveBeenCalledWith(true), { timeout: 3000 })
    expect(await screen.findByText(/A fresh start/)).toBeInTheDocument()
  })
})

test('a burst of live changes fetches twice, not once for each', async () => {
  let done = () => {}
  let runs = 0
  const ask = oneAtATime(() => {
    runs++
    return new Promise<void>((r) => (done = r))
  })
  for (let i = 0; i < 30; i++) ask()
  expect(runs).toBe(1)
  await act(async () => done())
  expect(runs).toBe(2)
  await act(async () => done())
  expect(runs).toBe(2)
})
