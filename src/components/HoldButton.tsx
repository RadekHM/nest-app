import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import './HoldButton.css'

/**
 * For things that can't be undone: press and hold until the bar fills
 * (2 seconds). Letting go early does nothing. With a keyboard, holding
 * Space or Enter works the same way.
 */
export function HoldButton({
  children,
  holding = 'Keep holding…',
  ms = 2000,
  onDone,
  disabled,
}: {
  children: ReactNode
  holding?: string
  ms?: number
  onDone: () => void
  disabled?: boolean
}) {
  const [held, setHeld] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const start = () => {
    if (disabled || held) return
    setHeld(true)
    timer.current = window.setTimeout(() => {
      setHeld(false)
      onDone()
    }, ms)
  }
  const stop = () => {
    window.clearTimeout(timer.current)
    setHeld(false)
  }

  return (
    <button
      type="button"
      className={`button hold-button${held ? ' hold-button--held' : ''}`}
      style={{ '--hold-ms': `${ms}ms` } as CSSProperties}
      disabled={disabled}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => (e.key === ' ' || e.key === 'Enter') && !e.repeat && start()}
      onKeyUp={(e) => (e.key === ' ' || e.key === 'Enter') && stop()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <span className="hold-button__fill" aria-hidden="true" />
      <span className="hold-button__label">{held ? holding : children}</span>
    </button>
  )
}
