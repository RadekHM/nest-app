import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import App from '../App'
import { DIDEM, fakeApi, RADEK } from '../test/fakeApi'
import { LAND_MS, flightPath, nextPerch, seat, type Perch } from './flight'
import { isWinter, skyAt } from './sky'
import { viewFor } from './view'

const perch = (key: string): Perch => ({ key, x: 0, y: 0 })
const [SOFA, RUG, TV] = ['sofa', 'rug', 'tv'].map(perch)

describe('where the birds sit', () => {
  const keys = (seats: Map<string, Perch>) => [...seats].map(([bird, p]) => `${bird}:${p.key}`)

  test('each on its own perch, and where it chose to go', () => {
    expect(keys(seat(['a', 'b'], [SOFA, RUG, TV], {}))).toEqual(['a:sofa', 'b:rug'])
    expect(keys(seat(['a', 'b'], [SOFA, RUG, TV], { b: 'sofa' }))).toEqual(['b:sofa', 'a:rug'])
    expect(keys(seat(['a', 'b'], [SOFA, RUG], { a: 'sofa', b: 'sofa' }))).toEqual(['a:sofa', 'b:rug'])
  })

  test('a bird whose perch left the room finds another', () => {
    expect(keys(seat(['a', 'b'], [SOFA, RUG], { a: 'tv', b: 'sofa' }))).toEqual(['b:sofa', 'a:rug'])
    expect(keys(seat(['a', 'b'], [SOFA], {}))).toEqual(['a:sofa'])
  })

  test('the next perch is always a free one', () => {
    const seats = new Map([['a', SOFA], ['b', RUG]])
    expect(nextPerch([SOFA, RUG, TV], seats, () => 0.99)).toBe(TV)
    expect(nextPerch([SOFA, RUG], seats)).toBeUndefined()
  })

  test('a flight starts at the old perch, lands on the new one, and is never longer than the pause', () => {
    const { steps, ms } = flightPath({ x: 0, y: 0 }, { x: 300, y: 300 })
    expect(steps[0].transform).toBe('translate(-300.0px, -300.0px) rotate(0.0deg)')
    expect(steps.at(-1)!.transform).toMatch(/^translate\(-?0\.0px, -?0\.0px\) rotate\(-?0\.0deg\)$/)
    expect(ms).toBeLessThan(LAND_MS)
  })
})

test('the window follows the day and the season', () => {
  expect([3, 7, 12, 18, 22].map(skyAt)).toEqual(['night', 'morning', 'day', 'evening', 'night'])
  expect(isWinter(new Date(2027, 0, 2))).toBe(true)
  expect(isWinter(new Date(2027, 6, 2))).toBe(false)
})

test('the furniture always fits above the bottom bar', () => {
  for (const [w, h] of [[320, 480], [360, 640], [390, 764], [560, 1100], [844, 460]]) {
    const view = viewFor(w, h, 94)
    const scale = w / view.w
    expect(view.h * scale).toBeCloseTo(h)
    expect(view.x).toBeLessThanOrEqual(0)
    expect(view.x + view.w).toBeGreaterThanOrEqual(400)
    expect(view.y).toBeLessThanOrEqual(102)
    expect((618 - view.y) * scale).toBeLessThanOrEqual(h - 94 + 0.01)
  }
})

describe('the living room', () => {
  beforeEach(() => void vi.spyOn(Math, 'random').mockReturnValue(0))
  afterEach(() => {
    vi.restoreAllMocks()
    vi.useRealTimers()
  })

  const at = (name: string) => screen.getByRole('button', { name: `Say hello to ${name}` }).getAttribute('transform')

  test('greets me, and the photo of us opens Us', async () => {
    render(<App api={fakeApi({ loggedIn: true }).api} />)
    expect(await screen.findByRole('heading', { name: /Radek$/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Photo of us' }))
    expect(await screen.findByLabelText('Your name')).toBeInTheDocument()
  })

  test('furniture opens with the keyboard too', async () => {
    render(<App api={fakeApi({ loggedIn: true, enabled: ['groceries'] }).api} />)
    fireEvent.keyDown(await screen.findByRole('button', { name: 'Groceries' }), { key: 'Enter' })
    expect(await screen.findByText('Nothing to get right now')).toBeInTheDocument()
  })

  test('a bird you tap says something, then flies somewhere else', async () => {
    render(<App api={fakeApi({ loggedIn: true, enabled: ['games'] }).api} />)
    await screen.findByRole('button', { name: 'Say hello to Didem' })
    const before = [at('Didem'), at('Radek')]
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Say hello to Didem' }))
    expect(screen.getByRole('status')).toHaveTextContent('peep!')
    act(() => void vi.advanceTimersByTime(1400))
    expect(screen.queryByText('peep!')).not.toBeInTheDocument()
    expect(at('Didem')).not.toBe(before[0])
    expect(at('Radek')).toBe(before[1])
  })

  test('from time to time one of them moves by itself, but not with reduced motion', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    render(<App api={fakeApi({ loggedIn: true }).api} />)
    await screen.findByRole('button', { name: 'Say hello to Radek' })
    const before = at('Radek')
    act(() => void vi.advanceTimersByTime(8000))
    const after = at('Radek')
    expect(after).not.toBe(before)

    window.matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList)
    act(() => void vi.advanceTimersByTime(30_000))
    expect(at('Radek')).toBe(after)
    Reflect.deleteProperty(window, 'matchMedia')
  })

  test('someone whose account is switched off has no bird here', async () => {
    const { api } = fakeApi({ loggedIn: true })
    const load = api.load.getMockImplementation()!
    api.load.mockImplementation(async (...args) => {
      const data = await load(...args)
      return { ...data, members: [RADEK, { ...DIDEM, disabled: true }] }
    })
    render(<App api={api} />)
    await screen.findByRole('button', { name: 'Say hello to Radek' })
    expect(screen.queryByRole('button', { name: 'Say hello to Didem' })).not.toBeInTheDocument()
  })
})
