import { act, fireEvent, render, screen } from '@testing-library/react'
import { beforeAll, describe, expect, test, vi } from 'vitest'
import { ERASER, type Stroke } from '../../lib/doodle'
import { DrawPad } from './DrawPad'
import { Replay } from './Replay'

// The test browser can't paint; the board works without it.
beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
})

/** The board drawn at 400 x 400 pixels, top left on the screen. */
function board() {
  const canvas = screen.getByLabelText('Drawing board')
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 400, right: 400, bottom: 400, x: 0, y: 0, toJSON: () => ({}) })
  return canvas
}

function stroke(canvas: HTMLElement, points: [number, number][], pointerId = 1) {
  const [first, ...rest] = points
  fireEvent.pointerDown(canvas, { pointerId, clientX: first[0], clientY: first[1], button: 0, pointerType: 'touch' })
  for (const [x, y] of rest) fireEvent.pointerMove(canvas, { pointerId, clientX: x, clientY: y, pointerType: 'touch' })
  fireEvent.pointerUp(canvas, { pointerId, clientX: rest.at(-1)?.[0], clientY: rest.at(-1)?.[1], pointerType: 'touch' })
}

function setup(roundId = 'r1') {
  const changes: Stroke[][] = []
  const view = render(<DrawPad roundId={roundId} onChange={(s) => changes.push(s)} />)
  return { changes, latest: () => changes[changes.length - 1], view }
}

describe('the drawing board', () => {
  test('a finger stroke becomes a steadied stroke on the 1000 x 1000 board, ending where the finger lifts', () => {
    const { latest } = setup()
    stroke(board(), [
      [40, 40],
      [200, 200],
      [360, 40],
    ])
    // Each point goes half way from the last one towards the finger.
    expect(latest()).toEqual([{ c: '#23302a', w: 14, p: [100, 100, 300, 300, 600, 200, 900, 100] }])
  })

  test('colour and brush are used for the next stroke', () => {
    const { latest } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Red' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Thick' }))
    stroke(board(), [
      [0, 0],
      [100, 100],
    ])
    expect(latest()[0]).toMatchObject({ c: '#d64545', w: 32 })
    expect(screen.getByRole('radio', { name: 'Red' })).toHaveAttribute('aria-checked', 'true')
  })

  test('the eraser rubs out with a wider brush', () => {
    const { latest } = setup()
    fireEvent.click(screen.getByRole('button', { name: 'Eraser' }))
    stroke(board(), [
      [0, 0],
      [100, 100],
    ])
    expect(latest()[0]).toMatchObject({ c: ERASER, w: 28 })
  })

  test('each brush is kept with its stroke; the pen is left out', () => {
    const { latest } = setup()
    for (const name of ['Marker', 'Crayon', 'Spray', 'Pen']) {
      fireEvent.click(screen.getByRole('radio', { name }))
      stroke(board(), [
        [0, 0],
        [100, 100],
      ])
    }
    expect(latest().map((s) => s.b)).toEqual(['marker', 'crayon', 'spray', undefined])
  })

  test('the fill bucket pours where you tap, in the chosen colour', () => {
    const { latest } = setup()
    fireEvent.click(screen.getByRole('radio', { name: 'Blue' }))
    fireEvent.click(screen.getByRole('radio', { name: 'Fill bucket' }))
    expect(screen.getByRole('radio', { name: 'Thick' })).toBeDisabled()
    fireEvent.pointerDown(board(), { pointerId: 1, clientX: 200, clientY: 100, button: 0, pointerType: 'touch' })
    fireEvent.pointerUp(board(), { pointerId: 1, clientX: 200, clientY: 100, pointerType: 'touch' })
    expect(latest()).toEqual([{ c: '#3d7cc9', w: 1, p: [500, 250], b: 'fill' }])
    // The eraser still rubs out, whatever brush was picked.
    fireEvent.click(screen.getByRole('button', { name: 'Eraser' }))
    stroke(board(), [
      [0, 0],
      [100, 100],
    ])
    expect(latest()[1]).toEqual({ c: ERASER, w: 28, p: expect.any(Array) })
  })

  test('there are twenty colours', () => {
    setup()
    expect(screen.getAllByRole('radio', { name: /./ }).filter((r) => r.closest('[aria-label="Colour"]'))).toHaveLength(20)
  })

  test('a second finger doesn’t draw while the first is down', () => {
    const { latest } = setup()
    const canvas = board()
    fireEvent.pointerDown(canvas, { pointerId: 1, clientX: 0, clientY: 0, pointerType: 'touch' })
    fireEvent.pointerDown(canvas, { pointerId: 2, clientX: 200, clientY: 200, pointerType: 'touch' })
    fireEvent.pointerMove(canvas, { pointerId: 2, clientX: 300, clientY: 300, pointerType: 'touch' })
    fireEvent.pointerMove(canvas, { pointerId: 1, clientX: 100, clientY: 0, pointerType: 'touch' })
    fireEvent.pointerUp(canvas, { pointerId: 2, pointerType: 'touch' })
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'touch' })
    expect(latest()).toEqual([{ c: '#23302a', w: 14, p: [0, 0, 125, 0, 250, 0] }])
  })

  test('undo and clear', () => {
    const { latest } = setup()
    const undo = screen.getByRole('button', { name: 'Undo' })
    const clear = screen.getByRole('button', { name: 'Clear' })
    expect(undo).toBeDisabled()
    expect(clear).toBeDisabled()
    stroke(board(), [
      [0, 0],
      [100, 0],
    ])
    stroke(board(), [
      [0, 100],
      [100, 100],
    ])
    expect(latest()).toHaveLength(2)
    fireEvent.click(undo)
    expect(latest()).toHaveLength(1)
    fireEvent.click(clear)
    expect(latest()).toHaveLength(0)
    expect(screen.getByText('Draw here')).toBeInTheDocument()
    fireEvent.click(undo)
    expect(latest()).toHaveLength(1)
  })

  test('an unfinished drawing comes back when the app is opened again', () => {
    const first = setup('r7')
    stroke(board(), [
      [0, 0],
      [100, 0],
    ])
    first.view.unmount()
    const again = setup('r7')
    expect(again.latest()).toHaveLength(1)
    again.view.unmount()
    // Another round starts blank.
    expect(setup('r8').latest()).toEqual([])
  })
})

describe('the replay', () => {
  test('plays the drawing over 5 seconds, then can be watched again', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame', 'performance'] })
    try {
      render(<Replay strokes={[{ c: '#23302a', w: 6, p: [0, 0, 500, 500] }]} />)
      const again = screen.getByRole('button', { name: 'Watch again' })
      expect(again).toBeDisabled()
      act(() => {
        vi.advanceTimersByTime(5200)
      })
      expect(again).toBeEnabled()
      fireEvent.click(again)
      expect(again).toBeDisabled()
    } finally {
      vi.useRealTimers()
    }
  })

  test('with reduced motion the drawing simply appears', () => {
    const matchMedia = vi.fn().mockReturnValue({ matches: true })
    vi.stubGlobal('matchMedia', matchMedia)
    try {
      render(<Replay strokes={[{ c: '#23302a', w: 6, p: [0, 0, 500, 500] }]} />)
      expect(screen.getByRole('button', { name: 'Watch again' })).toBeEnabled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
