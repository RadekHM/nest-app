import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { HoldButton } from '../../components/HoldButton'
import { resetSummary, type GameKey, type ResetCounts, type ResetWhich } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import { useToast } from '../../lib/toast-context'
import { ChampAdmin } from './ChampAdmin'
import './Games.css'

const GAMES: { key: GameKey; name: string; blurb: string }[] = [
  { key: 'doodle', name: 'Doodle', blurb: 'Draw and guess, a turn each day' },
  { key: 'champ', name: 'Daily Champ', blurb: 'Guess the champion of the day' },
]

const WHICH: { key: ResetWhich; name: string }[] = [
  { key: 'doodle', name: 'Doodle' },
  { key: 'champ', name: 'Daily Champ' },
  { key: 'all', name: 'both games' },
]

/** In Run the nest: a switch per game, and starting a game over. */
export function GamesAdmin() {
  const { api } = useReady()
  const toast = useToast()
  const [on, setOn] = useState<Record<GameKey, boolean> | null>(null)
  const [resetting, setResetting] = useState<ResetWhich | null>(null)

  useEffect(() => {
    let alive = true
    api.gameSwitches().then(
      (rows) => alive && setOn({ doodle: true, champ: true, ...Object.fromEntries(rows.map((r) => [r.game, r.enabled])) }),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api])

  const flip = (key: GameKey, name: string) => {
    if (!on) return
    const next = !on[key]
    setOn({ ...on, [key]: next })
    api.setGameSwitch(key, next).then(
      () => toast(next ? `${name} is on` : `${name} is off. Its streak waits for it.`),
      () => {
        setOn((o) => (o ? { ...o, [key]: !next } : o))
        toast("That didn't save. Try again in a moment.")
      },
    )
  }

  return (
    <>
    <section className="panel" aria-labelledby="admin-games">
      <h2 className="panel__label" id="admin-games">
        Games
      </h2>
      <ul className="admin-list">
        {GAMES.map((g) => (
          <li key={g.key} className="admin-row">
            <span className="admin-row__text">
              <strong>{g.name}</strong>
              <span>{g.blurb}</span>
            </span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={on?.[g.key] ?? false}
              aria-label={g.name}
              disabled={!on}
              onClick={() => flip(g.key, g.name)}
            />
          </li>
        ))}
      </ul>
      <div className="games-reset">
        <span>Start over, for testing:</span>
        <div className="games-reset__buttons">
          {WHICH.map((w) => (
            <button key={w.key} type="button" className="button button--soft squish" onClick={() => setResetting(w.key)}>
              Reset {w.name}
            </button>
          ))}
        </div>
      </div>
      {resetting && <ResetSheet which={resetting} onClose={() => setResetting(null)} />}
    </section>
    {on?.champ && <ChampAdmin />}
    </>
  )
}

/** The warning before a reset: exactly what goes, then hold to confirm. */
function ResetSheet({ which, onClose }: { which: ResetWhich; onClose: () => void }) {
  const { api } = useReady()
  const toast = useToast()
  const [counts, setCounts] = useState<ResetCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const name = WHICH.find((w) => w.key === which)?.name ?? which

  useEffect(() => {
    let alive = true
    api.gamesResetPreview(which).then(
      (c) => alive && setCounts(c),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api, which])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const reset = async () => {
    try {
      const gone = await api.gamesReset(which)
      toast(`${which === 'all' ? 'Both games start' : `${name} starts`} fresh. Deleted ${resetSummary(gone)}.`)
      onClose()
    } catch {
      toast("The reset didn't go through. Nothing was deleted.")
    }
  }

  // In a portal: the screen's rise animation leaves a transform behind, which
  // would pin a fixed backdrop to the page instead of the phone's screen.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet rise" role="dialog" aria-modal="true" aria-label={`Reset ${name}`} onClick={(e) => e.stopPropagation()}>
        <h2 className="screen__title">Reset {name}?</h2>
        {!counts ? (
          <p className="screen__lead">{failed ? "We couldn't check what's there. Try again in a moment." : 'Counting…'}</p>
        ) : (
          <>
            <p className="games-reset__warning">
              This deletes <strong>{resetSummary(counts)}</strong>
              {which !== 'champ' && ', and the Sketchbook'}. Dashboards start from zero. It can't be undone.
            </p>
            <p className="screen__lead">The word lists, our words and the champion data stay.</p>
            <HoldButton holding="Keep holding to reset…" onDone={() => void reset()}>
              Hold to reset {name}
            </HoldButton>
          </>
        )}
        <button type="button" className="button button--soft squish" onClick={onClose}>
          Keep everything
        </button>
      </div>
    </div>,
    document.body,
  )
}
