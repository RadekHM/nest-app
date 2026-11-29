import { useEffect, useState } from 'react'
import { champMoment } from '../../lib/champ'
import { doodleMoment } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import { partnerName } from './nav'

/** The Home card line: what's waiting in each game that's on. */
export function GamesBlurb() {
  const { api, data } = useReady()
  const [doodle, setDoodle] = useState<string | null>(null)
  const [champ, setChamp] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    const names = Object.fromEntries(data.members.map((m) => [m.id, m.display_name]))
    api
      .doodleToday()
      .then((t) => alive && setDoodle(`Doodle: ${doodleMoment(t, data.me.id, partnerName(data.members, data.me.id)).line}`))
      .catch(() => undefined)
    api
      .champToday()
      .then((t) => alive && setChamp(`Daily Champ: ${champMoment(t, data.me.id, names).line}`))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [api, data.me.id, data.members])

  if (!doodle && !champ) return <>Little games for the two of us</>
  return (
    <>
      {doodle && <span className="games-blurb__line">{doodle}</span>}
      {champ && <span className="games-blurb__line">{champ}</span>}
    </>
  )
}
