import type { ReactNode } from 'react'
import type { Bird } from '../lib/birds'
import type { Sky } from './sky'

/** What a module's piece shows without opening it. */
export interface News {
  /** How full it looks: shopping in the basket, notes on the board, books on the shelf. */
  count: number
  /** A word or two next to its name: "5 to get". */
  words?: string
}

/** What's going on around the furniture. */
export interface Scene {
  now: Date
  sky: Sky
  winter: boolean
  birds: Bird[]
}

export interface ArtProps {
  /** The main colour, and the one for its second part (a cushion, a rim). */
  colour: string
  accent: string
  count: number
  scene: Scene
  /** For a frame: the drawing in it. */
  picture?: string
  /** For what hangs from the ceiling: how long its cord is. */
  cord?: number
}

export type Shelf = 'little' | 'furniture' | 'looks' | 'walls' | 'floors'

/**
 * Something that stands in the room. Its drawing goes around (0, 0), the
 * middle of its bottom edge, and x and y say where that point starts out
 * (the room is 400 wide; see view.ts).
 */
export interface Thing {
  /** The key in the database's price list (shop_items). */
  key: string
  name: string
  note?: string
  shelf: Shelf
  zone: 'floor' | 'rug' | 'wall' | 'ceiling'
  Art: (props: ArtProps) => ReactNode
  /** The colours to pick from, for each part that can be painted. The first is what it comes in. */
  colours: [main: string[], accent?: string[]]
  w: number
  h: number
  x: number
  y: number
  /**
   * Things with the same spot take each other's place. A spot is a module's
   * key (the thing opens that module), 'us' or 'window'.
   */
  spot?: string
  /** It shows a drawing from our Sketchbook. */
  frame?: boolean
  /** Where a bird's feet can land on it, seen from its own (0, 0). */
  perches?: [number, number][]
  /** The light it gives after dark: where from, and how far. */
  glow?: { x: number; y: number; r: number }
}
