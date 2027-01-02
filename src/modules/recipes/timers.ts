// Kitchen timers that keep running while you move around the app (back to
// the recipe, over to Groceries), and that are still there when the phone
// has closed the app in the background and it opens again.
import { useSyncExternalStore } from 'react'
import { readJson } from '../../lib/live-list'
import { writeLocal } from '../../lib/storage'

export interface Timer {
  id: string
  label: string
  /** What's being cooked, for the note on other screens. */
  recipe: string
  endsAt: number
  /** Set when it has rung, so it rings once. */
  rang: boolean
}

const KEY = 'nest.timers'
/** A timer that ended this long ago, with the app closed, is old news. */
const STALE_MS = 2 * 60 * 60_000

const listeners = new Set<() => void>()
let ticker: number | null = null
let timers: Timer[] = readJson<Timer[]>(KEY, []).filter((t) => t.endsAt > Date.now() - STALE_MS)
if (timers.length) run()

const emit = () => {
  timers = [...timers]
  for (const l of listeners) l()
}

const keep = () => writeLocal(KEY, timers.length ? JSON.stringify(timers) : null)

// ---- The chime

let sound: AudioContext | null = null

/**
 * iPhones only play sound that was set up during a tap, and a timer going off
 * isn't one. So the tap that starts the timer gets the sound ready.
 */
function wakeSound() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    if (!sound || sound.state === 'closed') sound = new Ctx()
    if (sound.state !== 'running') sound.resume().catch(() => undefined)
  } catch {
    // Sound is a nice extra.
  }
}

function sleepSound() {
  sound?.close().catch(() => undefined)
  sound = null
}

/** A soft three-note chime, and a buzz on phones that can. */
function ring() {
  try {
    navigator.vibrate?.([300, 120, 300, 120, 300])
  } catch {
    // Not every phone can buzz.
  }
  // A phone call or a locked screen puts the sound to sleep.
  wakeSound()
  const ctx = sound
  if (!ctx) return
  try {
    const start = ctx.currentTime + 0.05
    ;[784, 988, 1175].forEach((hz, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, start + i * 0.25)
      gain.gain.exponentialRampToValueAtTime(0.3, start + i * 0.25 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.25 + 0.6)
      osc.connect(gain).connect(ctx.destination)
      osc.start(start + i * 0.25)
      osc.stop(start + i * 0.25 + 0.65)
    })
  } catch {
    // Sound is a nice extra.
  }
}

// ---- Counting down

function tick() {
  const now = Date.now()
  let rang = false
  for (const t of timers) {
    if (!t.rang && t.endsAt <= now) {
      t.rang = true
      rang = true
    }
  }
  if (rang) {
    ring()
    keep()
  }
  // Re-render every second while something is counting down.
  emit()
  rest()
}

function run() {
  if (ticker === null) ticker = window.setInterval(tick, 1000)
}

/** Stops counting when there's nothing left to count. */
function rest() {
  if (ticker === null || timers.some((t) => !t.rang)) return
  window.clearInterval(ticker)
  ticker = null
}

/** Call from a tap, so the chime can play later. */
export function startTimer(label: string, minutes: number, recipe = ''): void {
  wakeSound()
  timers.push({ id: crypto.randomUUID(), label, recipe, endsAt: Date.now() + minutes * 60_000, rang: false })
  run()
  keep()
  emit()
}

export function stopTimer(id: string): void {
  timers = timers.filter((t) => t.id !== id)
  rest()
  if (!timers.length) sleepSound()
  keep()
  emit()
}

export function useTimers(): Timer[] {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => timers,
  )
}

/** "4:05" left, or "Done!" */
export function timeLeft(t: Timer, now = Date.now()): string {
  const s = Math.max(0, Math.ceil((t.endsAt - now) / 1000))
  if (s === 0) return 'Done!'
  const m = Math.floor(s / 60)
  return `${m}:${String(s % 60).padStart(2, '0')}`
}
