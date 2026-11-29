import { useEffect, useState } from 'react'
import { LEVEL_NAMES, NO_STATS, type DoodleStats, type DoodleStreak, type GameKey } from '../../lib/games'
import { useReady } from '../../lib/nest-context'

/** One dashboard per game that's switched on. */
export function Dashboards({ on }: { on: Record<GameKey, boolean> }) {
  return <>{on.doodle && <DoodleDashboard />}</>
}

/** Doodle is played as a team, so its dashboard is about us together. */
function DoodleDashboard() {
  const { api } = useReady()
  const [stats, setStats] = useState<DoodleStats | null>(null)
  const [streak, setStreak] = useState<DoodleStreak | null>(null)

  useEffect(() => {
    let alive = true
    api.doodleStats().then(
      (s) => alive && setStats(s),
      () => alive && setStats(NO_STATS),
    )
    api.doodleToday().then(
      (t) => alive && setStreak(t.streak ?? null),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api])

  const s = stats ?? NO_STATS
  const won = s.won[0] + s.won[1] + s.won[2]
  const rows: [string, string][] = [
    ['Best streak', String(streak?.best ?? 0)],
    ['Pillows saved', `${streak?.pillows ?? 0} of 3`],
    ['Words guessed', String(won)],
    ...([1, 2, 3] as const).map((l): [string, string] => [`${LEVEL_NAMES[l]} words`, String(s.won[l - 1])]),
    ['Average guesses', s.average_guesses === null ? '–' : String(s.average_guesses)],
    ['Not guessed', String(s.lost)],
    ['Drawings in the Sketchbook', String(s.drawings)],
  ]

  return (
    <section className="panel dashboard" aria-labelledby="dash-doodle">
      <h2 className="panel__label" id="dash-doodle">
        Doodle · together
      </h2>
      <div className="dashboard__big">
        <div>
          <strong>{streak?.current ?? 0}</strong>
          <span>day streak</span>
        </div>
        <div>
          <strong>{s.points}</strong>
          <span>points</span>
        </div>
      </div>
      <dl className="dashboard__rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
