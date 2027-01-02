import { useLayoutEffect, useRef } from 'react'
import { BirdArt } from '../components/birds'
import { BIRD_COLOURS } from '../lib/birds'
import type { Profile } from '../lib/api'
import { mix } from './colour'
import { flightPath, type Perch } from './flight'
import { pressable } from './pressable'

const SIZE = 0.72

/** One of us, sitting on a perch. When the perch changes, it flies there. */
export function RoomBird({ who, at, delay, onTap }: { who: Profile; at: Perch; delay: number; onTap: () => void }) {
  const body = useRef<SVGGElement>(null)
  const last = useRef(at)

  useLayoutEffect(() => {
    const from = last.current
    last.current = at
    const el = body.current
    if (!el?.animate || from.key === at.key) return
    const { steps, ms } = flightPath(from, at)
    el.classList.add('room-bird--flying')
    el.animate(steps, { duration: ms }).onfinish = () => el.classList.remove('room-bird--flying')
  }, [at])

  const wing = mix(BIRD_COLOURS[who.avatar], 0.15)
  return (
    <g
      className="room-tap"
      transform={`translate(${at.x} ${at.y})`}
      aria-label={`Say hello to ${who.display_name}`}
      {...pressable(onTap)}
    >
      <g ref={body} className="room-bird">
        <g className="room-bird__idle" style={{ animationDelay: `${-delay}s` }}>
          {/* The birds are drawn on 64 x 64, with their feet at (32, 60). */}
          <g transform={`scale(${SIZE}) translate(-32 -60)`}>
            <g className="room-bird__wings" fill={wing}>
              <ellipse className="room-bird__wing room-bird__wing--left" cx="8" cy="36" rx="14" ry="8" />
              <ellipse className="room-bird__wing room-bird__wing--right" cx="56" cy="36" rx="14" ry="8" />
            </g>
            <rect x="6" y="8" width="52" height="54" fill="transparent" />
            <BirdArt bird={who.avatar} />
          </g>
        </g>
      </g>
    </g>
  )
}
