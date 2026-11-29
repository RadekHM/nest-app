import { useEffect, useState } from 'react'
import { BirdAvatar } from '../../components/birds'
import { LEVEL_NAMES, dayName, points, type SketchbookPage } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { GamePage } from './GamePage'
import { gamesRoute } from './nav'
import { Replay, Still } from './Replay'

const RESULT: Record<SketchbookPage['state'], string> = { won: 'Guessed', lost: 'Not guessed', missed: 'Ran out of day' }

/** Every drawing we've sent, newest first. Tap one to watch it again. */
export function Sketchbook({ pageId, go }: { pageId?: string; go: (to: Route) => void }) {
  const { api, data } = useReady()
  const [pages, setPages] = useState<SketchbookPage[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    api.sketchbook().then(
      (p) => alive && setPages(p),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api])

  const byId = new Map(data.members.map((m) => [m.id, m]))
  const open = pageId ? pages?.find((p) => p.round_id === pageId) : undefined

  if (pageId && open) {
    const artist = open.drawer ? byId.get(open.drawer) : undefined
    return (
      <GamePage title={open.word ? open.word[0].toUpperCase() + open.word.slice(1) : 'A drawing'} lead={dayName(open.day)} back={() => go(gamesRoute(['sketchbook']))}>
        <Replay strokes={open.strokes} label={`${artist?.display_name ?? 'Someone'}'s drawing of ${open.word ?? 'something'}`} />
        <p className="doodle__note">
          Drawn by {artist?.display_name ?? 'someone'} · {RESULT[open.state]}
          {open.state === 'won' && open.points ? ` · ${points(open.points)}` : ''}
          {open.level ? ` · ${LEVEL_NAMES[open.level]}` : ''}
        </p>
      </GamePage>
    )
  }

  return (
    <GamePage title="Sketchbook" lead="Every doodle we've drawn" back={() => go(gamesRoute(['doodle']))}>
      {!pages ? (
        <p className="screen__lead">{failed ? "We couldn't open the Sketchbook. Check the connection." : 'Opening the Sketchbook…'}</p>
      ) : pages.length === 0 ? (
        <p className="screen__lead">No drawings yet. The first one goes here once it's been guessed.</p>
      ) : (
        <ul className="sketchbook">
          {pages.map((p) => {
            const artist = p.drawer ? byId.get(p.drawer) : undefined
            return (
              <li key={p.round_id}>
                <button
                  type="button"
                  className="sketchbook__page squish"
                  aria-label={`${p.word ?? 'A drawing'} by ${artist?.display_name ?? 'someone'}, ${dayName(p.day)}`}
                  onClick={() => go(gamesRoute(['sketchbook', p.round_id]))}
                >
                  <Still strokes={p.strokes} label="" />
                  <span className="sketchbook__caption">
                    {artist && <BirdAvatar bird={artist.avatar} size={22} decorative />}
                    <strong>{p.word}</strong>
                    {p.state !== 'won' && <small>{RESULT[p.state]}</small>}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </GamePage>
  )
}
