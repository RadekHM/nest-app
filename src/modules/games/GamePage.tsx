import type { ReactNode } from 'react'

/** A page inside Games, with a way back. */
export function GamePage({
  title,
  lead,
  back,
  children,
  className = '',
}: {
  title: string
  lead?: ReactNode
  back: () => void
  children: ReactNode
  className?: string
}) {
  return (
    <main className={`screen rise games ${className}`}>
      <div className="games-head">
        <button type="button" className="games-back squish" onClick={back} aria-label="Back">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <div>
          <h1 className="screen__title">{title}</h1>
          {lead && <p className="screen__lead">{lead}</p>}
        </div>
      </div>
      {children}
    </main>
  )
}
