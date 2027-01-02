import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { HoldButton } from '../components/HoldButton'
import { coinText } from '../lib/coins'
import { useReady } from '../lib/nest-context'
import { useToast } from '../lib/toast-context'
import type { RoomResetCounts } from './living'

const KINDS = {
  room: { button: 'Empty the room', title: 'Empty the living room?' },
  all: { button: 'Start over', title: 'Start the living room over?' },
}
type Kind = keyof typeof KINDS

/** In Run the nest: giving everything back, or starting over with the first coins. */
export function RoomAdmin() {
  const [kind, setKind] = useState<Kind | null>(null)
  return (
    <section className="panel" aria-labelledby="admin-room">
      <h2 className="panel__label" id="admin-room">
        Living room
      </h2>
      <p className="screen__lead">Give everything back to the magpie, or also start with a new coin jar.</p>
      <div className="games-reset__buttons">
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <button key={k} type="button" className="button button--soft squish" onClick={() => setKind(k)}>
            {KINDS[k].button}
          </button>
        ))}
      </div>
      {kind && <ResetSheet kind={kind} onClose={() => setKind(null)} />}
    </section>
  )
}

const thingsText = (n: number) => (n === 1 ? '1 thing' : `${n} things`)

/** What exactly goes, then hold to confirm. */
function ResetSheet({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const { api } = useReady()
  const toast = useToast()
  const [counts, setCounts] = useState<RoomResetCounts | null>(null)
  const [failed, setFailed] = useState(false)
  const { title, button } = KINDS[kind]

  useEffect(() => {
    let alive = true
    api.roomResetPreview().then(
      (c) => alive && setCounts(c),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const reset = async () => {
    try {
      await api.roomReset(kind === 'all')
      toast(kind === 'all' ? 'A fresh start: 2,000 coins and an empty room.' : 'The room is as it was at first.')
      onClose()
    } catch {
      toast("The reset didn't go through. Nothing changed.")
    }
  }

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet rise" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <h2 className="screen__title">{title}</h2>
        {!counts ? (
          <p className="screen__lead">{failed ? "We couldn't check what's there. Try again in a moment." : 'Counting…'}</p>
        ) : (
          <>
            <p className="games-reset__warning">
              {kind === 'all' ? (
                <>
                  The <strong>{thingsText(counts.things)}</strong> you bought go, and the jar goes from{' '}
                  <strong>{coinText(counts.coins)}</strong> to 2,000 coins. Who earned what starts from zero. It can't be undone.
                </>
              ) : (
                <>
                  The <strong>{thingsText(counts.things)}</strong> you bought go back for <strong>{coinText(counts.paid)} coins</strong>, and
                  the rest goes back to its first place and colours. It can't be undone.
                </>
              )}
            </p>
            <HoldButton holding="Keep holding…" onDone={() => void reset()}>
              Hold to {button.toLowerCase()}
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
