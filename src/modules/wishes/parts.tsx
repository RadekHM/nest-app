// Small pieces shared by the Wishes screen and its sheet.
import { useState, type ReactNode } from 'react'
import type { ListItem } from '../../lib/live-list'
import type { Love } from '../../lib/wishes'

export function Hearts({ love, size = 14, pop = false }: { love: Love; size?: number; pop?: boolean }) {
  return (
    <span className={`hearts${pop ? ' hearts--pop' : ''}`} aria-hidden="true">
      {[1, 2, 3].map((n) => (
        <svg key={n} width={size} height={size} viewBox="0 0 24 24" className={n <= love ? 'hearts__on' : 'hearts__off'}>
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />
        </svg>
      ))}
    </span>
  )
}

/** The shop's picture, or a little gift box when there isn't one. */
export function Picture({ wish, size = 52, icon }: { wish: Pick<ListItem, 'image_url'>; size?: number; icon?: ReactNode }) {
  const [broken, setBroken] = useState(false)
  if (wish.image_url && !broken) {
    return (
      <img
        className="wish-picture"
        src={wish.image_url}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setBroken(true)}
      />
    )
  }
  return (
    <span className="wish-picture wish-picture--none" style={{ width: size, height: size }} aria-hidden="true">
      {icon ?? <GiftIcon />}
    </span>
  )
}

/** A round chip that's on or off, like a currency or a priority. */
export function Choice({ on, onClick, children }: { on: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`wish-chip squish${on ? ' wish-chip--on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

export function LockIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" aria-hidden="true">
      <rect x="5" y="11" width="14" height="10" rx="3" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

export function LinkIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </svg>
  )
}

export function GiftIcon({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="10" width="16" height="10" rx="2" />
      <path d="M3 7h18v3H3zM12 7v13M12 7c-2-4-6-3-5 0M12 7c2-4 6-3 5 0" />
    </svg>
  )
}

export function PlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

/** A parcel box, for Temu. */
export function ParcelIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 8 12 4l8.5 4v8.5L12 20.5 3.5 16.5Z" />
      <path d="M3.5 8 12 12l8.5-4M12 12v8.5M7.8 6l8.4 4" />
    </svg>
  )
}
