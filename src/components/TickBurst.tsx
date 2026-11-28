import type { CSSProperties } from 'react'
import './TickBurst.css'

const DOTS = [0, 45, 90, 135, 180, 225, 270, 315]

/**
 * A ring of little seed dots that pops out of a tick. Put it inside a
 * `position: relative` element and give it a new `key` for each tick.
 */
export function TickBurst() {
  return (
    <span className="tick-burst" aria-hidden="true">
      {DOTS.map((angle, i) => (
        <i key={angle} style={{ '--a': `${angle}deg`, '--d': i % 2 ? '22px' : '30px' } as CSSProperties} />
      ))}
    </span>
  )
}
