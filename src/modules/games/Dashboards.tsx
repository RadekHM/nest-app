import { useEffect, useState } from 'react'
import { BirdAvatar } from '../../components/birds'
import type { Profile } from '../../lib/api'
import { BIRD_COLOURS, BIRDS } from '../../lib/birds'
import { PERIOD_NAMES, duration, type ChampPeriod, type ChampPlayerStats, type ChampStats } from '../../lib/champ'
import { LEVEL_NAMES, NO_STATS, streakStage, type DoodleStats, type DoodleStreak, type GameKey } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import { StreakArt } from './StreakArt'
import './Streak.css'

/** One dashboard per game that's switched on. */
export function Dashboards({ on }: { on: Record<GameKey, boolean> }) {
  return (
    <>
      {on.champ && <ChampDashboard />}
      {on.doodle && <DoodleDashboard />}
    </>
  )
}

const NOBODY: ChampPlayerStats = {
  player: '',
  wins: 0,
  played: 0,
  solved: 0,
  average_guesses: null,
  perfect: 0,
  fastest_seconds: null,
  longest_streak: 0,
  current_streak: 0,
}

/** Which side looks better on a row: lower is better for guesses and time. */
function better(a: number | null, b: number | null, lower: boolean): 'left' | 'right' | null {
  if (a === null || b === null || a === b) return a === null && b !== null ? 'right' : b === null && a !== null ? 'left' : null
  return (a < b) === lower ? 'left' : 'right'
}

/** Daily Champ is a duel, so its dashboard is the two of us head to head. */
function ChampDashboard() {
  const { api, data } = useReady()
  const [period, setPeriod] = useState<ChampPeriod>('all')
  const [stats, setStats] = useState<ChampStats | null>(null)

  useEffect(() => {
    let alive = true
    api.champStats(period).then(
      (s) => alive && setStats(s),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api, period])

  const me = data.me
  const partner: Profile | undefined = data.members.find((m) => m.id !== me.id && !m.disabled)
  const left = stats?.players.find((p) => p.player === me.id) ?? NOBODY
  const right = stats?.players.find((p) => p.player === partner?.id) ?? NOBODY
  const leftColour = BIRD_COLOURS[me.avatar]
  // Two of the same bird still get two colours.
  const rightBird = partner?.avatar === me.avatar ? BIRDS[(BIRDS.indexOf(me.avatar) + 3) % BIRDS.length] : partner?.avatar
  const rightColour = rightBird ? BIRD_COLOURS[rightBird] : 'var(--ink-soft)'
  const total = left.wins + right.wins
  const share = total ? (left.wins / total) * 100 : 50

  const rows: { label: string; l: number | null; r: number | null; show: (n: number | null) => string; lower: boolean }[] = [
    { label: 'Average guesses', l: left.average_guesses, r: right.average_guesses, show: (n) => (n === null ? '–' : String(n)), lower: true },
    { label: 'Longest win streak', l: left.longest_streak, r: right.longest_streak, show: String, lower: false },
    { label: 'Perfect guesses', l: left.perfect, r: right.perfect, show: String, lower: false },
    { label: 'Fastest solve', l: left.fastest_seconds, r: right.fastest_seconds, show: duration, lower: true },
    { label: 'Current streak', l: left.current_streak, r: right.current_streak, show: String, lower: false },
    { label: 'Days played', l: left.played, r: right.played, show: String, lower: false },
  ]

  return (
    <section className="panel dashboard h2h" aria-labelledby="dash-champ">
      <h2 className="panel__label" id="dash-champ">
        Daily Champ · head to head
      </h2>
      <div className="h2h__periods" role="tablist" aria-label="Period">
        {(Object.keys(PERIOD_NAMES) as ChampPeriod[]).map((p) => (
          <button key={p} type="button" role="tab" aria-selected={period === p} className="squish" onClick={() => setPeriod(p)}>
            {PERIOD_NAMES[p]}
          </button>
        ))}
      </div>
      <div className="h2h__score">
        <div className="h2h__player">
          <BirdAvatar bird={me.avatar} size={52} decorative />
          <span>You</span>
          <strong style={{ color: leftColour }}>{left.wins}</strong>
          <small>{left.wins === 1 ? 'win' : 'wins'}</small>
        </div>
        <span className="h2h__vs">vs</span>
        <div className="h2h__player">
          {partner && <BirdAvatar bird={partner.avatar} size={52} decorative />}
          <span>{partner?.display_name ?? 'Your partner'}</span>
          <strong style={{ color: rightColour }}>{right.wins}</strong>
          <small>{right.wins === 1 ? 'win' : 'wins'}</small>
        </div>
      </div>
      <div
        className="h2h__bar"
        role="img"
        aria-label={`Wins: you ${left.wins}, ${partner?.display_name ?? 'your partner'} ${right.wins}${stats?.draws ? `, ${stats.draws} draws` : ''}`}
      >
        <span style={{ width: `${share}%`, background: leftColour }} />
        <span style={{ width: `${100 - share}%`, background: rightColour }} />
      </div>
      {stats && stats.draws > 0 && <p className="h2h__draws">{stats.draws === 1 ? '1 draw' : `${stats.draws} draws`}</p>}
      <dl className="h2h__rows">
        {rows.map((row) => {
          const best = better(row.l, row.r, row.lower)
          return (
            <div key={row.label}>
              <dd className={best === 'left' ? 'h2h__best' : ''} style={best === 'left' ? { color: leftColour } : undefined}>
                {row.show(row.l)}
              </dd>
              <dt>{row.label}</dt>
              <dd className={best === 'right' ? 'h2h__best' : ''} style={best === 'right' ? { color: rightColour } : undefined}>
                {row.show(row.r)}
              </dd>
            </div>
          )
        })}
      </dl>
    </section>
  )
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
        <div className="dashboard__streak">
          <StreakArt stage={streakStage(streak?.current ?? 0).stage} size={64} />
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
