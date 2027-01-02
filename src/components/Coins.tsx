import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Profile } from '../lib/api'
import { coinText, waysToEarn, type CoinJar } from '../lib/coins'
import { enabledModules } from '../lib/modules'
import { useReady } from '../lib/nest-context'
import { BirdAvatar } from './birds'
import './Coins.css'

/** A gold coin with an egg on it. */
export function CoinIcon({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="#e0a52c" />
      <circle cx="12" cy="12" r="8.6" fill="#f7cf63" />
      <ellipse cx="12" cy="12.3" rx="3.3" ry="4.5" fill="#e0a52c" />
    </svg>
  )
}

/** "+10" hopping up when coins land in the jar. Shown on every screen. */
export function CoinPop({ coins }: { coins: number }) {
  return (
    <p className="coin-pop" role="status">
      <CoinIcon size={24} />
      <span aria-hidden="true">+{coins}</span>
      <span className="visually-hidden">{coins === 1 ? '1 coin' : `${coins} coins`} for the jar</span>
    </p>
  )
}

/** How many coins we have. Tap it to see who filled the jar and how to earn more. */
export function CoinPurse({ jar, members }: { jar: CoinJar; members: Profile[] }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        className="coin-purse squish"
        onClick={() => setOpen(true)}
        aria-label={`Our coins: ${coinText(jar.coins)}`}
      >
        {/* A new key replays the little bump when the number changes. */}
        <span key={jar.coins} className="coin-purse__in">
          <CoinIcon size={24} />
          {coinText(jar.coins)}
        </span>
      </button>
      {open && <CoinSheet jar={jar} members={members} onClose={() => setOpen(false)} />}
    </>
  )
}

function CoinSheet({ jar, members, onClose }: { jar: CoinJar; members: Profile[]; onClose: () => void }) {
  const { data } = useReady()
  const ways = waysToEarn(
    jar,
    enabledModules(data.modules).map((m) => m.key),
  )
  const earned = (person: string | null) => jar.people.find((p) => p.person === person)
  const together = earned(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // In a portal: Home's entry animation would keep a fixed sheet inside the page.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet rise" role="dialog" aria-modal="true" aria-label="Our coin jar" onClick={(e) => e.stopPropagation()}>
        <div className="coin-sheet__top">
          <CoinIcon size={56} />
          <div>
            <h2 className="coin-sheet__sum">{coinText(jar.coins)} coins</h2>
            <p className="coin-sheet__note">One jar for both of us. Soon we can spend it on our own living room.</p>
          </div>
        </div>

        <section aria-labelledby="coins-week">
          <h3 className="panel__label" id="coins-week">
            This week
          </h3>
          <ul className="coin-list">
            {members
              .filter((m) => !m.disabled)
              .map((m) => (
                <li key={m.id}>
                  <BirdAvatar bird={m.avatar} size={36} decorative />
                  <span>{m.display_name}</span>
                  <Amount coins={earned(m.id)?.week ?? 0} />
                </li>
              ))}
            {together && together.week > 0 && (
              <li>
                <span className="coin-list__both" aria-hidden="true">
                  &amp;
                </span>
                <span>Together</span>
                <Amount coins={together.week} />
              </li>
            )}
          </ul>
        </section>

        {ways.length > 0 && (
          <section aria-labelledby="coins-ways">
            <h3 className="panel__label" id="coins-ways">
              How to earn
            </h3>
            <ul className="coin-list">
              {ways.map((w) => (
                <li key={w.reason}>
                  <span>{w.words}</span>
                  <Amount coins={w.coins} />
                </li>
              ))}
            </ul>
          </section>
        )}

        <button type="button" className="button squish" onClick={onClose}>
          Close
        </button>
      </div>
    </div>,
    document.body,
  )
}

function Amount({ coins }: { coins: number }) {
  return (
    <span className="coin-amount">
      <CoinIcon size={18} />
      {coinText(coins)}
      <span className="visually-hidden">{coins === 1 ? ' coin' : ' coins'}</span>
    </span>
  )
}
