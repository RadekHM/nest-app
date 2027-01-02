// Our living room as data: what the database keeps, and what that means for
// what stands where. Drawing it is up to Room.tsx.
import { THINGS, thingByKey } from './catalog'
import { paperByKey } from './papers'
import type { Thing } from './types'
import { FLOOR, TOP } from './view'

export interface Point {
  x: number
  y: number
}

/** A thing we own, or a free one that someone moved, painted or put away. */
export interface ThingRow {
  item: string
  x: number
  y: number
  /** What it was painted in. Empty = the colours it comes in. */
  colours: string[]
  out: boolean
  /** What it cost. */
  paid: number
  /** In a frame: the Doodle round whose drawing it shows. */
  picture?: string | null
}

export interface LivingRoom {
  wall: string
  wall_colour: string | null
  ground: string
  ground_colour: string | null
  things: ThingRow[]
  /** What the shop sells right now. */
  shop: { item: string; price: number }[]
}

/** What an admin's reset would take. */
export interface RoomResetCounts {
  things: number
  paid: number
  coins: number
}

/** The free room everyone starts with, also for when nothing has loaded yet. */
export const FIRST_ROOM: LivingRoom = {
  wall: 'plain',
  wall_colour: null,
  ground: 'planks',
  ground_colour: null,
  things: [],
  shop: [],
}

/** What is ours from the start. The same list as price 0 in shop_items. */
export const FREE = new Set([
  'plain', 'planks', 'sofa', 'rug', 'ceiling_lamp',
  'basket', 'bookcase', 'pinboard', 'gifts', 'tv', 'piggy_bank', 'photo', 'window',
])

export const rowOf = (living: LivingRoom, item: string) => living.things.find((t) => t.item === item)
export const isOurs = (living: LivingRoom, item: string) => FREE.has(item) || rowOf(living, item) !== undefined
export const priceOf = (living: LivingRoom, item: string) => living.shop.find((s) => s.item === item)?.price

/** A thing that stands in the room. */
export interface Placed {
  thing: Thing
  x: number
  y: number
  colour: string
  accent: string
  /** In a frame: the Doodle round. */
  round?: string
}

function placed(living: LivingRoom, thing: Thing): Placed {
  const row = rowOf(living, thing.key)
  const [main, accents = ['#ffffff']] = thing.colours
  return {
    thing,
    x: row?.x ?? thing.x,
    y: row?.y ?? thing.y,
    colour: row?.colours[0] ?? main[0],
    accent: row?.colours[1] ?? accents[0],
    round: row?.picture ?? undefined,
  }
}

/** The look that's in use for a spot: the bought one that's out, or else the free one. */
export function lookFor(living: LivingRoom, spot: string): Thing | undefined {
  const looks = THINGS.filter((t) => t.spot === spot)
  return looks.find((t) => !FREE.has(t.key) && rowOf(living, t.key)?.out) ?? looks.find((t) => FREE.has(t.key))
}

export function isOut(living: LivingRoom, item: string): boolean {
  if (living.wall === item || living.ground === item) return true
  const thing = thingByKey(item)
  if (thing?.spot) return lookFor(living, thing.spot)?.key === item
  return rowOf(living, item)?.out ?? FREE.has(item)
}

const depth = ({ thing, y }: Placed) => ({ wall: 0, ceiling: 1000, rug: 2000, floor: 3000 })[thing.zone] + y

/**
 * What stands in the room, the furthest first. `spots` are the switched-on
 * modules: the furniture of a module that's off isn't there.
 */
export function furnish(living: LivingRoom, spots: string[]): Placed[] {
  const here = new Set([...spots, 'us', 'window'])
  return THINGS.filter((t) => (t.spot === undefined || here.has(t.spot)) && isOut(living, t.key))
    .map((t) => placed(living, t))
    .sort((a, b) => depth(a) - depth(b))
}

/** The room after moving, painting, or putting a thing out or away. */
export function withThing(living: LivingRoom, item: string, change: Partial<ThingRow>): LivingRoom {
  const thing = thingByKey(item)
  if (!thing) return living
  const before = rowOf(living, item) ?? { item, x: thing.x, y: thing.y, colours: [], out: true, paid: 0 }
  const after = { ...before, ...change }
  const swapped = after.out && thing.spot ? living.things.map((t) => (thingByKey(t.item)?.spot === thing.spot ? { ...t, out: false } : t)) : living.things
  return { ...living, things: [...swapped.filter((t) => t.item !== item), after] }
}

/** The room with another wallpaper or floor, or the same in another colour. */
export function withPaper(living: LivingRoom, item: string, colour: string | null): LivingRoom {
  return paperByKey(item)?.shelf === 'walls'
    ? { ...living, wall: item, wall_colour: colour }
    : { ...living, ground: item, ground_colour: colour }
}

/** Where a new thing goes: a new look stands where the old one stood. */
export function firstPlace(living: LivingRoom, item: string): Point {
  const thing = thingByKey(item)
  if (!thing) return { x: 200, y: 500 }
  const now = thing.spot && lookFor(living, thing.spot)
  return now ? keepIn(thing, placed(living, now)) : { x: thing.x, y: thing.y }
}

/** The nearest place where a thing is fully on its wall or floor, on every screen. */
export function keepIn(thing: Thing, { x, y }: Point): Point {
  const between = (v: number, from: number, to: number) => Math.round(Math.min(Math.max(v, from), to))
  const half = thing.w / 2
  const [top, bottom] =
    thing.zone === 'wall' ? [TOP + thing.h, FLOOR - 18] : thing.zone === 'ceiling' ? [0, 0] : [FLOOR + 14, 604]
  return { x: between(x, half + 2, 398 - half), y: between(y, top, bottom) }
}
