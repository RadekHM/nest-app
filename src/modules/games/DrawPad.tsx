import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  BRUSHES,
  ERASER,
  KINDS,
  PALETTE,
  addPoint,
  addStroke,
  canUndo,
  clearBoard,
  loadDraft,
  newStroke,
  saveDraft,
  steady,
  toBoard,
  undo,
  type Board,
  type BrushKind,
  type Stroke,
} from '../../lib/doodle'
import { usePaper } from './usePaper'
import './Games.css'

/**
 * The drawing board: draw with a finger, pick a colour, a brush (pen, marker,
 * crayon, spray) and a size, pour paint with the bucket, rub out, undo and
 * clear. Only the first finger draws, so resting a palm or a second
 * finger doesn't scribble. The drawing is kept on the phone after every
 * stroke until it's sent, and comes back if the app is closed.
 */
export function DrawPad({ roundId, onChange }: { roundId: string; onChange: (strokes: Stroke[]) => void }) {
  const [board, setBoard] = useState<Board>(() => ({ strokes: loadDraft(roundId), history: [] }))
  const [colour, setColour] = useState(PALETTE[0].hex)
  const [brush, setBrush] = useState(BRUSHES[1].width)
  const [kind, setKind] = useState<BrushKind>('pen')
  const [erasing, setErasing] = useState(false)
  const filling = kind === 'fill' && !erasing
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
    const [x, y] = point(e)
    if (filling) {
      // The bucket pours where you tap: no line to follow.
      setBoard((b) => addStroke(b, newStroke(colour, 1, [x, y], 'fill')))
      return
    }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const stroke = erasing ? newStroke(ERASER, brush * 2, [x, y]) : newStroke(colour, brush, [x, y], kind)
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
        <div className="drawpad__group" role="radiogroup" aria-label="Brush">
          {[...KINDS, { kind: 'fill' as const, name: 'Fill bucket' }].map((k) => (
            <button
              key={k.kind}
              type="button"
              role="radio"
              aria-checked={!erasing && kind === k.kind}
              aria-label={k.name}
              className="drawpad__tool squish"
              onClick={() => {
                setKind(k.kind)
                setErasing(false)
              }}
            >
              <BrushIcon kind={k.kind} colour={colour} />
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
      </div>

      <div className="drawpad__tools">
        <div className="drawpad__group drawpad__brushes" role="radiogroup" aria-label="Size">
          {BRUSHES.map((b) => (
            <button
              key={b.width}
              type="button"
              role="radio"
              aria-checked={brush === b.width}
              aria-label={b.name}
              className="drawpad__tool squish"
              disabled={filling}
              onClick={() => setBrush(b.width)}
            >
              <span className="drawpad__dot" style={{ width: 4 + b.width / 2, height: 4 + b.width / 2 }} />
            </button>
          ))}
        </div>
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

/** A little picture of each brush, tipped with the colour in hand. */
function BrushIcon({ kind, colour }: { kind: BrushKind; colour: string }) {
  const common = {
    width: 24,
    height: 24,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
  }
  const tip = { fill: colour, stroke: 'currentColor', strokeWidth: 1.5 }
  switch (kind) {
    case 'pen':
      return (
        <svg {...common}>
          <path d="M16 3.5a2.1 2.1 0 0 1 3 3L8 17.5l-4 1 1-4Z" />
          <path d="m5 14.5 3 3-4 1Z" {...tip} />
        </svg>
      )
    case 'marker':
      return (
        <svg {...common}>
          <path d="m13 3 5 5-7 7-5-5Z" />
          <path d="m6 10 5 5-3 1-3-3Z" {...tip} />
          <path d="M4 21h16" stroke={colour} strokeWidth="4" opacity="0.5" />
        </svg>
      )
    case 'crayon':
      return (
        <svg {...common}>
          <path d="m19 3 2 2-11 11-3-3Z" />
          <path d="m7 13 3 3-6 3 1-2Z" {...tip} />
          <path d="m15 6 3 3" />
        </svg>
      )
    case 'spray':
      return (
        <svg {...common}>
          <rect x="9" y="9" width="8" height="12" rx="2" />
          <path d="M11 9V6h4v3" />
          <g fill={colour} stroke="none">
            <circle cx="5" cy="4" r="1.3" />
            <circle cx="3" cy="7" r="1.3" />
            <circle cx="6" cy="8" r="1.1" />
            <circle cx="8" cy="3" r="1.1" />
          </g>
        </svg>
      )
    case 'fill':
      return (
        <svg {...common}>
          <path d="m11 3 8 8-7 7a2 2 0 0 1-2.8 0L4 12.8a2 2 0 0 1 0-2.8Z" />
          <path d="M4.5 11.5h13" />
          <path d="M20 15s2 2.4 2 3.8a2 2 0 0 1-4 0c0-1.4 2-3.8 2-3.8Z" {...tip} />
        </svg>
      )
  }
}
