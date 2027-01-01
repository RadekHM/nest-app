import { useCallback, useEffect, useRef } from 'react'
import { paint, paintStroke, type Stroke } from '../../lib/doodle'

/**
 * A square canvas that fills its wrapper and stays sharp on high-resolution
 * screens. `draw` paints strokes on it, and the last drawing is painted again
 * whenever the wrapper changes size (turning the phone, for example).
 *
 * Painting every stroke again each time made a busy drawing lag behind the
 * finger, and a bucket fill is slow to pour, so all strokes but the last are
 * kept as a ready picture. When the next drawing only adds to it (a finished
 * stroke, the replay moving on, the stroke under the finger growing), just
 * the new strokes are painted onto that picture, and the last one on top.
 * With `keep` off (a still picture), it just paints.
 */
export function usePaper({ keep = true }: { keep?: boolean } = {}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const last = useRef<Stroke[]>([])
  // The ready picture, and the strokes it shows.
  const kept = useRef<HTMLCanvasElement | null>(null)
  const keptStrokes = useRef<Stroke[] | null>(null)

  const draw = useCallback((strokes: Stroke[]) => {
    last.current = strokes
    const canvas = canvasRef.current
    // No canvas support (the test browser): nothing to paint, the rest works.
    const ctx = canvas?.getContext?.('2d')
    if (!canvas || !ctx) return
    const size = canvas.width
    if (!keep) {
      // A still picture: no ready copy to keep, which saves memory when
      // there are dozens on the screen.
      paint(ctx, strokes, size)
      return
    }
    const copy = (kept.current ??= document.createElement('canvas'))
    const copyCtx = copy.getContext('2d')
    if (!copyCtx) {
      paint(ctx, strokes, size)
      return
    }
    const base = strokes.slice(0, -1)
    const had = keptStrokes.current
    if (had && copy.width === size && had.length <= base.length && had.every((s, i) => s === base[i])) {
      for (let i = had.length; i < base.length; i++) paintStroke(copyCtx, base[i], size, base[i].b === 'fill' ? base.slice(0, i) : undefined)
    } else {
      copy.width = size
      copy.height = size
      paint(copyCtx, base, size)
    }
    copyCtx.globalCompositeOperation = 'source-over'
    keptStrokes.current = base
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
    ctx.clearRect(0, 0, size, size)
    ctx.drawImage(copy, 0, 0)
    if (strokes.length) paintStroke(ctx, strokes[strokes.length - 1], size, base)
    ctx.globalCompositeOperation = 'source-over'
    ctx.globalAlpha = 1
  }, [keep])

  /** The finished strokes with the stroke under the finger on top. */
  const drawLive = useCallback(
    (stroke: Stroke) => {
      const done = last.current
      draw([...done, stroke])
      last.current = done
    },
    [draw],
  )

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const fit = () => {
      const size = Math.round(wrap.clientWidth * Math.min(window.devicePixelRatio || 1, 3))
      if (size > 0 && canvas.width !== size) {
        canvas.width = size
        canvas.height = size
        draw(last.current)
      }
    }
    fit()
    if (typeof ResizeObserver === 'undefined') return
    const watcher = new ResizeObserver(fit)
    watcher.observe(wrap)
    return () => watcher.disconnect()
  }, [draw])

  return { wrapRef, canvasRef, draw, drawLive }
}
