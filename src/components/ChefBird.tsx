import type { Bird } from '../lib/birds'
import { BirdAvatar } from './birds'

/** Someone's bird wearing a little chef's hat, for the recipes they wrote. */
export function ChefBird({ bird, size = 40 }: { bird: Bird; size?: number }) {
  return (
    <span className="chef-bird" style={{ width: size, height: size }} aria-hidden="true">
      <BirdAvatar bird={bird} size={size} decorative />
      <svg className="chef-bird__hat" width={size * 0.7} height={size * 0.55} viewBox="0 0 40 32">
        <path
          d="M10 22c-5 0-8-4-7-8 1-4 6-6 9-4 1-5 6-8 11-7 5 1 7 5 7 8 4-2 9 1 9 5 0 4-3 6-7 6Z"
          fill="#fffdf7"
          stroke="#c9b48a"
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <rect x="10" y="21" width="22" height="8" rx="2" fill="#fffdf7" stroke="#c9b48a" strokeWidth="2" />
      </svg>
    </span>
  )
}

/** Two hearts in a tiny nest: you both love this one. */
export function HeartNest({ size = 28 }: { size?: number }) {
  return (
    <svg className="heart-nest" width={size} height={size} viewBox="0 0 32 32" role="img" aria-label="You both love this">
      <path d="M11 13.5s-4-2.4-4-5.4a2.3 2.3 0 0 1 4-1.5 2.3 2.3 0 0 1 4 1.5c0 3-4 5.4-4 5.4Z" fill="#e0675a" />
      <path d="M21 13.5s-4-2.4-4-5.4a2.3 2.3 0 0 1 4-1.5 2.3 2.3 0 0 1 4 1.5c0 3-4 5.4-4 5.4Z" fill="#e0675a" />
      <path d="M3 15c0 7 6 12 13 12s13-5 13-12Z" fill="#c9a46a" />
      <path d="M5 18c4 2 8 1 11 0s7-2 11 0M7 22c3 1 6 1 9 0s6-1 9 0" stroke="#8b6a3a" strokeWidth="1.5" fill="none" strokeLinecap="round" />
    </svg>
  )
}
