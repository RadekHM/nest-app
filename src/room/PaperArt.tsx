// The patterns of the wallpapers and floors in papers.ts, in any colour.
import { useId, type ReactNode } from 'react'
import { mix } from './colour'
import { Box, Dot, Line, Shape } from './shapes'

interface Area {
  x: number
  y: number
  w: number
  h: number
}

const isDeep = (hex: string) => parseInt(hex.slice(3, 5), 16) < 125
/** The same colour with less white in it, so its darker shade doesn't turn grey. Woods are rich enough. */
function richer(hex: string): string {
  const parts = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
  if (Math.min(...parts) < 150) return mix(hex, -0.06)
  const most = Math.max(...parts)
  return `#${parts.map((v) => Math.max(0, Math.round(most - (most - v) * 1.6)).toString(16).padStart(2, '0')).join('')}`
}

/** The pattern's own ink: a bit darker than the wall, or lighter on a dark one. */
const inkOn = (colour: string, by = 0.13) => (isDeep(colour) ? mix(colour, by * 1.4) : mix(richer(colour), -by * 0.6))

interface Tile {
  size: [number, number]
  art: (colour: string) => ReactNode
}

const MOTIFS: Record<string, Tile> = {
  stripes: { size: [28, 28], art: (c) => <Box x={0} y={0} w={14} h={28} fill={inkOn(c, 0.09)} /> },
  dots: {
    size: [30, 30],
    art: (c) => (
      <>
        <Dot x={8} y={8} r={3.5} fill={inkOn(c)} />
        <Dot x={23} y={23} r={3.5} fill={inkOn(c)} />
      </>
    ),
  },
  gingham: {
    size: [28, 28],
    art: (c) => (
      <g fill={inkOn(c)} opacity=".55">
        <rect width="14" height="28" />
        <rect width="28" height="14" />
      </g>
    ),
  },
  hearts: {
    size: [40, 40],
    art: (c) => (
      <g fill={inkOn(c, 0.18)}>
        <path d="M0 7C-9 1-6-5-2.500-4.500-.8-4.300 0-3 0-2c0-1 .8-2.300 2.500-2.500C6-5 9 1 0 7Z" transform="translate(10 10)" />
        <path d="M0 7C-9 1-6-5-2.500-4.500-.8-4.300 0-3 0-2c0-1 .8-2.300 2.500-2.500C6-5 9 1 0 7Z" transform="translate(30 30)" />
      </g>
    ),
  },
  stars: {
    size: [48, 48],
    art: (c) => (
      <g fill={isDeep(c) ? '#f2dd9c' : inkOn(c, 0.2)}>
        <path d="M0-7l2 5 5 .3-4 3.400 1.400 5.300L0 4l-4.400 3L-3 1.700l-4-3.400 5-.3z" transform="translate(12 13)" />
        <path d="M0-7l2 5 5 .3-4 3.400 1.400 5.300L0 4l-4.400 3L-3 1.700l-4-3.400 5-.3z" transform="translate(36 37) scale(.75)" />
        <circle cx="36" cy="10" r="1.500" />
        <circle cx="11" cy="36" r="1.500" />
      </g>
    ),
  },
  leaves: {
    size: [44, 44],
    art: (c) => (
      <>
        <Shape d="M12 24c-9-3-9-13 0-18 9 5 9 15 0 18z" fill={inkOn(c, 0.22)} />
        <Shape d="M34 44c-9-3-9-13 0-18 9 5 9 15 0 18z" fill={inkOn(c, 0.13)} />
        <Line d="M12 24v6M34 26v-4" ink={inkOn(c, 0.22)} w={1.5} />
      </>
    ),
  },
  flowers: {
    size: [52, 52],
    art: (c) => (
      <>
        {[[14, 15, '#e59a92'], [40, 41, '#8fb0cc']].map(([x, y, petal]) => (
          <g key={x} transform={`translate(${x} ${y})`}>
            <Line d="M0 3q-1 8-5 11" ink="#8fb394" />
            {[0, 72, 144, 216, 288].map((a) => (
              <circle key={a} cy="-5" r="4" fill={petal as string} transform={`rotate(${a})`} />
            ))}
            <Dot x={0} y={0} r={3} fill="#f2c86b" />
          </g>
        ))}
        <Dot x={40} y={12} r={2} fill={inkOn(c, 0.2)} />
        <Dot x={13} y={41} r={2} fill={inkOn(c, 0.2)} />
      </>
    ),
  },
  bricks: {
    size: [48, 28],
    art: (c) => (
      <>
        <Box x={1.5} y={1.5} w={45} h={11} r={2} fill={inkOn(c, 0.1)} />
        <Box x={-22.5} y={15.5} w={45} h={11} r={2} fill={inkOn(c, 0.06)} />
        <Box x={25.5} y={15.5} w={45} h={11} r={2} fill={inkOn(c, 0.14)} />
      </>
    ),
  },
  carpet: {
    size: [14, 14],
    art: (c) => <Line d="M3 4l2 2M10 3l-2 2M5 11l-2-1M11 10l1 2" ink={inkOn(c, 0.09)} w={1.5} />,
  },
  herringbone: {
    size: [48, 48],
    art: (c) => (
      <>
        <Shape d="M0 0l24 24v24L0 24z" fill={inkOn(c, 0.05)} />
        <Line d="M0 0l24 24L48 0M0 24l24 24 24-24M0 48l24 24M48 48L24 72M0-24L24 0 48-24M24 0v48M0 0v48M48 0v48" ink={inkOn(c, 0.17)} w={1.8} />
      </>
    ),
  },
  honeycomb: {
    size: [42, 72],
    art: (c) => (
      <Line d="M0 12l21-12 21 12M0 12v24l21 12 21-12V12M21 48v24M0 84l21-12 21 12M0 36v0" ink={inkOn(c, 0.16)} w={2.5} />
    ),
  },
}

function Motif({ tile, colour, area }: { tile: Tile; colour: string; area: Area }) {
  const id = useId()
  return (
    <>
      <defs>
        <pattern id={id} width={tile.size[0]} height={tile.size[1]} patternUnits="userSpaceOnUse">
          {tile.art(colour)}
        </pattern>
      </defs>
      <Box {...area} fill={`url(#${id})`} />
    </>
  )
}

/** Wallpaper over an area. */
export function WallPaper({ paper, colour, area }: { paper: string; colour: string; area: Area }) {
  const tile = MOTIFS[paper]
  const { x, y, w, h } = area
  return (
    <>
      <Box {...area} fill={colour} />
      {tile && <Motif tile={tile} colour={colour} area={area} />}
      {paper === 'panels' && (
        <>
          <Box x={x} y={y + h * 0.62} w={w} h={h * 0.38} fill={inkOn(colour, 0.08)} />
          <Box x={x} y={y + h * 0.62 - 5} w={w} h={7} r={2} fill={inkOn(colour, 0.2)} />
          {Array.from({ length: Math.ceil(w / 50) }, (_, i) => (
            <rect
              key={i}
              x={x + 6 + i * 50}
              y={y + h * 0.62 + 12}
              width="38"
              height={Math.max(0, h * 0.38 - 32)}
              rx="3"
              fill="none"
              stroke={inkOn(colour, 0.2)}
              strokeWidth="2"
            />
          ))}
        </>
      )}
    </>
  )
}

/** A floor over an area. What lies closer to us is drawn bigger. */
export function Ground({ paper, colour, area }: { paper: string; colour: string; area: Area }) {
  const tile = MOTIFS[paper]
  return (
    <>
      <Box {...area} fill={colour} />
      {tile && <Motif tile={tile} colour={colour} area={area} />}
      {paper === 'planks' && <Planks colour={colour} area={area} />}
      {paper === 'tiles' && <Checks colour={colour} area={area} />}
    </>
  )
}

function Planks({ colour, area: { x, y, w, h } }: { colour: string; area: Area }) {
  const gap = inkOn(colour, 0.14)
  const lines: ReactNode[] = []
  let top = y
  for (let row = 0; top < y + h; row++) {
    const deep = 22 + row * 6
    lines.push(<Box key={`r${row}`} x={x} y={top} w={w} h={1.8} fill={gap} />)
    for (let i = Math.floor((x - 65) / 130); i * 130 < x + w; i++) {
      lines.push(<Box key={`${row} ${i}`} x={i * 130 + (row % 2) * 65} y={top} w={1.8} h={Math.min(deep, y + h - top)} fill={gap} />)
    }
    top += deep
  }
  return lines
}

function Checks({ colour, area: { x, y, w, h } }: { colour: string; area: Area }) {
  const other = inkOn(colour, 0.22)
  const checks: ReactNode[] = []
  const middle = x + w / 2
  let top = y
  for (let row = 0; top < y + h; row++) {
    const deep = 20 + row * 7
    const wide = 52 + row * 9
    const reach = Math.ceil(w / 2 / wide) + 1
    for (let i = -reach; i < reach; i++) {
      if ((i + row) % 2 === 0) continue
      checks.push(<Box key={`${row} ${i}`} x={middle + i * wide} y={top} w={wide} h={Math.min(deep, y + h - top)} fill={other} />)
    }
    top += deep
  }
  return checks
}
