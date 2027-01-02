// Wallpapers and floors. Each is a pattern that works in any colour, so the
// pattern and the colour are picked separately. The patterns are drawn in
// PaperArt.tsx.

export interface Paper {
  key: string
  name: string
  shelf: 'walls' | 'floors'
  /** The first one is what it comes in. */
  colours: string[]
}

const WALL_COLOURS = ['#cddbc6', '#f1d2c5', '#f5e4b5', '#cde0ec', '#ddd5ee', '#f3ead8', '#d9a0a8', '#8fae93', '#6a5f86', '#4a5d7e']
const WOODS = ['#cfa06a', '#e6d1ac', '#94664a', '#b9aa98', '#6e4a3a']
const TILES = ['#e9e4d6', '#b9d3c3', '#e6b7a4', '#a9c3d6', '#8b94a0']

const wall = (key: string, name: string, first: string): Paper => ({
  key,
  name,
  shelf: 'walls',
  colours: [first, ...WALL_COLOURS.filter((c) => c !== first)],
})
const ground = (key: string, name: string, colours: string[]): Paper => ({ key, name, shelf: 'floors', colours })

export const WALLS: Paper[] = [
  wall('plain', 'Painted wall', '#cddbc6'),
  wall('stripes', 'Stripes', '#f1d2c5'),
  wall('dots', 'Dots', '#f5e4b5'),
  wall('gingham', 'Gingham', '#cde0ec'),
  wall('hearts', 'Little hearts', '#f1d2c5'),
  wall('stars', 'Stars', '#4a5d7e'),
  wall('leaves', 'Leaves', '#cddbc6'),
  wall('flowers', 'Flowers', '#f3ead8'),
  wall('panels', 'Wood panels', '#f3ead8'),
  wall('bricks', 'Bricks', '#d9a0a8'),
]

export const GROUNDS: Paper[] = [
  ground('planks', 'Wooden planks', WOODS),
  ground('carpet', 'Soft carpet', ['#d9b7a8', '#a9bfa6', '#b3b1cf', '#e3cf9f', '#8ea5b8']),
  ground('herringbone', 'Herringbone', WOODS),
  ground('tiles', 'Checkered tiles', TILES),
  ground('honeycomb', 'Honeycomb tiles', TILES),
]

export const paperByKey = (key: string): Paper | undefined => [...WALLS, ...GROUNDS].find((p) => p.key === key)
