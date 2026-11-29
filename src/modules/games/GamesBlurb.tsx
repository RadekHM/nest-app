import { useEffect, useState } from 'react'
import { doodleMoment } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import { partnerName } from './nav'

/** The Home card line: "Your turn to draw", "Didem drew something for you". */
export function GamesBlurb() {
  const { api, data } = useReady()
  const [text, setText] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    api
      .doodleToday()
      .then((t) => alive && setText(`Doodle: ${doodleMoment(t, data.me.id, partnerName(data.members, data.me.id)).line}`))
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [api, data.me.id, data.members])

  return <>{text ?? 'Little games for the two of us'}</>
}
