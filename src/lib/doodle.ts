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
  Partial<Pick<CanvasRenderingContext2D, 'getImageData' | 'putImageData'>>

/**
 * Paints strokes onto a canvas `size` pixels wide. Lines are smoothed with
 * curves through the midpoints between points, so a quick scribble doesn't
 * look jagged. The canvas itself is see-through; the paper is behind it, so
 * the eraser can simply cut holes.
 */
export function paint(ctx: Painter, strokes: Stroke[], size: number): void {
  ctx.clearRect(0, 0, size, size)
  for (const s of strokes) paintStroke(ctx, s, size)
  ctx.globalCompositeOperation = 'source-over'
}

/** Paints one stroke on top of what's already on the canvas. */
export function paintStroke(ctx: Painter, s: Stroke, size: number): void {
  const k = size / BOARD
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  const erase = s.c === ERASER
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = erase ? '#000' : s.c
  ctx.fillStyle = erase ? '#000' : s.c
  ctx.globalAlpha = 1
  if (!erase && s.b === 'fill') return pour(ctx, s, size)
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

/** Pours a fill at the stroke's point, if the canvas lets us read its pixels. */
function pour(ctx: Painter, s: Stroke, size: number): void {
  if (typeof ctx.getImageData !== 'function' || typeof ctx.putImageData !== 'function') return
  const px = Math.min(size - 1, Math.floor((s.p[0] / BOARD) * size))
  const py = Math.min(size - 1, Math.floor((s.p[1] / BOARD) * size))
  const img = ctx.getImageData(0, 0, size, size)
  if (!img?.data) return
  const n = parseInt(s.c.slice(1), 16)
  // Lines are soft at the edges; fill a little under them so no pale rim is left.
  floodFill(img, px, py, [(n >> 16) & 255, (n >> 8) & 255, n & 255], Math.max(1, Math.round((size / BOARD) * 2)))
  ctx.putImageData(img, 0, 0)
}

/** How different a pixel can be from the one you tapped and still be filled. */
const FILL_TOLERANCE = 64

/**
 * Bucket fill, on raw pixels: fills every pixel joined to (x, y) that looks
 * like the one at (x, y), stopping at lines. Then it creeps `under` pixels
 * further, painting beneath the soft edges of the lines around it, so the
 * fill meets the line without a pale gap. The canvas is see-through where
 * nothing is drawn, so those pixels count as "paper".
 */
export function floodFill(
  img: { data: Uint8ClampedArray; width: number; height: number },
  x: number,
  y: number,
  rgb: [number, number, number],
  under = 2,
): number {
  const { data, width, height } = img
  if (x < 0 || y < 0 || x >= width || y >= height) return 0
  const at = (y * width + x) * 4
  const seed = [data[at], data[at + 1], data[at + 2], data[at + 3]]
  // Compared as colours over white paper, so "see-through" and "white" match.
  const flat = (i: number): [number, number, number] => {
    const a = data[i + 3] / 255
    return [data[i] * a + 255 * (1 - a), data[i + 1] * a + 255 * (1 - a), data[i + 2] * a + 255 * (1 - a)]
  }
  const s0 = flat(at)
  const same = (i: number) => {
    const [r, g, b] = flat(i)
    return Math.abs(r - s0[0]) + Math.abs(g - s0[1]) + Math.abs(b - s0[2]) <= FILL_TOLERANCE * 1.5
  }
  // Filling with the colour that's already there does nothing.
  if (seed[3] === 255 && seed[0] === rgb[0] && seed[1] === rgb[1] && seed[2] === rgb[2]) return 0

  const filled = new Uint8Array(width * height)
  const stack = [x, y]
  let count = 0
  // Scanline fill: run left and right along each row, then look above and below.
  while (stack.length) {
    const sy = stack.pop() as number
    let sx = stack.pop() as number
    let i = sy * width + sx
    if (filled[i] || !same(i * 4)) continue
    while (sx > 0 && !filled[i - 1] && same((i - 1) * 4)) {
      sx--
      i--
    }
    let upOpen = false
    let downOpen = false
    while (sx < width && !filled[i] && same(i * 4)) {
      filled[i] = 1
      count++
      if (sy > 0) {
        const open = !filled[i - width] && same((i - width) * 4)
        if (open && !upOpen) stack.push(sx, sy - 1)
        upOpen = open
      }
      if (sy < height - 1) {
        const open = !filled[i + width] && same((i + width) * 4)
        if (open && !downOpen) stack.push(sx, sy + 1)
        downOpen = open
      }
      sx++
      i++
    }
  }
  if (count === 0) return 0

  // Grow the filled area a few pixels under the surrounding lines.
  let edge = filled
  for (let step = 0; step < under; step++) {
    const grown = edge.slice()
    for (let yy = 0; yy < height; yy++) {
      for (let xx = 0; xx < width; xx++) {
        const i = yy * width + xx
        if (edge[i]) continue
        if (
          (xx > 0 && edge[i - 1]) ||
          (xx < width - 1 && edge[i + 1]) ||
          (yy > 0 && edge[i - width]) ||
          (yy < height - 1 && edge[i + width])
        )
          grown[i] = 2
      }
    }
    edge = grown
  }

  for (let i = 0; i < edge.length; i++) {
    if (!edge[i]) continue
    const d = i * 4
    if (edge[i] === 1) {
      data[d] = rgb[0]
      data[d + 1] = rgb[1]
      data[d + 2] = rgb[2]
      data[d + 3] = 255
    } else {
      // Under a line: the line stays on top, the fill shows where it's faint.
      const a = data[d + 3] / 255
      data[d] = Math.round(data[d] * a + rgb[0] * (1 - a))
      data[d + 1] = Math.round(data[d + 1] * a + rgb[1] * (1 - a))
      data[d + 2] = Math.round(data[d + 2] * a + rgb[2] * (1 - a))
      data[d + 3] = 255
    }
  }
  return count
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
