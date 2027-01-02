import type { ReactNode } from 'react'

/** What a module's piece shows without opening it. */
export interface News {
  /** How full it looks: shopping in the basket, notes on the board, books on the shelf. */
  count: number
  /** A word or two next to its name: "5 to get". */
  words?: string
}

export interface ArtProps {
  colour: string
  count: number
}

/**
 * Something that stands in the room. A piece is drawn around (0, 0), the
 * middle of its bottom edge, and x and y say where in the room that point is
 * (the room is 400 wide; see Room.tsx).
 */
export interface Piece {
  name: string
  Art: (props: ArtProps) => ReactNode
  colour: string
  w: number
  h: number
  x: number
  y: number
  /** Where a bird's feet can land on it, seen from the piece's own (0, 0). */
  perches?: [number, number][]
  /** The light it gives after dark: where from, and how far. */
  glow?: { x: number; y: number; r: number }
}

/** The piece that opens a module. Each module has one in the registry. */
export interface ModulePiece extends Piece {
  /** Live news for the piece. It starts from what this phone saved, so it works without signal. */
  useNews?: () => News
}
