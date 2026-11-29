import { useEffect, useState } from 'react'
import { REPLAY_MS, replayAt, type Stroke } from '../../lib/doodle'
import { usePaper } from './usePaper'
import './Games.css'

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
/** Whether the replay is animated, or the finished drawing just appears. */
const animates = () => !reduceMotion() && typeof requestAnimationFrame !== 'undefined'

/**
 * A sent drawing, replayed stroke by stroke as a 5 second time-lapse, the
 * way it was drawn. "Watch again" plays it once more. With reduced motion
 * switched on, the finished drawing just appears.
 */
export function Replay({ strokes, label = 'The drawing' }: { strokes: Stroke[]; label?: string }) {
  const { wrapRef, canvasRef, draw } = usePaper()
  const [run, setRun] = useState(0)
  const [playing, setPlaying] = useState(animates)

  useEffect(() => {
    if (!animates()) {
      draw(strokes)
      return
    }
    let frame = 0
    let start: number | undefined
    const step = (now: number) => {
      start ??= now
      const progress = (now - start) / REPLAY_MS
      draw(replayAt(strokes, progress))
      if (progress < 1) frame = requestAnimationFrame(step)
      else setPlaying(false)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [strokes, run, draw])

  return (
    <div className="replay">
      <div className="paper" ref={wrapRef}>
        <canvas ref={canvasRef} className="paper__canvas" role="img" aria-label={label} />
      </div>
      <button
        type="button"
        className="button button--soft squish replay__again"
        disabled={playing}
        onClick={() => {
          setPlaying(animates())
          setRun((n) => n + 1)
        }}
      >
        Watch again
      </button>
    </div>
  )
}

/** A drawing shown whole, without the time-lapse: for the Sketchbook's pages. */
export function Still({ strokes, label }: { strokes: Stroke[]; label: string }) {
  const { wrapRef, canvasRef, draw } = usePaper()
  useEffect(() => draw(strokes), [strokes, draw])
  return (
    <div className="paper paper--small" ref={wrapRef}>
      <canvas ref={canvasRef} className="paper__canvas" role="img" aria-label={label} />
    </div>
  )
}
