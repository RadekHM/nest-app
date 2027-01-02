// Our living room: Home. Every module that's switched on has a piece of
// furniture that opens it, the window shows the real time of day, and our
// birds live here. While decorating, everything can be picked and dragged.
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import type { Profile } from '../lib/api'
import { useLongPress } from '../lib/useLongPress'
import type { ModuleDef } from '../modules/registry'
import { useBirds, type Perch } from './flight'
import { furnish, keepIn, type LivingRoom, type Placed, type Point } from './living'
import { MagpieArt } from './Magpie'
import { Heart } from './pieces'
import { keyPress, pressable } from './pressable'
import { RoomBird } from './RoomBird'
import { isWinter, skyAt } from './sky'
import { Light, Walls } from './Surroundings'
import type { News, Scene } from './types'
import { hangAt, viewFor, type View } from './view'
import './Room.css'

const PEEPS = ['peep!', 'hi there!', 'cosy in here!', 'tweet!', 'love you!']

/** What decorating needs from the room, and tells it. */
export interface Decorating {
  /** The thing that's picked, or 'wall' or 'ground'. */
  picked: string | null
  onPick: (what: string) => void
  onMove: (item: string, to: Point) => void
}

interface Props {
  living: LivingRoom
  /** The drawings in our frames, by Doodle round. */
  pictures: Record<string, string>
  modules: ModuleDef[]
  /** The two of us: our birds live here. */
  birds: Profile[]
  pinned: string[]
  now: Date
  /** Set while decorating. Nothing opens then. */
  decorating?: Decorating
  onOpen: (key: string) => void
  onTogglePin: (key: string) => void
  onUs: () => void
  onShop: () => void
  /** A framed drawing was tapped. Not set when Games is off. */
  onPicture?: (round: string) => void
}

export function Room({ living, pictures, modules, birds, pinned, now, decorating, onOpen, onTogglePin, onUs, onShop, onPicture }: Props) {
  const stage = useRef<HTMLDivElement>(null)
  const view = useView(stage)
  // Names float above everything, also above the evening light.
  const [names, setNames] = useState<SVGGElement | null>(null)
  const sky = skyAt(now.getHours())
  const scene: Scene = { now, sky, winter: isWinter(now), birds: birds.map((b) => b.avatar) }

  // A thing that's being dragged keeps its turn in the drawing until it's put down.
  const [drag, setDrag] = useState<(Point & { item: string }) | null>(null)
  const standing = useMemo(() => furnish(living, modules.map((m) => m.key)), [living, modules])
  const things = standing.map((p) => ({
    ...p,
    ...(drag?.item === p.thing.key && { x: drag.x, y: drag.y }),
    ...(p.thing.zone === 'ceiling' && { y: hangAt(view, p.thing.h) }),
  }))

  const { seats, send } = useBirds(
    birds.map((b) => b.id),
    perchesFor(things),
  )
  const [peep, setPeep] = useState<{ bird: string; words: string } | null>(null)
  useEffect(() => {
    if (!peep) return
    const timer = window.setTimeout(() => {
      setPeep(null)
      send(peep.bird)
    }, 1300)
    return () => window.clearTimeout(timer)
  }, [peep, send])
  const heart = heartOver([...seats.values()])

  const pictureOf = ({ round }: Placed) => (round ? pictures[round] : undefined)
  const shortcut = (placed: Placed) => {
    const { spot } = placed.thing
    const module = modules.find((m) => m.key === spot)
    if (module) {
      return (
        <ModuleSpot
          module={module}
          placed={placed}
          scene={scene}
          pinned={pinned.includes(module.key)}
          view={view}
          names={names}
          onOpen={() => onOpen(module.key)}
          onTogglePin={() => onTogglePin(module.key)}
        />
      )
    }
    if (spot === 'us') return <UsSpot placed={placed} scene={scene} view={view} names={names} onUs={onUs} />
    const { round } = placed
    const opens = round && onPicture && pressable(() => onPicture(round))
    return (
      <g
        transform={`translate(${placed.x} ${placed.y})`}
        {...(opens && { ...opens, className: 'room-tap', 'aria-label': `${placed.thing.name}: watch the drawing` })}
      >
        <Drawing placed={placed} scene={scene} view={view} picture={pictureOf(placed)} />
      </g>
    )
  }

  return (
    <div className={decorating ? 'room room--decorating' : 'room'} ref={stage}>
      <svg
        className="room__svg"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        role="group"
        aria-label="Our living room"
      >
        <Walls view={view} living={living} onPick={decorating?.onPick} />
        {things.map((placed) => (
          <Fragment key={placed.thing.key}>
            {decorating ? (
              <Movable
                placed={placed}
                module={modules.find((m) => m.key === placed.thing.spot)}
                scene={scene}
                view={view}
                picture={pictureOf(placed)}
                decorating={decorating}
                onDrag={(to) => setDrag(to && { item: placed.thing.key, ...to })}
              />
            ) : (
              shortcut(placed)
            )}
            {placed.thing.spot === 'window' && !decorating && (
              <ShopSpot x={placed.x - 24} y={placed.y} view={view} names={names} onShop={onShop} />
            )}
          </Fragment>
        ))}

        <g pointerEvents={decorating && 'none'}>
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
          {heart && (
            <g className="room-heart" transform={`translate(${heart.x} ${heart.y - 49})`}>
              <Heart x={0} y={0} size={1.5} />
            </g>
          )}
        </g>

        {/* Colours are picked by daylight. */}
        {!decorating && <Light sky={sky} view={view} things={things} />}
        <g ref={setNames} aria-hidden="true" />
        {peep && seats.get(peep.bird) && <Speech at={seats.get(peep.bird)!} view={view} words={peep.words} />}
      </svg>
    </div>
  )
}

/** One thing, in its own colours. */
function Drawing({ placed, scene, view, count = 0, picture }: { placed: Placed; scene: Scene; view: View; count?: number; picture?: string }) {
  const { thing, colour, accent, y } = placed
  return <thing.Art colour={colour} accent={accent} count={count} scene={scene} cord={y - view.y} picture={picture} />
}

const NO_NEWS: News = { count: 0 }
const useNoNews = () => NO_NEWS

/** A module's piece of furniture with its name. Tap to open it; press and hold to pin it to the bar. */
function ModuleSpot({
  module,
  placed,
  scene,
  pinned,
  view,
  names,
  onOpen,
  onTogglePin,
}: {
  module: ModuleDef
  placed: Placed
  scene: Scene
  pinned: boolean
  view: View
  names: SVGGElement | null
  onOpen: () => void
  onTogglePin: () => void
}) {
  const { count, words } = (module.useNews ?? useNoNews)()
  const press = useLongPress(onTogglePin, onOpen)
  const { x, y } = placed
  return (
    <g
      className="room-tap"
      role="button"
      tabIndex={0}
      aria-label={`${module.name}${pinned ? ', pinned' : ''}`}
      aria-description={words}
      transform={`translate(${x} ${y})`}
      onKeyDown={keyPress(onOpen)}
      {...press}
    >
      <Outline placed={placed} />
      <g className="room-art">
        <Drawing placed={placed} scene={scene} view={view} count={count} />
      </g>
      {names && createPortal(<NameTag x={x} y={y} view={view} name={module.name} words={words} />, names)}
    </g>
  )
}

/** The photo of the two of us opens Us. */
function UsSpot({
  placed,
  scene,
  view,
  names,
  onUs,
}: {
  placed: Placed
  scene: Scene
  view: View
  names: SVGGElement | null
  onUs: () => void
}) {
  const { x, y } = placed
  return (
    <g
      className="room-tap"
      aria-label="Photo of us"
      aria-description="Opens Us"
      transform={`translate(${x} ${y})`}
      {...pressable(onUs)}
    >
      <Outline placed={placed} />
      <g className="room-art">
        <Drawing placed={placed} scene={scene} view={view} />
      </g>
      {names && createPortal(<NameTag x={x} y={y} view={view} name="Us" />, names)}
    </g>
  )
}

/** The magpie on our windowsill opens its shop. */
function ShopSpot({ x, y, view, names, onShop }: Point & { view: View; names: SVGGElement | null; onShop: () => void }) {
  return (
    <g className="room-tap" transform={`translate(${x} ${y - 6})`} aria-label="Shop" aria-description="The magpie's shop" {...pressable(onShop)}>
      <g className="room-bird__idle" style={{ animationDelay: '-2.8s' }}>
        <g transform="scale(.66) translate(-32 -60)">
          <rect x="2" y="8" width="62" height="56" fill="transparent" />
          <MagpieArt />
        </g>
      </g>
      {names && createPortal(<NameTag x={x} y={y} view={view} name="Shop" />, names)}
    </g>
  )
}

/** The gaps in a drawing are part of its button too. */
function Outline({ placed: { thing }, className }: { placed: Placed; className?: string }) {
  const edge = className ? 5 : 0
  return (
    <rect
      className={className}
      x={-thing.w / 2 - edge}
      y={-thing.h - edge}
      width={thing.w + edge * 2}
      height={thing.h + edge * 2}
      rx={edge * 2}
      fill="transparent"
    />
  )
}

/** Less than this is a tap, not a drag. */
const DRAG_FROM = 4
const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-10, 0],
  ArrowRight: [10, 0],
  ArrowUp: [0, -10],
  ArrowDown: [0, 10],
}

/** A thing while decorating: tap it to pick it, drag it (or use the arrow keys) to move it. */
function Movable({
  placed,
  module,
  scene,
  view,
  picture,
  decorating: { picked, onPick, onMove },
  onDrag,
}: {
  placed: Placed
  module?: ModuleDef
  scene: Scene
  view: View
  picture?: string
  decorating: Decorating
  onDrag: (to: Point | null) => void
}) {
  const { thing, x, y } = placed
  const { count } = (module?.useNews ?? useNoNews)()
  const from = useRef<{ x: number; y: number; at: Point; to: Point | null } | null>(null)

  const down = (e: PointerEvent<SVGGElement>) => {
    onPick(thing.key)
    from.current = { x: e.clientX, y: e.clientY, at: { x, y }, to: null }
    // Keeps the drag going when the finger leaves the thing. Not in jsdom.
    e.currentTarget.setPointerCapture?.(e.pointerId)
  }
  const move = (e: PointerEvent<SVGGElement>) => {
    const start = from.current
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (!start.to && Math.hypot(dx, dy) < DRAG_FROM) return
    const scale = view.w / (e.currentTarget.ownerSVGElement?.clientWidth || view.w)
    start.to = keepIn(thing, { x: start.at.x + dx * scale, y: start.at.y + dy * scale })
    onDrag(start.to)
  }
  const end = (keep: boolean) => () => {
    const to = from.current?.to
    from.current = null
    if (!to) return
    if (keep) onMove(thing.key, to)
    onDrag(null)
  }
  const key = (e: KeyboardEvent) => {
    const step = ARROWS[e.key]
    if (!step) return keyPress(() => onPick(thing.key))(e)
    e.preventDefault()
    onPick(thing.key)
    onMove(thing.key, keepIn(thing, { x: x + step[0], y: y + step[1] }))
  }

  return (
    <g
      className="room-tap room-move"
      role="button"
      tabIndex={0}
      aria-label={thing.name}
      aria-pressed={picked === thing.key}
      aria-description="Drag it, or move it with the arrow keys"
      transform={`translate(${x} ${y})`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={end(true)}
      onPointerCancel={end(false)}
      onKeyDown={key}
    >
      <Drawing placed={placed} scene={scene} view={view} count={count} picture={picture} />
      <Outline placed={placed} className={picked === thing.key ? 'room-picked' : 'room-unpicked'} />
    </g>
  )
}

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

/** The birds always find somewhere to stand, also in an empty room. */
const ON_THE_FLOOR: Perch[] = [
  { key: 'floor-left', x: 176, y: 574 },
  { key: 'floor-right', x: 236, y: 568 },
  { key: 'floor-back', x: 272, y: 508 },
]

/** Where the birds can sit. The first ones are where they start: one on the sofa, one in front of it. */
function perchesFor(things: Placed[]): Perch[] {
  const all = things.flatMap(({ thing, x, y }) =>
    (thing.perches ?? []).map(([dx, dy], i) => ({ key: `${thing.key}-${i}`, x: x + dx, y: y + dy })),
  )
  const sofa = all.find((p) => p.key.includes('sofa'))
  return [...(sofa ? [sofa] : []), ...ON_THE_FLOOR, ...all.filter((p) => p !== sofa)]
}

/** Side by side on one sofa there's a heart over them. */
function heartOver(seats: Perch[]): Point | null {
  const [a, b] = seats
  const sofa = (p?: Perch) => p?.key.match(/^(.*sofa)-/)?.[1]
  return b && sofa(a) && sofa(a) === sofa(b) ? { x: (a.x + b.x) / 2, y: a.y } : null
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
