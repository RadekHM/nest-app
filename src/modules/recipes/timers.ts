// Kitchen timers that keep running while you move around the app (back to
// the recipe, over to Groceries), for as long as the app is open.
import { useSyncExternalStore } from 'react'

export interface Timer {
  id: string
  label: string
  endsAt: number
  /** Set when it has rung, so it rings once. */
  rang: boolean
}

let timers: Timer[] = []
const listeners = new Set<() => void>()
let ticker: number | null = null

const emit = () => {
  timers = [...timers]
  for (const l of listeners) l()
}

/** A soft three-note chime, and a buzz on phones that can. */
function ring() {
  try {
    navigator.vibrate?.([300, 120, 300, 120, 300])
  } catch {
    // Not every phone can buzz.
  }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    ;[784, 988, 1175].forEach((hz, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.25)
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + i * 0.25 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.25 + 0.6)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.25)
      osc.stop(ctx.currentTime + i * 0.25 + 0.65)
    })
    window.setTimeout(() => void ctx.close(), 1500)
  } catch {
    // Sound is a nice extra.
  }
}

function tick() {
  const now = Date.now()
  let changed = false
  for (const t of timers) {
    if (!t.rang && t.endsAt <= now) {
      t.rang = true
      changed = true
      ring()
    }
  }
  // Re-render every second while something is counting down.
  if (changed || timers.some((t) => !t.rang)) emit()
  if (!timers.length && ticker !== null) {
    window.clearInterval(ticker)
    ticker = null
  }
}

export function startTimer(label: string, minutes: number): void {
  timers.push({ id: crypto.randomUUID(), label, endsAt: Date.now() + minutes * 60_000, rang: false })
  if (ticker === null) ticker = window.setInterval(tick, 1000)
  emit()
}

export function stopTimer(id: string): void {
  timers = timers.filter((t) => t.id !== id)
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
