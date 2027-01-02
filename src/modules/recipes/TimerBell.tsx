import { stopTimer, useTimers } from './timers'
import './TimerBell.css'

/**
 * A kitchen timer that went off while you were on another screen. It stays
 * until it's tapped away, because the chime is easy to miss.
 */
export function TimerBell() {
  const done = useTimers().filter((t) => t.rang)
  if (!done.length) return null
  return (
    <ul className="timer-bell" role="alert" aria-label="Timers that are done">
      {done.map((t) => (
        <li key={t.id} className="timer-bell__note pop-in">
          <svg className="timer-bell__icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z" />
            <path d="M10.5 21h3M12 3v2" />
          </svg>
          <span>
            <strong>Time's up!</strong> {[t.recipe, t.label.toLowerCase()].filter(Boolean).join(', ')}
          </span>
          <button type="button" className="timer-bell__ok squish" onClick={() => stopTimer(t.id)}>
            Got it
          </button>
        </li>
      ))}
    </ul>
  )
}
