import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  BRUSHES,
  ERASER,
  PALETTE,
  addPoint,
  addStroke,
  canUndo,
  clearBoard,
  loadDraft,
  saveDraft,
  steady,
  toBoard,
  undo,
  type Board,
  type Stroke,
} from '../../lib/doodle'
import { usePaper } from './usePaper'
import './Games.css'

/**
 * The drawing board: draw with a finger, pick a colour and a brush, rub out,
 * undo and clear. Only the first finger draws, so resting a palm or a second
 * finger doesn't scribble. The drawing is kept on the phone after every
 * stroke until it's sent, and comes back if the app is closed.
 */
export function DrawPad({ roundId, onChange }: { roundId: string; onChange: (strokes: Stroke[]) => void }) {
  const [board, setBoard] = useState<Board>(() => ({ strokes: loadDraft(roundId), history: [] }))
  const [colour, setColour] = useState(PALETTE[0].hex)
  const [brush, setBrush] = useState(BRUSHES[1].width)
  const [erasing, setErasing] = useState(false)
  // The stroke under the finger, and where the finger really is (the stroke
  // trails it a little to keep the line steady).
  const live = useRef<{ pointer: number; stroke: Stroke; at: [number, number] } | null>(null)
  const frame = useRef(0)
  const { wrapRef, canvasRef, draw, drawLive } = usePaper()
  // The parent's callback, kept in a ref so a new function on every render
  // doesn't count as a change to the drawing.
  const changed = useRef(onChange)
  useEffect(() => {
    changed.current = onChange
  })

  // Paint the live stroke once per screen refresh, however many points arrive.
  function showLive() {
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      if (live.current) drawLive(live.current.stroke)
    })
  }

  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  useEffect(() => {
    draw(board.strokes)
    saveDraft(roundId, board.strokes)
    changed.current(board.strokes)
  }, [board, roundId, draw])

  const point = (e: ReactPointerEvent<HTMLCanvasElement>) =>
    toBoard(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())

  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (live.current || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const [x, y] = point(e)
    const stroke = { c: erasing ? ERASER : colour, w: erasing ? brush * 2 : brush, p: [x, y] }
    live.current = { pointer: e.pointerId, stroke, at: [x, y] }
    showLive()
  }

  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    const now = live.current
    if (!now || now.pointer !== e.pointerId) return
    // A fast finger sends several points per frame; take them all so quick
    // curves stay round.
    const events = e.nativeEvent.getCoalescedEvents?.() ?? []
    const rect = e.currentTarget.getBoundingClientRect()
    let stroke = now.stroke
    let at = now.at
    for (const ev of events.length ? events : [e]) {
      at = toBoard(ev.clientX, ev.clientY, rect)
      stroke = addPoint(stroke, ...steady(stroke, at[0], at[1]))
    }
    live.current = { ...now, stroke, at }
    if (stroke !== now.stroke) showLive()
  }

  function up(e: ReactPointerEvent<HTMLCanvasElement>) {
    const now = live.current
    if (!now || now.pointer !== e.pointerId) return
    live.current = null
    cancelAnimationFrame(frame.current)
    frame.current = 0
    // The line ends where the finger lifted.
    const stroke = addPoint(now.stroke, now.at[0], now.at[1])
    setBoard((b) => addStroke(b, stroke))
  }

  const empty = board.strokes.length === 0

  return (
    <div className="drawpad">
      <div className="paper" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          className="paper__canvas"
          aria-label="Drawing board"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        {empty && <p className="paper__hint">Draw here</p>}
      </div>

      <div className="drawpad__colours" role="radiogroup" aria-label="Colour">
        {PALETTE.map((p) => (
          <button
            key={p.hex}
            type="button"
            role="radio"
            aria-checked={!erasing && colour === p.hex}
            aria-label={p.name}
            className="drawpad__colour squish"
            style={{ background: p.hex }}
            onClick={() => {
              setColour(p.hex)
              setErasing(false)
            }}
          />
        ))}
      </div>

      <div className="drawpad__tools">
        <div className="drawpad__brushes" role="radiogroup" aria-label="Brush">
          {BRUSHES.map((b) => (
            <button
              key={b.width}
              type="button"
              role="radio"
              aria-checked={brush === b.width}
              aria-label={b.name}
              className="drawpad__tool squish"
              onClick={() => setBrush(b.width)}
            >
              <span className="drawpad__dot" style={{ width: 4 + b.width / 2, height: 4 + b.width / 2 }} />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="drawpad__tool squish"
          aria-pressed={erasing}
          aria-label="Eraser"
          onClick={() => setErasing((on) => !on)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m7 21-4-4a2 2 0 0 1 0-2.8L13.2 4a2 2 0 0 1 2.8 0l4 4a2 2 0 0 1 0 2.8L11 20" />
            <path d="M7 21h13M9 11l6 6" />
          </svg>
        </button>
        <button
          type="button"
          className="drawpad__tool squish"
          aria-label="Undo"
          disabled={!canUndo(board)}
          onClick={() => setBoard(undo)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
        <button
          type="button"
          className="drawpad__tool squish"
          aria-label="Clear"
          disabled={empty}
          onClick={() => setBoard(clearBoard)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
          </svg>
        </button>
      </div>
    </div>
  )
}
