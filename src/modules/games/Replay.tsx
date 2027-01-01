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

// Pictures waiting to be painted, a few per screen refresh, so scrolling and
// tapping stay smooth while a page of thumbnails fills in.
const waiting: (() => unknown)[] = []
let painting = false

function soon(job: () => unknown) {
  waiting.push(job)
  if (painting) return
  if (typeof requestAnimationFrame === 'undefined') {
    while (waiting.length) waiting.shift()!()
    return
  }
  painting = true
  const run = () => {
    const start = performance.now()
    while (waiting.length && performance.now() - start < 12) waiting.shift()!()
    if (waiting.length) requestAnimationFrame(run)
    else painting = false
  }
  requestAnimationFrame(run)
}

/**
 * A drawing shown whole, without the time-lapse: for the Sketchbook's pages.
 * It's only painted once it scrolls near the screen, so a Sketchbook full of
 * drawings opens at once instead of painting every page first.
 */
export function Still({ strokes, label }: { strokes: Stroke[]; label: string }) {
  const { wrapRef, canvasRef, draw } = usePaper({ keep: false })
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  useEffect(() => {
    const wrap = wrapRef.current
    if (near || !wrap) return
    const watcher = new IntersectionObserver((seen) => {
      if (seen.some((e) => e.isIntersecting)) setNear(true)
    }, { rootMargin: '300px 0px' })
    watcher.observe(wrap)
    return () => watcher.disconnect()
  }, [near, wrapRef])
  useEffect(() => {
    if (!near) return
    let alive = true
    soon(() => alive && draw(strokes))
    return () => {
      alive = false
    }
  }, [near, strokes, draw])
  return (
    <div className="paper paper--small" ref={wrapRef}>
      <canvas ref={canvasRef} className="paper__canvas" role="img" aria-label={label} />
    </div>
  )
}
