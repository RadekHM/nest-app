import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import './HatchingChick.css'

const SHOW_MS = 1800

/**
 * The "all done" moment: an egg wobbles, cracks and a chick peeps out.
 * Tap anywhere to skip. `onDone` runs when it's over.
 */
export function HatchingChick({ message = 'All done!', onDone }: { message?: string; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, SHOW_MS)
    return () => window.clearTimeout(timer)
  }, [onDone])

  // In a portal: the screens' entry animation leaves a transform behind, and
  // inside that a fixed overlay sticks to the page instead of the screen, so on
  // a long page it hatched out of sight at the bottom.
  return createPortal(
    <div className="hatch" role="status" onClick={onDone}>
      <svg className="hatch__art" width="160" height="160" viewBox="0 0 160 160" aria-hidden="true">
        <ellipse cx="80" cy="150" rx="46" ry="6" fill="rgba(35, 48, 42, 0.12)" />
        <g className="hatch__egg">
          <g className="hatch__chick">
            <circle cx="80" cy="84" r="22" fill="#f6c945" />
            <path d="M76 63c1-5 5-7 8-5" fill="none" stroke="#e0a92a" strokeWidth="3" strokeLinecap="round" />
            <circle cx="72" cy="80" r="2.6" fill="#23302a" />
            <circle cx="88" cy="80" r="2.6" fill="#23302a" />
            <path d="M75 87h10l-5 6Z" fill="#e8873a" />
          </g>
          <path
            d="M42 95 L52 88 L62 96 L72 88 L82 96 L92 88 L102 96 L112 88 L118 95 A38 48 0 1 1 42 95 Z"
            fill="#fbefd9"
            stroke="#c9a46a"
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <path
            className="hatch__top"
            d="M42 95 L52 88 L62 96 L72 88 L82 96 L92 88 L102 96 L112 88 L118 95 A38 48 0 0 0 42 95 Z"
            fill="#fbefd9"
            stroke="#c9a46a"
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </g>
      </svg>
      <p className="hatch__bubble">{message}</p>
    </div>,
    document.body,
  )
}
