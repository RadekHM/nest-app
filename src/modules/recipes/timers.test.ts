import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

/** A stand-in for the phone's sound, which only wakes up during a tap. */
class FakeAudio {
  static made: FakeAudio[] = []
  state = 'suspended'
  currentTime = 0
  destination = {}
  notes = 0
  constructor() {
    FakeAudio.made.push(this)
  }
  resume = vi.fn(async () => void (this.state = 'running'))
  close = vi.fn(async () => void (this.state = 'closed'))
  createOscillator = () => ({ frequency: { value: 0 }, connect: (to: unknown) => to, start: () => void this.notes++, stop: () => {} })
  createGain = () => ({ gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} }, connect: (to: unknown) => to })
}

/** The timers as they are when the app has just been opened. */
async function freshApp() {
  vi.resetModules()
  return import('./timers')
}

const saved = () => JSON.parse(window.localStorage.getItem('nest.timers') ?? '[]') as { label: string; rang: boolean }[]

beforeEach(() => {
  vi.useFakeTimers()
  FakeAudio.made = []
  vi.stubGlobal('AudioContext', FakeAudio)
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('kitchen timers', () => {
  test('the tap that starts one gets the sound ready, and it rings once', async () => {
    const { startTimer } = await freshApp()
    startTimer('Step 1', 1)
    expect(FakeAudio.made).toHaveLength(1)
    expect(FakeAudio.made[0].resume).toHaveBeenCalled()
    vi.advanceTimersByTime(59_000)
    expect(FakeAudio.made[0].notes).toBe(0)
    vi.advanceTimersByTime(5_000)
    expect(FakeAudio.made).toHaveLength(1)
    expect(FakeAudio.made[0].notes).toBe(3)
  })

  test('the phone closing the app does not lose it', async () => {
    const first = await freshApp()
    first.startTimer('Step 1', 10)
    vi.advanceTimersByTime(60_000)

    await freshApp()
    expect(saved()).toMatchObject([{ label: 'Step 1', rang: false }])
    vi.advanceTimersByTime(10 * 60_000)
    expect(saved()).toMatchObject([{ label: 'Step 1', rang: true }])
  })

  test('one that ended hours ago is forgotten', async () => {
    window.localStorage.setItem('nest.timers', JSON.stringify([{ id: 'old', label: 'Step 1', recipe: '', endsAt: Date.now() - 3 * 3_600_000, rang: false }]))
    const { startTimer } = await freshApp()
    startTimer('Step 2', 1)
    expect(saved().map((t) => t.label)).toEqual(['Step 2'])
  })

  test('stopping the last one puts the sound away', async () => {
    const { startTimer, stopTimer } = await freshApp()
    startTimer('Step 1', 1)
    stopTimer((saved() as unknown as { id: string }[])[0].id)
    expect(FakeAudio.made[0].close).toHaveBeenCalled()
    expect(window.localStorage.getItem('nest.timers')).toBeNull()
  })
})
