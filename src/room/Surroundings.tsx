import { useId } from 'react'
import type { LivingRoom, Placed } from './living'
import { Ground, WallPaper } from './PaperArt'
import { paperByKey } from './papers'
import { Box } from './shapes'
import { isDark, type Sky } from './sky'
import { FLOOR, type View } from './view'

/** The drawing runs a little past the screen, so no edge ever shows. */
const around = (view: View) => ({ x: view.x - 5, y: view.y - 5, w: view.w + 10, h: view.h + 10 })

/** Our wallpaper, a skirting board and our floor. While decorating you can tap them. */
export function Walls({ view, living, onPick }: { view: View; living: LivingRoom; onPick?: (what: 'wall' | 'ground') => void }) {
  const { x, y, w, h } = around(view)
  const colourOf = (paper: string, colour: string | null) => colour ?? paperByKey(paper)?.colours[0] ?? '#cddbc6'
  return (
    <>
      <g onClick={onPick && (() => onPick('wall'))}>
        <WallPaper paper={living.wall} colour={colourOf(living.wall, living.wall_colour)} area={{ x, y, w, h: FLOOR - y }} />
      </g>
      <g onClick={onPick && (() => onPick('ground'))}>
        <Ground
          paper={living.ground}
          colour={colourOf(living.ground, living.ground_colour)}
          area={{ x, y: FLOOR, w, h: Math.max(0, y + h - FLOOR) }}
        />
      </g>
      <Box x={x} y={FLOOR - 15} w={w} h={15} fill="#fbf7ec" />
      <Box x={x} y={FLOOR - 3} w={w} h={3} fill="#d9d0bc" />
    </>
  )
}

const TINT: Record<Sky, { fill: string; opacity: number } | null> = {
  morning: { fill: '#fbd9b8', opacity: 0.12 },
  day: null,
  evening: { fill: '#e8743b', opacity: 0.1 },
  night: { fill: '#16204a', opacity: 0.36 },
}

/** The light of the hour over the whole room, and what glows in it. */
export function Light({ sky, view, things }: { sky: Sky; view: View; things: Placed[] }) {
  const glow = useId()
  const tint = TINT[sky]
  if (!tint) return null
  const { x, y, w, h } = around(view)
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={x} y={y} width={w} height={h} {...tint} />
      {isDark(sky) &&
        things.map(({ thing, x, y }) =>
          thing.glow ? (
            <circle
              key={thing.key}
              className="room-glow"
              cx={x + thing.glow.x}
              cy={y + thing.glow.y}
              r={thing.glow.r}
              fill={`url(#${glow})`}
              opacity={sky === 'night' ? 0.9 : 0.5}
            />
          ) : null,
        )}
    </g>
  )
}
