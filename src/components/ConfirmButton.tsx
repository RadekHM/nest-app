import { useEffect, useRef, useState, type ReactNode } from 'react'

/**
 * For actions worth a second thought: the first tap asks "Sure?", a second
 * tap within a few seconds does it. No pop-up dialogs.
 */
export function ConfirmButton({
  children,
  confirm = 'Tap again to confirm',
  onConfirm,
  className = 'button button--soft',
  disabled,
}: {
  children: ReactNode
  confirm?: string
  onConfirm: () => void
  className?: string
  disabled?: boolean
}) {
  const [armed, setArmed] = useState(false)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <button
      type="button"
      className={`${className} squish${armed ? ' confirm-armed' : ''}`}
      disabled={disabled}
      onClick={() => {
        window.clearTimeout(timer.current)
        if (armed) {
          setArmed(false)
          onConfirm()
        } else {
          setArmed(true)
          timer.current = window.setTimeout(() => setArmed(false), 3500)
        }
      }}
    >
      {armed ? confirm : children}
    </button>
  )
}
