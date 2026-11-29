// The thinking behind Doodle's drawing board, kept free of React and Supabase
// so it is easy to test: strokes on a fixed 1000 x 1000 board, undo, making a
// drawing small enough to send, playing it back as a time-lapse, and keeping
// an unfinished drawing on the phone.
//
// A drawing is a list of strokes in the order they were drawn. Each stroke
// is a colour, a brush size and its points as a flat list [x, y, x, y, ...]
// of whole numbers from 0 to 1000. Because the board is always 1000 wide,
// the same drawing looks the same on any screen, and it stays small: a busy
// drawing is 10 to 30 KB.
import { readLocal, writeLocal } from './storage'

export const BOARD = 1000

/** Drawn with the eraser: it rubs out what's under it instead of painting. */
export const ERASER = 'erase'

export interface Stroke {
  /** A colour from PALETTE, or ERASER. */
  c: string
  /** Brush width in board units. */
  w: number
  /** Points, flat: [x0, y0, x1, y1, ...]. */
  p: number[]
}

export const PALETTE: { name: string; hex: string }[] = [
  { name: 'Black', hex: '#23302a' },
  { name: 'Grey', hex: '#8a9590' },
  { name: 'Red', hex: '#d64545' },
  { name: 'Orange', hex: '#f08a3c' },
  { name: 'Yellow', hex: '#f4c542' },
  { name: 'Green', hex: '#4f9a5a' },
  { name: 'Blue', hex: '#3d7cc9' },
  { name: 'Purple', hex: '#8a63c9' },
  { name: 'Pink', hex: '#ef8fb5' },
  { name: 'Brown', hex: '#8b5a3c' },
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
    const { c, w, p } = s as Partial<Stroke>
    if (typeof c !== 'string' || (c !== ERASER && !/^#[0-9a-f]{6}$/i.test(c))) continue
    if (typeof w !== 'number' || !(w > 0 && w <= 100)) continue
    if (!Array.isArray(p) || p.length < 2 || p.length % 2 !== 0) continue
    if (!p.every((n) => typeof n === 'number' && Number.isFinite(n))) continue
    out.push({ c, w, p: p.map(clamp) })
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
  const total = strokes.reduce((sum, s) => sum + s.p.length / 2, 0)
  let budget = Math.max(0, progress) * total
  const out: Stroke[] = []
  for (const s of strokes) {
    const count = s.p.length / 2
    if (budget >= count) {
      out.push(s)
      budget -= count
    } else {
      const shown = Math.floor(budget)
      if (shown >= 1) out.push({ ...s, p: s.p.slice(0, shown * 2) })
      break
    }
  }
  return out
}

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
>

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
  ctx.lineWidth = s.w * k
  const p = s.p
  if (p.length === 2) {
    // A dot.
    ctx.beginPath()
    ctx.arc(p[0] * k, p[1] * k, (s.w * k) / 2, 0, Math.PI * 2)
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
