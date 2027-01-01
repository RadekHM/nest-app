import { describe, expect, test } from 'vitest'
import {
  EMPTY_BOARD,
  ERASER,
  MAX_BYTES,
  addPoint,
  addStroke,
  byteSize,
  canUndo,
  clearBoard,
  fillShape,
  clearDraft,
  forSending,
  loadDraft,
  paint,
  readStrokes,
  replayAt,
  saveDraft,
  simplify,
  steady,
  toBoard,
  undo,
  type Painter,
  type Stroke,
} from './doodle'

const line = (n: number, c = '#23302a'): Stroke => ({ c, w: 14, p: Array.from({ length: n }, (_, i) => [i * 10, 500]).flat() })

describe('points on the board', () => {
  test('a spot on the screen becomes a point on the 1000 x 1000 board', () => {
    const rect = { left: 20, top: 100, width: 400, height: 400 }
    expect(toBoard(20, 100, rect)).toEqual([0, 0])
    expect(toBoard(220, 300, rect)).toEqual([500, 500])
    expect(toBoard(420, 500, rect)).toEqual([1000, 1000])
  })

  test('a finger sliding off the edge stays on the board', () => {
    expect(toBoard(-50, 900, { left: 0, top: 0, width: 400, height: 400 })).toEqual([0, 1000])
  })

  test('a board with no size gives the corner instead of nonsense', () => {
    expect(toBoard(10, 10, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0])
  })

  test('points too close to the last one are skipped', () => {
    const s = { c: '#000000', w: 6, p: [100, 100] }
    expect(addPoint(s, 101, 101)).toBe(s)
    expect(addPoint(s, 103, 100).p).toEqual([100, 100, 103, 100])
  })

  test('a wobbly finger is steadied: the next point goes half way to it', () => {
    const s = { c: '#000000', w: 6, p: [100, 100] }
    expect(steady(s, 120, 140)).toEqual([110, 120])
    expect(steady({ ...s, p: [] }, 120, 140)).toEqual([120, 140])
  })
})

describe('undo and clear', () => {
  test('undo takes back strokes one at a time', () => {
    let b = addStroke(EMPTY_BOARD, line(3))
    b = addStroke(b, line(4))
    expect(b.strokes).toHaveLength(2)
    b = undo(b)
    expect(b.strokes).toHaveLength(1)
    b = undo(b)
    expect(b.strokes).toHaveLength(0)
    expect(canUndo(b)).toBe(false)
    expect(undo(b)).toBe(b)
  })

  test('clear can be undone too', () => {
    const drawn = addStroke(addStroke(EMPTY_BOARD, line(3)), line(5))
    const cleared = clearBoard(drawn)
    expect(cleared.strokes).toEqual([])
    expect(undo(cleared).strokes).toEqual(drawn.strokes)
  })

  test('clearing an empty board changes nothing', () => {
    expect(clearBoard(EMPTY_BOARD)).toBe(EMPTY_BOARD)
  })

  test('an empty stroke isn’t added', () => {
    expect(addStroke(EMPTY_BOARD, { c: '#000000', w: 6, p: [] })).toBe(EMPTY_BOARD)
  })

  test('undo remembers the last 60 steps', () => {
    let b = EMPTY_BOARD
    for (let i = 0; i < 80; i++) b = addStroke(b, line(2))
    expect(b.history).toHaveLength(60)
  })
})

describe('sending', () => {
  test('a straight line keeps only its ends', () => {
    expect(simplify(line(50).p, 1)).toEqual([0, 500, 490, 500])
  })

  test('corners stay', () => {
    const corner = [0, 0, 50, 0, 100, 0, 100, 50, 100, 100]
    expect(simplify(corner, 1)).toEqual([0, 0, 100, 0, 100, 100])
  })

  test('a normal drawing is sent nearly as drawn', () => {
    const wobbly: Stroke = { c: '#d64545', w: 6, p: [0, 0, 10, 30, 20, 0, 30, 30, 40, 0] }
    expect(forSending([wobbly])).toEqual([wobbly])
  })

  test('an enormous drawing is thinned until it fits', () => {
    const scribble: Stroke[] = Array.from({ length: 60 }, (_, k) => ({
      c: '#3d7cc9',
      w: 6,
      p: Array.from({ length: 600 }, (_, i) => [i % 1000, (k * 25 + Math.round(Math.sin(i / 3) * 2)) % 1000]).flat(),
    }))
    expect(byteSize(scribble)).toBeGreaterThan(MAX_BYTES)
    const sent = forSending(scribble)
    expect(sent).not.toBeNull()
    expect(byteSize(sent as Stroke[])).toBeLessThanOrEqual(MAX_BYTES)
    expect(sent).toHaveLength(60)
  })

  test('a damaged drawing keeps only the strokes that make sense', () => {
    const raw = [
      { c: '#23302a', w: 6, p: [1, 2, 3, 4] },
      { c: ERASER, w: 28, p: [5, 5] },
      { c: 'red', w: 6, p: [1, 2] },
      { c: '#23302a', w: 0, p: [1, 2] },
      { c: '#23302a', w: 6, p: [1, 2, 3] },
      { c: '#23302a', w: 6, p: [1, 'x'] },
      { c: '#23302a', w: 6, p: [-20, 2000] },
      null,
    ]
    expect(readStrokes(raw)).toEqual([
      { c: '#23302a', w: 6, p: [1, 2, 3, 4] },
      { c: ERASER, w: 28, p: [5, 5] },
      { c: '#23302a', w: 6, p: [0, 1000] },
    ])
    expect(readStrokes('nope')).toEqual([])
  })
})

describe('the time-lapse', () => {
  const drawing = [line(10), line(30), line(10)]

  test('starts empty and ends with the whole drawing', () => {
    expect(replayAt(drawing, 0)).toEqual([])
    expect(replayAt(drawing, 1)).toBe(drawing)
  })

  test('shares time out by points, so a long line takes longer', () => {
    // 50 points in all: halfway is the first line and 15 points of the second.
    const half = replayAt(drawing, 0.5)
    expect(half).toHaveLength(2)
    expect(half[0]).toEqual(drawing[0])
    expect(half[1].p).toHaveLength(30)
  })
})

describe('painting', () => {
  function fakeCanvas() {
    const calls: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) =>
        key in target ? target[key] : (...args: unknown[]) => calls.push(`${key}(${args.map((a) => Math.round(Number(a))).join(',')})`),
      set: (target, key: string, value) => {
        target[key] = value
        calls.push(`${key}=${value}`)
        return true
      },
    })
    return { ctx: ctx as unknown as Painter, calls }
  }

  test('a dot is a filled circle, a line a smooth path, scaled to the canvas', () => {
    const { ctx, calls } = fakeCanvas()
    paint(ctx, [{ c: '#d64545', w: 10, p: [500, 500] }, { c: '#23302a', w: 20, p: [0, 0, 100, 0, 200, 100] }], 500)
    expect(calls).toContain('arc(250,250,3,0,6)')
    expect(calls).toContain('lineWidth=10')
    expect(calls).toContain('quadraticCurveTo(50,0,75,25)')
    expect(calls).toContain('lineTo(100,50)')
  })

  test('the eraser cuts holes instead of painting', () => {
    const { ctx, calls } = fakeCanvas()
    paint(ctx, [{ c: ERASER, w: 30, p: [0, 0, 100, 100] }], 1000)
    expect(calls).toContain('globalCompositeOperation=destination-out')
    expect(calls[calls.length - 1]).toBe('globalCompositeOperation=source-over')
  })
})

describe('brushes', () => {
  function fake() {
    const calls: string[] = []
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, key: string) => (key in target ? target[key] : (...args: unknown[]) => calls.push(`${key}(${args.map(Number).join(',')})`)),
      set: (target, key: string, value) => {
        target[key] = value
        calls.push(`${key}=${value}`)
        return true
      },
    })
    return { ctx: ctx as unknown as Painter, calls }
  }

  test('the marker is see-through', () => {
    const { ctx, calls } = fake()
    paint(ctx, [{ c: '#f4c542', w: 20, p: [0, 0, 100, 100], b: 'marker' }], 1000)
    expect(calls).toContain('globalAlpha=0.45')
    expect(calls).toContain('lineWidth=32')
  })

  test('crayon and spray look exactly the same every time, and growing a stroke keeps its start', () => {
    for (const b of ['crayon', 'spray'] as const) {
      const short = { c: '#d64545', w: 20, p: [0, 0, 100, 0], b }
      const long = { ...short, p: [0, 0, 100, 0, 200, 50] }
      const a = fake()
      const again = fake()
      const longer = fake()
      paint(a.ctx, [short], 1000)
      paint(again.ctx, [short], 1000)
      paint(longer.ctx, [long], 1000)
      expect(again.calls).toEqual(a.calls)
      const dots = a.calls.filter((c) => c.startsWith('arc('))
      expect(dots.length).toBeGreaterThan(20)
      expect(longer.calls.filter((c) => c.startsWith('arc(')).slice(0, dots.length)).toEqual(dots)
    }
  })

  test('a fill pours only where there is a canvas to work it out on', () => {
    const { ctx, calls } = fake()
    paint(ctx, [{ c: '#3d7cc9', w: 1, p: [500, 500], b: 'fill' }], 100)
    // The test browser has no canvas: nothing is painted, nothing breaks.
    expect(calls.some((c) => c.startsWith('drawImage'))).toBe(false)
  })

  test('a damaged brush reads as a pen, and a fill needs exactly one point', () => {
    expect(
      readStrokes([
        { c: '#d64545', w: 10, p: [0, 0, 1, 1], b: 'glitter' },
        { c: '#d64545', w: 10, p: [0, 0, 1, 1], b: 'spray' },
        { c: '#d64545', w: 1, p: [5, 5], b: 'fill' },
        { c: '#d64545', w: 1, p: [5, 5, 6, 6], b: 'fill' },
        { c: ERASER, w: 10, p: [0, 0, 1, 1], b: 'marker' },
      ]),
    ).toEqual([
      { c: '#d64545', w: 10, p: [0, 0, 1, 1] },
      { c: '#d64545', w: 10, p: [0, 0, 1, 1], b: 'spray' },
      { c: '#d64545', w: 1, p: [5, 5], b: 'fill' },
      { c: ERASER, w: 10, p: [0, 0, 1, 1] },
    ])
  })

  test('a fill shows in the replay after a short pause', () => {
    const fill: Stroke = { c: '#3d7cc9', w: 1, p: [5, 5], b: 'fill' }
    const strokes = [line(15), fill]
    expect(replayAt(strokes, 0.6)).toEqual([line(15)])
    expect(replayAt(strokes, 0.99)).toEqual([line(15)])
    expect(replayAt(strokes, 1)).toEqual(strokes)
  })
})

describe('the fill bucket', () => {
  /** A 10 x 10 see-through picture with a dark square outline from 2 to 7. */
  function boxed() {
    const width = 10
    const data = new Uint8ClampedArray(width * width * 4)
    const set = (x: number, y: number, a = 255) => data.set([35, 48, 42, a], (y * width + x) * 4)
    for (let i = 2; i <= 7; i++) {
      set(i, 2)
      set(i, 7)
      set(2, i)
      set(7, i)
    }
    return { data, width, height: width }
  }
  const at = (shape: Uint8Array | null, x: number, y: number, n = 10) => shape?.[y * n + x]
  const count = (shape: Uint8Array | null, v: number) => (shape ?? []).filter((c) => c === v).length
  const small = { grid: 10, gap: 0, under: 0 }

  test('fills inside the lines and nowhere else', () => {
    const shape = fillShape(boxed(), 450, 450, [255, 0, 0], small)
    expect(count(shape, 1)).toBe(16)
    expect(at(shape, 4, 4)).toBe(1)
    expect(at(shape, 3, 6)).toBe(1)
    expect(at(shape, 2, 4)).toBe(0)
    expect(at(shape, 0, 0)).toBe(0)
  })

  test('outside the shape fills the rest of the paper', () => {
    const shape = fillShape(boxed(), 50, 50, [0, 0, 255], small)
    expect(count(shape, 1)).toBe(100 - 36)
    expect(at(shape, 4, 4)).toBe(0)
  })

  test('a rim goes under the lines around it, and no further', () => {
    const shape = fillShape(boxed(), 450, 450, [255, 0, 0], { ...small, under: 1 })
    expect(at(shape, 2, 4)).toBe(2)
    expect(at(shape, 1, 4)).toBe(0)
  })

  test('a soft line edge counts as a line', () => {
    const img = boxed()
    img.data.set([35, 48, 42, 160], (4 * 10 + 3) * 4) // a strong half-drawn pixel inside
    const shape = fillShape(img, 550, 550, [255, 0, 0], small)
    expect(at(shape, 3, 4)).toBe(0)
  })

  test('filling with the colour already there does nothing', () => {
    const img = boxed()
    img.data.set([255, 0, 0, 255], (4 * 10 + 4) * 4)
    expect(fillShape(img, 450, 450, [255, 0, 0], small)).toBeNull()
  })

  /**
   * A box (board 200 to 800, lines 20 wide) with a 4-unit gap in its top
   * line, drawn at the fill grid's size: closed to the eye, but a cell of
   * paper shows through.
   */
  function leaky(n = 500) {
    const data = new Uint8ClampedArray(n * n * 4)
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const bx = ((x + 0.5) / n) * 1000
        const by = ((y + 0.5) / n) * 1000
        const inBand = (v: number) => (v >= 200 && v < 220) || (v >= 780 && v < 800)
        const within = (v: number) => v >= 200 && v < 800
        const wall = (inBand(bx) && within(by)) || (inBand(by) && within(bx))
        const gap = by < 220 && bx >= 498 && bx < 502
        if (wall && !gap) data.set([139, 90, 60, 255], (y * n + x) * 4)
      }
    }
    return { data, width: n, height: n }
  }
  const cell = (shape: Uint8Array | null, bx: number, by: number) => shape?.[Math.floor(by / 2) * 500 + Math.floor(bx / 2)]

  test('a tiny gap in the outline doesn’t let the fill out', () => {
    const shape = fillShape(leaky(), 500, 500, [255, 0, 0])
    expect(cell(shape, 500, 500)).toBe(1)
    // It still reaches right up to the lines.
    expect(cell(shape, 225, 500)).toBe(1)
    expect(cell(shape, 50, 50)).toBe(0)
    expect(cell(shape, 500, 150)).toBe(0)
  })

  test('without gap closing, that gap floods the page', () => {
    const shape = fillShape(leaky(), 500, 500, [255, 0, 0], { gap: 0 })
    expect(cell(shape, 50, 50)).toBe(1)
  })

  test('a tap in a spot narrower than the gap still pours', () => {
    // A 6-unit-wide slot between two thick lines.
    const n = 500
    const data = new Uint8ClampedArray(n * n * 4)
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (x < 248 || x >= 251) data.set([0, 0, 0, 255], (y * n + x) * 4)
    const shape = fillShape({ data, width: n, height: n }, 499, 500, [255, 0, 0])
    expect(cell(shape, 499, 500)).toBe(1)
    expect(cell(shape, 499, 900)).toBe(1)
  })
})

describe('the drawing in progress', () => {
  test('is kept on the phone for its round', () => {
    saveDraft('round-1', [line(3)])
    expect(loadDraft('round-1')).toEqual([line(3)])
    expect(loadDraft('round-2')).toEqual([])
  })

  test('a new round’s draft replaces the old one, and sending clears it', () => {
    saveDraft('round-1', [line(3)])
    saveDraft('round-2', [line(4)])
    expect(loadDraft('round-1')).toEqual([])
    clearDraft()
    expect(loadDraft('round-2')).toEqual([])
  })

  test('a broken draft is ignored', () => {
    window.localStorage.setItem('nest.doodle.draft', '{oops')
    expect(loadDraft('round-1')).toEqual([])
  })
})
