import { useCallback, useEffect, useRef } from 'react'
import { paint, type Stroke } from '../../lib/doodle'

/**
 * A square canvas that fills its wrapper and stays sharp on high-resolution
 * screens. `draw` paints strokes on it, and the last drawing is painted again
 * whenever the wrapper changes size (turning the phone, for example).
 */
export function usePaper() {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const last = useRef<Stroke[]>([])

  const draw = useCallback((strokes: Stroke[]) => {
    last.current = strokes
    const canvas = canvasRef.current
    // No canvas support (the test browser): nothing to paint, the rest works.
    const ctx = canvas?.getContext?.('2d')
    if (!canvas || !ctx) return
    paint(ctx, strokes, canvas.width)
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

  return { wrapRef, canvasRef, draw }
}
