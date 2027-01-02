import { useState } from 'react'

// A recipe's photo, or a warm colour block with a little pot when there is
// none (or no signal to fetch it).
const TINTS = ['var(--butter)', 'var(--peach)', 'var(--mint)', 'var(--lilac)', 'var(--sky)']

function tintFor(id: string): string {
  let n = 0
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) >>> 0
  return TINTS[n % TINTS.length]
}

export function RecipePhoto({
  id,
  url,
  preview,
  className,
}: {
  id: string
  url?: string | null
  /** A photo still uploading, shown straight from the phone. */
  preview?: string | null
  className?: string
}) {
  const [failed, setFailed] = useState({ src: '', times: 0 })
  const src = preview ?? url
  const times = failed.src === src ? failed.times : 0
  return (
    <div className={`recipe-photo ${className ?? ''}`} style={{ background: tintFor(id) }}>
      {src && times < 2 ? (
        // crossOrigin lets the service worker see that a photo arrived whole,
        // so it can keep it. If that's what goes wrong, try once without.
        <img
          key={times}
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          crossOrigin={times ? undefined : 'anonymous'}
          onError={() => setFailed({ src, times: times + 1 })}
        />
      ) : (
        <svg className="recipe-photo__pot" width="56" height="56" viewBox="0 0 48 48" aria-hidden="true">
          <path d="M18 12c0-3 3-3 3-6M24 12c0-3 3-3 3-6M30 12c0-3 3-3 3-6" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" />
          <path d="M8 20h32v12a8 8 0 0 1-8 8H16a8 8 0 0 1-8-8Z" fill="currentColor" opacity="0.85" />
          <rect x="5" y="17" width="38" height="5" rx="2.5" fill="currentColor" />
          <path d="M3 24h5M40 24h5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      )}
    </div>
  )
}
