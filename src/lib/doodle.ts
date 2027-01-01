// The thinking behind Doodle's drawing board, kept free of React and Supabase
// so it is easy to test: strokes on a fixed 1000 x 1000 board, undo, making a
// drawing small enough to send, playing it back as a time-lapse, and keeping
// an unfinished drawing on the phone.
//
// A drawing is a list of strokes in the order they were drawn. Each stroke
// is a colour, a brush size, a brush kind (pen when left out, so drawings
// from before brushes existed read the same) and its points as a flat list
// [x, y, x, y, ...] of whole numbers from 0 to 1000. A bucket fill is a
// "stroke" too: one point, where the paint was poured. Because the board is
// always 1000 wide, the same drawing looks the same on any screen, and it
// stays small: a busy drawing is 10 to 30 KB.
import { readLocal, writeLocal } from './storage'

export const BOARD = 1000

/** Drawn with the eraser: it rubs out what's under it instead of painting. */
export const ERASER = 'erase'

/**
 * How a stroke is painted. Pen is a plain line and is the default, so it's
 * never stored. Fill pours paint at one point and fills the shape around it.
 */
export type BrushKind = 'pen' | 'marker' | 'crayon' | 'spray' | 'fill'

export interface Stroke {
  /** A colour from PALETTE, or ERASER. */
  c: string
  /** Brush width in board units. */
  w: number
  /** Points, flat: [x0, y0, x1, y1, ...]. */
  p: number[]
  /** The brush. Left out for the pen. */
  b?: Exclude<BrushKind, 'pen'>
}

export const KINDS: { kind: BrushKind; name: string }[] = [
  { kind: 'pen', name: 'Pen' },
  { kind: 'marker', name: 'Marker' },
  { kind: 'crayon', name: 'Crayon' },
  { kind: 'spray', name: 'Spray' },
]

const STORED_KINDS = new Set<string>(['marker', 'crayon', 'spray', 'fill'])

/** A new stroke with the given brush (the pen isn't written down). */
export function newStroke(c: string, w: number, p: number[], kind: BrushKind = 'pen'): Stroke {
  return kind === 'pen' ? { c, w, p } : { c, w, p, b: kind }
}

// Two rows of ten: darks and earthy colours first, brights and pastels
// after. White is there to fill with, or to paint over something.
export const PALETTE: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#23302a' },
  { name: 'Grey', hex: '#8a9590' },
  { name: 'Brown', hex: '#8b5a3c' },
  { name: 'Dark red', hex: '#9e2a2b' },
  { name: 'Red', hex: '#d64545' },
  { name: 'Orange', hex: '#f08a3c' },
  { name: 'Yellow', hex: '#f4c542' },
  { name: 'Green', hex: '#4f9a5a' },
  { name: 'Blue', hex: '#3d7cc9' },
  { name: 'Purple', hex: '#8a63c9' },
  { name: 'White', hex: '#ffffff' },
  { name: 'Light grey', hex: '#cfd5d1' },
  { name: 'Skin', hex: '#e8b98f' },
  { name: 'Pink', hex: '#ef8fb5' },
  { name: 'Peach', hex: '#f7b89a' },
  { name: 'Lime', hex: '#a8d65a' },
  { name: 'Dark green', hex: '#2f5d3a' },
  { name: 'Sky', hex: '#8cc8ef' },
  { name: 'Navy', hex: '#2a3f7a' },
  { name: 'Lilac', hex: '#c3a6e8' },
]

export const BRUSHES: { name: string; width: number }[] = [
  { name: 'Thin', width: 6 },
  { name: 'Medium', width: 14 },
  { name: 'Thick', width: 32 },
]

/**
 * The biggest drawing we send, as JSON. The database refuses anything over
 * 256 KB; this leaves room to spare.
 */
export const MAX_BYTES = 200_000

const clamp = (n: number) => Math.max(0, Math.min(BOARD, Math.round(n)))

/** A spot on the screen, as a point on the board. */
export function toBoard(
  clientX: number,
  clientY: number,
  rect: { left: number; top: number; width: number; height: number },
): [number, number] {
  if (rect.width <= 0 || rect.height <= 0) return [0, 0]
  return [clamp(((clientX - rect.left) / rect.width) * BOARD), clamp(((clientY - rect.top) / rect.height) * BOARD)]
}

/**
 * The stroke with one more point. A point closer than 2 board units to the
 * last one adds nothing you could see, so it's skipped.
 */
export function addPoint(stroke: Stroke, x: number, y: number): Stroke {
  const n = stroke.p.length
  if (n >= 2) {
    const dx = x - stroke.p[n - 2]
    const dy = y - stroke.p[n - 1]
    if (dx * dx + dy * dy < 4) return stroke
  }
  return { ...stroke, p: [...stroke.p, clamp(x), clamp(y)] }
}

/**
 * Where to put the next point so a wobbly finger draws a steady line: part of
 * the way from the last point towards the finger. It trails the finger by a
 * hair, so the stroke's real last point is added when the finger lifts.
 */
export function steady(stroke: Stroke, x: number, y: number, pull = STEADY): [number, number] {
  const n = stroke.p.length
  if (n < 2) return [x, y]
  const lx = stroke.p[n - 2]
  const ly = stroke.p[n - 1]
  return [lx + (x - lx) * pull, ly + (y - ly) * pull]
}

/** How far each point moves towards the finger: 1 is no steadying at all. */
export const STEADY = 0.5

// ---------------------------------------------------------------------------
// Undo
// ---------------------------------------------------------------------------

export interface Board {
  strokes: Stroke[]
  /** What the board looked like before each change, newest last. */
  history: Stroke[][]
}

export const EMPTY_BOARD: Board = { strokes: [], history: [] }

/** How many steps Undo can go back. */
const UNDO_STEPS = 60

const remember = (board: Board): Stroke[][] => [...board.history, board.strokes].slice(-UNDO_STEPS)

/** Adds a finished stroke. */
export function addStroke(board: Board, stroke: Stroke): Board {
  if (stroke.p.length < 2) return board
  return { strokes: [...board.strokes, stroke], history: remember(board) }
}

/** Wipes the board. Undo brings it all back. */
export function clearBoard(board: Board): Board {
  if (board.strokes.length === 0) return board
  return { strokes: [], history: remember(board) }
}

export function undo(board: Board): Board {
  if (board.history.length === 0) return board
  return { strokes: board.history[board.history.length - 1], history: board.history.slice(0, -1) }
}

export const canUndo = (board: Board) => board.history.length > 0

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

/** Distance from point p to the line through a and b. */
function lineDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax
  const dy = by - ay
  const len = Math.hypot(dx, dy)
  if (len === 0) return Math.hypot(px - ax, py - ay)
  return Math.abs(dy * px - dx * py + bx * ay - by * ax) / len
}

/**
 * Fewer points, the same line: drops points that sit within `tolerance`
 * board units of the line through their neighbours (Ramer–Douglas–Peucker).
 */
export function simplify(points: number[], tolerance: number): number[] {
  const count = points.length / 2
  if (count <= 2 || tolerance <= 0) return points
  const keep = new Uint8Array(count)
  keep[0] = 1
  keep[count - 1] = 1
  const stack: [number, number][] = [[0, count - 1]]
  while (stack.length) {
    const [first, last] = stack.pop() as [number, number]
    let worst = -1
    let worstAt = -1
    for (let i = first + 1; i < last; i++) {
      const d = lineDistance(
        points[i * 2],
        points[i * 2 + 1],
        points[first * 2],
        points[first * 2 + 1],
        points[last * 2],
        points[last * 2 + 1],
      )
      if (d > worst) {
        worst = d
        worstAt = i
      }
    }
    if (worst > tolerance) {
      keep[worstAt] = 1
      stack.push([first, worstAt], [worstAt, last])
    }
  }
  const out: number[] = []
  for (let i = 0; i < count; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1])
  return out
}

export const byteSize = (strokes: Stroke[]) => JSON.stringify(strokes).length

/**
 * The drawing as it's sent: each line thinned out a little, more and more
 * until it fits under MAX_BYTES. Null if even that isn't enough (a truly
 * enormous drawing), so the app can say so.
 */
export function forSending(strokes: Stroke[]): Stroke[] | null {
  for (const tolerance of [0.75, 1.5, 3, 6]) {
    const slim = strokes.map((s) => ({ ...s, p: simplify(s.p, tolerance) }))
    if (byteSize(slim) <= MAX_BYTES) return slim
  }
  return null
}

/**
 * A drawing read back from the database or the phone, keeping only strokes
 * that make sense, so a damaged one can't break the screen.
 */
export function readStrokes(raw: unknown): Stroke[] {
  if (!Array.isArray(raw)) return []
  const out: Stroke[] = []
  for (const s of raw) {
    if (!s || typeof s !== 'object') continue
    const { c, w, p, b } = s as Partial<Stroke>
    if (typeof c !== 'string' || (c !== ERASER && !/^#[0-9a-f]{6}$/i.test(c))) continue
    if (typeof w !== 'number' || !(w > 0 && w <= 100)) continue
    if (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0) continue
    if (!p.every((n) => typeof n === 'number' && Number.isFinite(n))) continue
    // A brush this version doesn't know is drawn as a pen.
    const kind = typeof b === 'string' && STORED_KINDS.has(b) && c !== ERASER ? (b as Stroke['b']) : undefined
    if (kind === 'fill' && p.length !== 2) continue
    out.push(kind ? { c, w, p: p.map(clamp), b: kind } : { c, w, p: p.map(clamp) })
  }
  return out
}

// ---------------------------------------------------------------------------
// The time-lapse
// ---------------------------------------------------------------------------

/** How long the replay takes, start to finish. */
export const REPLAY_MS = 5000

/**
 * The drawing as far as it had got at `progress` (0 to 1) of the replay.
 * Time is shared out by points, so a long line takes longer than a dot,
 * like it did when it was drawn.
 */
export function replayAt(strokes: Stroke[], progress: number): Stroke[] {
  if (progress >= 1) return strokes
  const total = strokes.reduce((sum, s) => sum + weight(s), 0)
  let budget = Math.max(0, progress) * total
  const out: Stroke[] = []
  for (const s of strokes) {
    const count = weight(s)
    if (budget >= count) {
      out.push(s)
      budget -= count
    } else {
      // A fill pours all at once, at the end of its little pause.
      const shown = s.b === 'fill' ? 0 : Math.floor(budget)
      if (shown >= 1) out.push({ ...s, p: s.p.slice(0, shown * 2) })
      break
    }
  }
  return out
}

/** A fill is one point, but gets a short pause in the replay so you see it pour. */
const FILL_WEIGHT = 15
const weight = (s: Stroke) => (s.b === 'fill' ? FILL_WEIGHT : s.p.length / 2)

// ---------------------------------------------------------------------------
// Painting
// ---------------------------------------------------------------------------

/** The bits of a 2D canvas context painting uses (so tests can fake it). */
export type Painter = Pick<
  CanvasRenderingContext2D,
  | 'beginPath'
  | 'moveTo'
  | 'lineTo'
  | 'quadraticCurveTo'
  | 'arc'
  | 'stroke'
  | 'fill'
  | 'clearRect'
  | 'strokeStyle'
  | 'fillStyle'
  | 'lineWidth'
  | 'lineCap'
  | 'lineJoin'
  | 'globalCompositeOperation'
  | 'globalAlpha'
> &
  Partial<Pick<CanvasRenderingContext2D, 'drawImage' | 'imageSmoothingEnabled'>>

/**
 * Paints strokes onto a canvas `size` pixels wide. Lines are smoothed with
 * curves through the midpoints between points, so a quick scribble doesn't
 * look jagged. The canvas itself is see-through; the paper is behind it, so
 * the eraser can simply cut holes.
 */
export function paint(ctx: Painter, strokes: Stroke[], size: number): void {
  ctx.clearRect(0, 0, size, size)
  // A fill not worked out yet needs the picture before it at FILL_GRID. One
  // board, painted along as we go, serves every fill in the drawing.
  let board: Sheet | null | undefined
  let onBoard = 0
  strokes.forEach((s, i) => {
    const before = s.b === 'fill' ? strokes.slice(0, i) : undefined
    if (before && s.c !== ERASER && !knownFill(s, before)) {
      board ??= sheet(FILL_GRID, true)
      if (board) {
        for (; onBoard < i; onBoard++) {
          const b = strokes[onBoard]
          paintStroke(board.ctx as Painter, b, FILL_GRID, b.b === 'fill' ? strokes.slice(0, onBoard) : undefined)
        }
        board.ctx.globalCompositeOperation = 'source-over'
        fillOf(s, before, board)
      }
    }
    paintStroke(ctx, s, size, before)
  })
  ctx.globalCompositeOperation = 'source-over'
}

/**
 * Paints one stroke on top of what's already on the canvas. A fill needs the
 * strokes drawn before it (`before`), to know where its lines are.
 */
export function paintStroke(ctx: Painter, s: Stroke, size: number, before: Stroke[] = []): void {
  const k = size / BOARD
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const erase = s.c === ERASER
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = erase ? '#000' : s.c
  ctx.fillStyle = erase ? '#000' : s.c
  ctx.globalAlpha = 1
  if (!erase && s.b === 'fill') return pour(ctx, s, size, before)
  if (!erase && s.b === 'marker') {
    // See-through and a bit wider, like a felt highlighter: what's under it
    // shows through, and one stroke is even all the way along.
    ctx.globalAlpha = 0.45
    line(ctx, s.p, s.w * 1.6 * k, k)
    ctx.globalAlpha = 1
    return
  }
  if (!erase && s.b === 'crayon') return crayon(ctx, s, k)
  if (!erase && s.b === 'spray') return spray(ctx, s, k)
  line(ctx, s.p, s.w * k, k)
}

/** A smooth line through the points (or a dot, for one point). */
function line(ctx: Painter, p: number[], width: number, k: number): void {
  ctx.lineWidth = width
  if (p.length === 2) {
    ctx.beginPath()
    ctx.arc(p[0] * k, p[1] * k, width / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(p[0] * k, p[1] * k)
  for (let i = 2; i < p.length - 2; i += 2) {
    const midX = ((p[i] + p[i + 2]) / 2) * k
    const midY = ((p[i + 1] + p[i + 3]) / 2) * k
    ctx.quadraticCurveTo(p[i] * k, p[i + 1] * k, midX, midY)
  }
  ctx.lineTo(p[p.length - 2] * k, p[p.length - 1] * k)
  ctx.stroke()
}

/**
 * Random numbers that come out the same every time for the same stroke, so
 * a crayon or spray stroke looks exactly the same in the replay, on the
 * other phone, and while it's being drawn. Seeded from a point and a count.
 */
function grain(x: number, y: number, n: number): () => number {
  let t = (Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663) ^ Math.imul(n + 1, 83492791)) >>> 0
  return () => {
    // mulberry32
    t = (t + 0x6d2b79f5) >>> 0
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Calls `at` every `gap` board units along the stroke's points, with a seed
 * that depends only on what came before, so adding points to the end of a
 * stroke never changes how its beginning looks.
 */
function along(p: number[], gap: number, at: (x: number, y: number, rand: () => number) => void): void {
  at(p[0], p[1], grain(p[0], p[1], 0))
  let n = 1
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2]
    const ay = p[i - 1]
    const len = Math.hypot(p[i] - ax, p[i + 1] - ay)
    const steps = Math.max(1, Math.round(len / gap))
    for (let j = 1; j <= steps; j++) {
      const x = ax + ((p[i] - ax) * j) / steps
      const y = ay + ((p[i + 1] - ay) * j) / steps
      at(x, y, grain(p[i], p[i + 1], n++))
    }
  }
}

/** A waxy, grainy line: a soft core with flecks of colour around it. */
function crayon(ctx: Painter, s: Stroke, k: number): void {
  ctx.globalAlpha = 0.55
  line(ctx, s.p, s.w * 0.75 * k, k)
  ctx.globalAlpha = 0.8
  const r = s.w / 2
  const fleck = Math.max(1, s.w * 0.09) * k
  along(s.p, Math.max(2, s.w / 5), (x, y, rand) => {
    ctx.beginPath()
    for (let i = 0; i < 7; i++) {
      const a = rand() * Math.PI * 2
      const d = Math.sqrt(rand()) * r
      const fx = (x + Math.cos(a) * d) * k
      const fy = (y + Math.sin(a) * d) * k
      ctx.moveTo(fx + fleck, fy)
      ctx.arc(fx, fy, fleck, 0, Math.PI * 2)
    }
    ctx.fill()
  })
  ctx.globalAlpha = 1
}

/** An airbrush: a fine mist of dots, thicker in the middle. */
function spray(ctx: Painter, s: Stroke, k: number): void {
  const r = Math.max(10, s.w * 1.2)
  const dot = Math.max(1.3, s.w * 0.05) * k
  along(s.p, Math.max(3, r / 5), (x, y, rand) => {
    ctx.beginPath()
    for (let i = 0; i < 22; i++) {
      const a = rand() * Math.PI * 2
      const d = rand() * rand() * r
      const fx = (x + Math.cos(a) * d) * k
      const fy = (y + Math.sin(a) * d) * k
      ctx.moveTo(fx + dot, fy)
      ctx.arc(fx, fy, dot, 0, Math.PI * 2)
    }
    ctx.fill()
  })
}

// ---------------------------------------------------------------------------
// The fill bucket
// ---------------------------------------------------------------------------

/**
 * The grid a fill's shape is worked out on: half the board, so each cell is
 * 2 board units. It's the board, not the screen, so the shape comes out the
 * same on every phone and at every size (a thumbnail, the replay).
 */
export const FILL_GRID = 500

/** How different a pixel can be from the one you tapped and still be filled. */
const FILL_TOLERANCE = 64

/**
 * Gaps in an outline up to twice this wide (in board units) don't let the
 * fill out. Two lines that nearly touch look closed to the eye, and whether
 * a 1-unit gap shows paper or not is down to how the lines land on pixels.
 */
export const FILL_GAP = 5

/** Cells around the shape where the fill also goes under soft line edges. */
const UNDER_CELLS = 2

interface Poured {
  /** What the shape was worked out on: how many strokes came before, and the last of them. */
  count: number
  last: Stroke | undefined
  fill: Fill | null
}

/** Where a fill goes, and the box around it (in FILL_GRID cells). */
interface Fill {
  shape: Uint8Array
  x0: number
  y0: number
  x1: number
  y1: number
}

// Each fill's shape, worked out once. Strokes never change once drawn, so a
// fill and the strokes before it always make the same shape: the Sketchbook
// thumbnail, the big replay and every frame of it share the work.
const poured = new WeakMap<Stroke, Poured>()

interface Sheet {
  canvas: HTMLCanvasElement | OffscreenCanvas
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
}

/** A canvas off the screen, or null where there's none (the test browser). */
function sheet(size: number, reading = false): Sheet | null {
  try {
    const canvas =
      typeof OffscreenCanvas !== 'undefined'
        ? new OffscreenCanvas(size, size)
        : typeof document !== 'undefined'
          ? Object.assign(document.createElement('canvas'), { width: size, height: size })
          : null
    const ctx = canvas?.getContext('2d', reading ? { willReadFrequently: true } : undefined) as Sheet['ctx'] | null | undefined
    return canvas && ctx ? { canvas, ctx } : null
  } catch {
    return null
  }
}

// One small canvas, reused, to turn a shape into a picture to paint with.
let layer: Sheet | null | undefined

const rgbOf = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const knownFill = (s: Stroke, before: Stroke[]) => {
  const known = poured.get(s)
  return !!known && known.count === before.length && known.last === before[before.length - 1]
}

/**
 * Where a fill goes (see fillShape), worked out on the strokes drawn before
 * it at FILL_GRID, and remembered. `board`, if given, already shows them.
 */
function fillOf(s: Stroke, before: Stroke[], board?: Sheet): Fill | null {
  if (knownFill(s, before)) return poured.get(s)!.fill
  let fill: Fill | null = null
  const sheetFor = board ?? sheet(FILL_GRID, true)
  if (sheetFor) {
    if (!board) paint(sheetFor.ctx as Painter, before, FILL_GRID)
    const shape = fillShape(sheetFor.ctx.getImageData(0, 0, FILL_GRID, FILL_GRID), s.p[0], s.p[1], rgbOf(s.c))
    if (shape) {
      let x0 = FILL_GRID
      let y0 = FILL_GRID
      let x1 = -1
      let y1 = -1
      for (let y = 0; y < FILL_GRID; y++) {
        const row = y * FILL_GRID
        for (let x = 0; x < FILL_GRID; x++) {
          if (!shape[row + x]) continue
          if (x < x0) x0 = x
          if (x > x1) x1 = x
          if (y < y0) y0 = y
          y1 = y
        }
      }
      if (x1 >= 0) fill = { shape, x0, y0, x1, y1 }
    }
  }
  poured.set(s, { count: before.length, last: before[before.length - 1], fill })
  return fill
}

/** Pours a fill: its shape, scaled to the canvas, then a little under the lines around it. */
function pour(ctx: Painter, s: Stroke, size: number, before: Stroke[]): void {
  if (typeof ctx.drawImage !== 'function') return
  const fill = fillOf(s, before)
  if (!fill) return
  if (layer === undefined) layer = sheet(FILL_GRID)
  if (!layer) return
  // The box around the fill, with a see-through border so the smoothing at
  // its edges has nothing to pick up.
  const { shape } = fill
  const x0 = Math.max(0, fill.x0 - 2)
  const y0 = Math.max(0, fill.y0 - 2)
  const w = Math.min(FILL_GRID - 1, fill.x1 + 2) - x0 + 1
  const h = Math.min(FILL_GRID - 1, fill.y1 + 2) - y0 + 1
  const [r, g, b] = rgbOf(s.c)
  const colour = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0
  const img = layer.ctx.createImageData(w, h)
  const px = new Uint32Array(img.data.buffer)
  const k = size / FILL_GRID
  const show = (upTo: number, how: GlobalCompositeOperation) => {
    for (let y = 0; y < h; y++) {
      const from = (y + y0) * FILL_GRID + x0
      const to = y * w
      for (let x = 0; x < w; x++) {
        const v = shape[from + x]
        px[to + x] = v !== 0 && v <= upTo ? colour : 0
      }
    }
    layer!.ctx.clearRect(0, 0, FILL_GRID, FILL_GRID)
    layer!.ctx.putImageData(img, 0, 0)
    ctx.globalCompositeOperation = how
    ctx.drawImage!(layer!.canvas as CanvasImageSource, 0, 0, w, h, x0 * k, y0 * k, w * k, h * k)
  }
  ctx.imageSmoothingEnabled = true
  // The shape itself, over whatever was there (so a fill can change a colour).
  show(1, 'source-over')
  // And a rim under the lines' soft edges, so the fill meets them with no pale gap.
  show(2, 'destination-over')
  ctx.globalCompositeOperation = 'source-over'
}

export interface FillOptions {
  /** Gap closing, in board units (see FILL_GAP). */
  gap?: number
  /** The size of the grid the shape is worked out on. */
  grid?: number
  /** Cells of rim around the shape, for going under line edges. */
  under?: number
}

/**
 * Where a fill poured at board point (bx, by) goes, on a `grid` x `grid`
 * grid over the picture `img`: 1 for the shape, 2 for a rim `under` cells
 * wide around it (painted only beneath soft line edges), 0 elsewhere. Null
 * if nothing would change.
 *
 * A cell is open if the pixel under it looks like the one tapped (see-through
 * counts as white paper). Openings narrower than 2 x gap are treated as
 * closed: the fill spreads only through cells at least `gap` away from any
 * line, then grows back by `gap` to meet the lines.
 */
export function fillShape(
  img: { data: Uint8ClampedArray; width: number; height: number },
  bx: number,
  by: number,
  rgb: [number, number, number],
  { gap = FILL_GAP, grid = FILL_GRID, under = UNDER_CELLS }: FillOptions = {},
): Uint8Array | null {
  const { data, width, height } = img
  const G = grid
  const cellOf = (b: number) => Math.min(G - 1, Math.max(0, Math.floor((b / BOARD) * G)))
  const sx = cellOf(bx)
  const sy = cellOf(by)
  // The pixel under the middle of a cell.
  const pixelOf = (cx: number, cy: number) => {
    const px = Math.min(width - 1, Math.floor(((cx + 0.5) / G) * width))
    const py = Math.min(height - 1, Math.floor(((cy + 0.5) / G) * height))
    return (py * width + px) * 4
  }
  const seedAt = pixelOf(sx, sy)
  // Filling with the colour that's already there does nothing.
  if (data[seedAt + 3] === 255 && data[seedAt] === rgb[0] && data[seedAt + 1] === rgb[1] && data[seedAt + 2] === rgb[2]) {
    return null
  }
  // Compared as colours over white paper, so "see-through" and "white" match.
  const sa = data[seedAt + 3] / 255
  const s0r = data[seedAt] * sa + 255 * (1 - sa)
  const s0g = data[seedAt + 1] * sa + 255 * (1 - sa)
  const s0b = data[seedAt + 2] * sa + 255 * (1 - sa)
  const limit = FILL_TOLERANCE * 1.5
  const same = (i: number) => {
    const a = data[i + 3] / 255
    const paper = 255 * (1 - a)
    return (
      Math.abs(data[i] * a + paper - s0r) + Math.abs(data[i + 1] * a + paper - s0g) + Math.abs(data[i + 2] * a + paper - s0b) <=
      limit
    )
  }

  const cells = G * G
  const open = new Uint8Array(cells)
  if (width === G && height === G) {
    for (let i = 0; i < cells; i++) open[i] = same(i * 4) ? 1 : 0
  } else {
    for (let cy = 0; cy < G; cy++) for (let cx = 0; cx < G; cx++) open[cy * G + cx] = same(pixelOf(cx, cy)) ? 1 : 0
  }
  const seed = sy * G + sx

  // How far each open cell is from the nearest line, in cells x 3.
  const toLine = distances(G, open, 0)
  const reach = Math.round((gap / BOARD) * G * 3)
  // Tapped in a spot narrower than the gap: close only what still lets it pour.
  const keep = Math.max(0, Math.min(reach, toLine[seed] - 3))

  const shape = new Uint8Array(cells)
  const stack = [seed]
  shape[seed] = 1
  const visit = (j: number) => {
    if (!shape[j] && toLine[j] > keep) {
      shape[j] = 1
      stack.push(j)
    }
  }
  while (stack.length) {
    const i = stack.pop() as number
    const x = i % G
    const y = (i - x) / G
    if (x > 0) visit(i - 1)
    if (x < G - 1) visit(i + 1)
    if (y > 0) visit(i - G)
    if (y < G - 1) visit(i + G)
  }
  // Grow back to the lines, and mark the rim just beyond.
  const toShape = distances(G, shape, 1)
  const rim = keep + under * 3
  for (let i = 0; i < cells; i++) {
    if (shape[i]) continue
    const d = toShape[i]
    if (d <= keep && open[i]) shape[i] = 1
    else if (d <= rim) shape[i] = 2
  }
  return shape
}

/**
 * For every cell of a size x size grid, roughly how far it is from the
 * nearest cell where `mask` holds `value`, in cells x 3 (a two-pass 3-4
 * chamfer distance: steps across cost 3, diagonal steps 4).
 */
function distances(size: number, mask: Uint8Array, value: number): Uint16Array {
  const far = 65535
  const d = new Uint16Array(size * size)
  for (let i = 0; i < d.length; i++) d[i] = mask[i] === value ? 0 : far
  const last = size - 1
  for (let y = 0; y < size; y++) {
    const row = y * size
    for (let x = 0; x < size; x++) {
      const i = row + x
      let v = d[i]
      if (v === 0) continue
      if (x > 0 && d[i - 1] + 3 < v) v = d[i - 1] + 3
      if (y > 0) {
        const up = i - size
        if (d[up] + 3 < v) v = d[up] + 3
        if (x > 0 && d[up - 1] + 4 < v) v = d[up - 1] + 4
        if (x < last && d[up + 1] + 4 < v) v = d[up + 1] + 4
      }
      d[i] = v
    }
  }
  for (let y = last; y >= 0; y--) {
    const row = y * size
    for (let x = last; x >= 0; x--) {
      const i = row + x
      let v = d[i]
      if (v === 0) continue
      if (x < last && d[i + 1] + 3 < v) v = d[i + 1] + 3
      if (y < last) {
        const down = i + size
        if (d[down] + 3 < v) v = d[down] + 3
        if (x < last && d[down + 1] + 4 < v) v = d[down + 1] + 4
        if (x > 0 && d[down - 1] + 4 < v) v = d[down - 1] + 4
      }
      d[i] = v
    }
  }
  return d
}

// ---------------------------------------------------------------------------
// The unfinished drawing, kept on the phone
// ---------------------------------------------------------------------------

const DRAFT_KEY = 'nest.doodle.draft'

/**
 * Keeps the drawing in progress for this round on the phone, after every
 * stroke, so closing the app by accident doesn't lose it. Only one draft is
 * kept: a new round's replaces an old one.
 */
export function saveDraft(roundId: string, strokes: Stroke[]): void {
  writeLocal(DRAFT_KEY, strokes.length ? JSON.stringify({ round: roundId, strokes }) : null)
}

/** The drawing in progress for this round, or nothing. */
export function loadDraft(roundId: string): Stroke[] {
  const raw = readLocal(DRAFT_KEY)
  if (!raw) return []
  try {
    const draft = JSON.parse(raw) as { round?: unknown; strokes?: unknown }
    return draft.round === roundId ? readStrokes(draft.strokes) : []
  } catch {
    return []
  }
}

/** Once a drawing is sent, its draft goes. */
export function clearDraft(): void {
  writeLocal(DRAFT_KEY, null)
}
