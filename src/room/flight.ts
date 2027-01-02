// Where the birds sit, and where they go next. Each phone has its own birds
// wandering about: nothing here is shared or saved.
import { useCallback, useEffect, useRef, useState } from 'react'

export interface Perch {
  key: string
  x: number
  y: number
}

/** Somewhere between these, one of the birds gets up and goes elsewhere. */
const REST_MS: [min: number, max: number] = [7000, 16000]
/** Longer than the longest flight, so a bird always lands first. */
export const LAND_MS = 2400

/**
 * A seat for each bird, never two on one perch. A bird whose perch has left
 * the room takes the first free one, and with no perch left it isn't there.
 */
export function seat(birds: string[], perches: Perch[], chosen: Record<string, string>): Map<string, Perch> {
  const seats = new Map<string, Perch>()
  const free = new Map(perches.map((p) => [p.key, p]))
  const sit = (bird: string, perch: Perch | undefined) => {
    if (!perch || seats.has(bird)) return
    seats.set(bird, perch)
    free.delete(perch.key)
  }
  for (const bird of birds) sit(bird, free.get(chosen[bird]))
  for (const bird of birds) sit(bird, [...free.values()][0])
  return seats
}

/** Any free perch for the next flight, or undefined when all are taken. */
export function nextPerch(perches: Perch[], seats: Map<string, Perch>, random = Math.random): Perch | undefined {
  const taken = new Set([...seats.values()].map((p) => p.key))
  const free = perches.filter((p) => !taken.has(p.key))
  return free[Math.floor(random() * free.length)]
}

const calm = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * The birds' seats, changing every now and then. `send` makes one fly off
 * right away. With reduced motion they stay where they are.
 */
export function useBirds(birds: string[], perches: Perch[]) {
  const [chosen, setChosen] = useState<Record<string, string>>({})
  const seats = seat(birds, perches, chosen)
  const now = useRef({ birds, perches, seats })
  const landsAt = useRef<Record<string, number>>({})
  useEffect(() => {
    now.current = { birds, perches, seats }
  })

  const send = useCallback((bird: string) => {
    const { perches, seats } = now.current
    const to = nextPerch(perches, seats)
    if (!to || calm() || Date.now() < (landsAt.current[bird] ?? 0)) return
    landsAt.current[bird] = Date.now() + LAND_MS
    // Everyone's seat is written down, so only this bird moves.
    setChosen({ ...Object.fromEntries([...seats].map(([id, p]) => [id, p.key])), [bird]: to.key })
  }, [])

  useEffect(() => {
    let timer: number
    const rest = () => {
      timer = window.setTimeout(
        () => {
          const { birds } = now.current
          if (birds.length && document.visibilityState === 'visible') send(birds[Math.floor(Math.random() * birds.length)])
          rest()
        },
        REST_MS[0] + Math.random() * (REST_MS[1] - REST_MS[0]),
      )
    }
    rest()
    return () => window.clearTimeout(timer)
  }, [send])

  return { seats, send }
}

/**
 * The way from one perch to another, as steps of an animation that ends at
 * the new one (so 0, 0 is landed). Short ways are a hop, long ones a proper
 * flight with a high arc, leaning into the turn.
 */
export function flightPath(from: { x: number; y: number }, to: { x: number; y: number }) {
  const dx = from.x - to.x
  const dy = from.y - to.y
  const far = Math.hypot(dx, dy)
  const lift = Math.min(90, 18 + far * 0.3)
  const lean = Math.max(-16, Math.min(16, -dx / 9))
  const steps = Array.from({ length: 13 }, (_, i) => {
    const t = i / 12
    const along = t * t * (3 - 2 * t)
    const x = dx * (1 - along)
    const y = dy * (1 - along) - lift * 4 * t * (1 - t)
    return { transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${(lean * Math.sin(Math.PI * t)).toFixed(1)}deg)` }
  })
  return { steps, ms: Math.min(LAND_MS - 200, 600 + far * 5) }
}
