import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ToastContext, type ToastOptions } from './toast-context'

const PLAIN_MS = 2400
/** Long enough to notice a mistake and reach for Undo. */
const ACTION_MS = 5000

interface Shown extends ToastOptions {
  id: number
  message: string
  ms: number
}

/** Short, friendly notes that float above the bottom bar for a moment. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Shown | null>(null)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const show = useCallback((message: string, options: ToastOptions = {}) => {
    window.clearTimeout(timer.current)
    const ms = options.action ? ACTION_MS : PLAIN_MS
    setToast({ id: Date.now(), message, ms, ...options })
    timer.current = window.setTimeout(() => setToast(null), ms)
  }, [])

  const act = () => {
    window.clearTimeout(timer.current)
    toast?.action?.onClick()
    setToast(null)
  }

  return (
    <ToastContext.Provider value={show}>
      {children}
      {toast && (
        <div
          key={toast.id}
          className={toast.action ? 'toast toast--action' : 'toast'}
          role="status"
          style={{ '--toast-ms': `${toast.ms}ms` } as CSSProperties}
        >
          <span>{toast.message}</span>
          {toast.action && (
            <button type="button" className="toast__action squish" onClick={act}>
              {toast.action.label}
            </button>
          )}
          {toast.action && <span className="toast__timer" aria-hidden="true" />}
        </div>
      )}
    </ToastContext.Provider>
  )
}
