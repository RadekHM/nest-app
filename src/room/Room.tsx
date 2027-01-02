// Our living room: Home. Every module that's switched on has a piece of
// furniture that opens it, the window shows the real time of day, and our
// birds live here.
//
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Profile } from '../lib/api'
import type { ModuleDef } from '../modules/registry'
import { useLongPress } from '../lib/useLongPress'
import { mix } from './colour'
import { useBirds, type Perch } from './flight'
import { CeilingLamp, Heart, PhotoFrame, Rug, Sofa } from './pieces'
import { keyPress, pressable } from './pressable'
import { RoomBird } from './RoomBird'
import { Box } from './shapes'
import { isWinter, skyAt, type Sky } from './sky'
import type { ModulePiece, News } from './types'
import { FLOOR, viewFor, type View } from './view'
import { Window } from './Window'
import './Room.css'

const SOFA = { x: 193, y: 468 }
const PHOTO = { x: 196, y: 240 }
const LAMP_X = 236

/** Where the ceiling lamp hangs: only tall screens have the wall for it. */
function lampAt(view: View): number | null {
  const space = PHOTO.y - 80 - view.y
  return space < 90 ? null : Math.round(view.y + Math.min(space * 0.65, 150))
}

const PEEPS = ['peep!', 'hi there!', 'cosy in here!', 'tweet!', 'love you!']

interface Props {
  modules: ModuleDef[]
  /** The two of us: our birds live here. */
  birds: Profile[]
  pinned: string[]
  now: Date
  onOpen: (key: string) => void
  onTogglePin: (key: string) => void
  onUs: () => void
}

export function Room({ modules, birds, pinned, now, onOpen, onTogglePin, onUs }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const view = useView(stage)
  // Names float above everything, also above the evening light.
  const [names, setNames] = useState<SVGGElement | null>(null)
  const sky = skyAt(now.getHours())
  const dark = sky === 'evening' || sky === 'night'
  const lamp = lampAt(view)

  const perches = useMemo(() => perchesFor(modules), [modules])
  const ids = birds.map((b) => b.id)
  const { seats, send } = useBirds(ids, perches)
  const [peep, setPeep] = useState<{ bird: string; words: string } | null>(null)
  useEffect(() => {
    if (!peep) return
    const timer = window.setTimeout(() => {
      setPeep(null)
      send(peep.bird)
    }, 1300)
    return () => window.clearTimeout(timer)
  }, [peep, send])

  const together = [...seats.values()].filter((p) => p.key.startsWith('sofa')).length === 2

  return (
    <div className="room" ref={stage}>
      <svg
        className="room__svg"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        role="group"
        aria-label="Our living room"
      >
        <Walls view={view} />
        <g transform="translate(78 250)">
          <Window sky={sky} winter={isWinter(now)} />
        </g>
        {lamp !== null && (
          <g transform={`translate(${LAMP_X} ${lamp})`}>
            <CeilingLamp cord={lamp - view.y} lit={dark} />
          </g>
        )}
        <g transform="translate(200 590)">
          <Rug colour="#e9a58c" count={0} />
        </g>

        <g
          className="room-tap"
          aria-label="Photo of us"
          aria-description="Opens Us"
          transform={`translate(${PHOTO.x} ${PHOTO.y})`}
          {...pressable(onUs)}
        >
          <g className="room-art">
            <PhotoFrame colour="#e0a52c" birds={birds.map((b) => b.avatar)} />
          </g>
          {names && createPortal(<NameTag x={PHOTO.x} y={PHOTO.y} view={view} name="Us" />, names)}
        </g>

        <g transform={`translate(${SOFA.x} ${SOFA.y})`}>
          <Sofa colour="#5d8f6b" count={0} />
        </g>

        {modules.map((m) => (
          <ModuleSpot
            key={m.key}
            module={m}
            pinned={pinned.includes(m.key)}
            view={view}
            names={names}
            onOpen={() => onOpen(m.key)}
            onTogglePin={() => onTogglePin(m.key)}
          />
        ))}

        {birds.map((b, i) => {
          const at = seats.get(b.id)
          return (
            at && (
              <RoomBird
                key={b.id}
                who={b}
                at={at}
                delay={i * 1.9}
                onTap={() => setPeep({ bird: b.id, words: PEEPS[Math.floor(Math.random() * PEEPS.length)] })}
              />
            )
          )
        })}
        {together && (
          <g className="room-heart" transform={`translate(${SOFA.x + 2} ${SOFA.y - 92})`}>
            <Heart x={0} y={0} size={1.5} />
          </g>
        )}

        <Light sky={sky} view={view} lamp={lamp} modules={modules} />
        <g ref={setNames} aria-hidden="true" />
        {peep && seats.get(peep.bird) && <Speech at={seats.get(peep.bird)!} view={view} words={peep.words} />}
      </svg>
    </div>
  )
}

/** A module's piece of furniture with its name. Tap to open it; press and hold to pin it to the bar. */
function ModuleSpot({
  module,
  pinned,
  view,
  names,
  onOpen,
  onTogglePin,
}: {
  module: ModuleDef
  pinned: boolean
  view: View
  names: SVGGElement | null
  onOpen: () => void
  onTogglePin: () => void
}) {
  const { piece } = module
  const { count, words } = (piece.useNews ?? useNoNews)()
  const press = useLongPress(onTogglePin, onOpen)
  return (
    <g
      className="room-tap"
      role="button"
      tabIndex={0}
      aria-label={`${module.name}${pinned ? ', pinned' : ''}`}
      aria-description={words}
      transform={`translate(${piece.x} ${piece.y})`}
      onKeyDown={keyPress(onOpen)}
      {...press}
    >
      {/* The gaps in a drawing are part of the button too. */}
      <rect x={-piece.w / 2} y={-piece.h} width={piece.w} height={piece.h} fill="transparent" />
      <g className="room-art">
        <piece.Art colour={piece.colour} count={count} />
      </g>
      {names && createPortal(<NameTag x={piece.x} y={piece.y} view={view} name={module.name} words={words} />, names)}
    </g>
  )
}

const NO_NEWS: News = { count: 0 }
const useNoNews: NonNullable<ModulePiece['useNews']> = () => NO_NEWS

/** The name under a piece. It belongs to the piece's button, so tapping it opens the piece as well. */
function NameTag({ x, y, view, name, words }: { x: number; y: number; view: View; name: string; words?: string }) {
  // Close enough to the real width of the words, without measuring them.
  const w = name.length * 7.6 + (words ? words.length * 6.5 + 6 : 0) + 20
  const left = Math.min(Math.max(x - w / 2, view.x + 5), view.x + view.w - w - 5)
  return (
    <g className="room-tap" transform={`translate(${left} ${y + 5})`}>
      <rect width={w} height="24" rx="12" fill="#fffffff2" />
      <text x={w / 2} y="16.5" textAnchor="middle" fontSize="14" fontWeight="900" fill="#23302a">
        {name}
        {words && (
          <tspan fontWeight="700" fill="#4a594f" dx="5">
            {words}
          </tspan>
        )}
      </text>
    </g>
  )
}

/** What a bird says when you tap it. */
function Speech({ at, view, words }: { at: Perch; view: View; words: string }) {
  const w = words.length * 7.4 + 22
  const left = Math.min(Math.max(at.x - w / 2, view.x + 5), view.x + view.w - w - 5)
  return (
    <g role="status" transform={`translate(${left} ${at.y - 78})`}>
      <g className="room-speech">
        <rect width={w} height="26" rx="13" fill="#23302a" />
        <path d={`M${at.x - left - 6} 24h12l-6 8z`} fill="#23302a" />
        <text x={w / 2} y="18" textAnchor="middle" fontSize="14" fontWeight="800" fill="#ffffff">
          {words}
        </text>
      </g>
    </g>
  )
}

/** Sage wallpaper, a skirting board and an oak floor. */
function Walls({ view }: { view: View }) {
  const wood = '#cfa06a'
  const gap = mix(wood, -0.14)
  const { x, y, w, h } = { x: view.x - 5, y: view.y - 5, w: view.w + 10, h: view.h + 10 }
  const planks: ReactNode[] = []
  let top = FLOOR
  for (let row = 0; top < y + h; row++) {
    // Planks get wider towards us.
    const deep = 22 + row * 6
    planks.push(<Box key={`r${row}`} x={x} y={top} w={w} h={1.8} fill={gap} />)
    const first = Math.floor((x - 65) / 130)
    for (let i = first; i * 130 < x + w; i++) {
      planks.push(<Box key={`${row} ${i}`} x={i * 130 + (row % 2) * 65} y={top} w={1.8} h={deep} fill={gap} />)
    }
    top += deep
  }
  return (
    <>
      <Box x={x} y={y} w={w} h={FLOOR - y} fill="#cddbc6" />
      <Box x={x} y={FLOOR} w={w} h={Math.max(0, y + h - FLOOR)} fill={wood} />
      {planks}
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
function Light({ sky, view, lamp, modules }: { sky: Sky; view: View; lamp: number | null; modules: ModuleDef[] }) {
  const glow = useId()
  const tint = TINT[sky]
  if (!tint) return null
  const dark = sky === 'night' || sky === 'evening'
  const glows = [
    ...(lamp === null ? [] : [{ key: 'lamp', x: LAMP_X, y: lamp + 6, r: 120 }]),
    ...modules.flatMap(({ key, piece: { x, y, glow } }) => (glow ? [{ key, x: x + glow.x, y: y + glow.y, r: glow.r }] : [])),
  ]
  return (
    <g pointerEvents="none">
      <defs>
        <radialGradient id={glow}>
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".55" />
          <stop offset="1" stopColor="#ffd98a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x={view.x - 5} y={view.y - 5} width={view.w + 10} height={view.h + 10} {...tint} />
      {dark &&
        glows.map(({ key, x, y, r }) => (
          <circle key={key} className="room-glow" cx={x} cy={y} r={r} fill={`url(#${glow})`} opacity={sky === 'night' ? 0.9 : 0.5} />
        ))}
    </g>
  )
}

/** Where the birds can sit, favourite spots first. */
function perchesFor(modules: ModuleDef[]): Perch[] {
  return [
    { key: 'sofa-right', x: SOFA.x + 28, y: SOFA.y - 43 },
    { key: 'rug-left', x: 176, y: 574 },
    { key: 'sofa-left', x: SOFA.x - 22, y: SOFA.y - 43 },
    { key: 'rug-right', x: 236, y: 568 },
    { key: 'window', x: 100, y: 243 },
    { key: 'floor', x: 272, y: 508 },
    ...modules.flatMap(({ key, piece }) =>
      (piece.perches ?? []).map(([x, y], i) => ({ key: `${key}-${i}`, x: piece.x + x, y: piece.y + y })),
    ),
  ]
}

function useView(stage: React.RefObject<HTMLDivElement | null>): View {
  const [view, setView] = useState(() => viewFor(390, 740, 96))
  useLayoutEffect(() => {
    const el = stage.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      if (!el.clientWidth || !el.clientHeight) return
      // The padding is the space the bottom bar takes (see Room.css).
      setView(viewFor(el.clientWidth, el.clientHeight, parseFloat(getComputedStyle(el).paddingBottom) || 0))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [stage])
  return view
}
