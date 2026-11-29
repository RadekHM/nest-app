import { useCallback, useEffect, useRef } from 'react'
import { paint, paintStroke, type Stroke } from '../../lib/doodle'

/**
 * A square canvas that fills its wrapper and stays sharp on high-resolution
 * screens. `draw` paints strokes on it, and the last drawing is painted again
 * whenever the wrapper changes size (turning the phone, for example).
 *
 * `drawLive` is for the stroke under the finger. Painting every stroke again
 * on each finger move made a busy drawing lag behind the finger, so the
 * finished strokes are kept as a ready picture and only the live stroke is
 * painted on top of it.
 */
export function usePaper() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const last = useRef<Stroke[]>([])
  const kept = useRef<HTMLCanvasElement | null>(null)
  const keptIsOld = useRef(true)

  const draw = useCallback((strokes: Stroke[]) => {
    last.current = strokes
    const canvas = canvasRef.current
    // No canvas support (the test browser): nothing to paint, the rest works.
    const ctx = canvas?.getContext?.('2d')
    if (!canvas || !ctx) return
    paint(ctx, strokes, canvas.width)
    keptIsOld.current = true
  }, [])

  const drawLive = useCallback((stroke: Stroke) => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext?.('2d')
    if (!canvas || !ctx) return
    const copy = (kept.current ??= document.createElement('canvas'))
    if (keptIsOld.current || copy.width !== canvas.width) {
      // The canvas shows just the finished strokes right now: keep a copy.
      copy.width = canvas.width
      copy.height = canvas.height
      const copyCtx = copy.getContext('2d')
      if (!copyCtx) return paint(ctx, [...last.current, stroke], canvas.width)
      copyCtx.drawImage(canvas, 0, 0)
      keptIsOld.current = false
    }
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(copy, 0, 0)
    paintStroke(ctx, stroke, canvas.width)
    ctx.globalCompositeOperation = 'source-over'
  }, [])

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
