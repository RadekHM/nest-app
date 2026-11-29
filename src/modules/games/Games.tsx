import { useEffect, useState, type ReactNode } from 'react'
import { champMoment, type ChampToday } from '../../lib/champ'
import { doodleMoment, streakLine, type DoodleToday, type GameKey } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { DailyChamp } from './DailyChamp'
import { Dashboards } from './Dashboards'
import { Doodle } from './Doodle'
import { gamesRoute as games, partnerName } from './nav'
import { OurWords } from './OurWords'
import { Sketchbook } from './Sketchbook'
import './Games.css'

/** Games: the list of today's games, the dashboards, and each game. */
export function Games({ sub, go }: { sub: string[]; go: (to: Route) => void }) {
  const switches = useGameSwitches()
  const [page, id] = sub

  if (switches === null) return <Waiting />
  if (page === 'doodle' && switches.doodle) return <Doodle go={go} />
  if (page === 'sketchbook' && switches.doodle) return <Sketchbook pageId={id} go={go} />
  if (page === 'words' && switches.doodle) return <OurWords go={go} />
  if (page === 'champ' && switches.champ) return <DailyChamp go={go} />
  return <GamesHome dashboards={page === 'dashboards'} on={switches} go={go} />
}

/** Which games are switched on. Null while asking; everything on without signal. */
function useGameSwitches(): Record<GameKey, boolean> | null {
  const { api } = useReady()
  const [on, setOn] = useState<Record<GameKey, boolean> | null>(null)
  useEffect(() => {
    let alive = true
    api.gameSwitches().then(
      (rows) => alive && setOn({ doodle: true, champ: true, ...Object.fromEntries(rows.map((r) => [r.game, r.enabled])) }),
      () => alive && setOn({ doodle: true, champ: true }),
    )
    return () => {
      alive = false
    }
  }, [api])
  return on
}

function Waiting() {
  return (
    <main className="screen rise">
      <h1 className="screen__title">Games</h1>
      <p className="screen__lead">Setting up the board…</p>
    </main>
  )
}

function GamesHome({ dashboards, on, go }: { dashboards: boolean; on: Record<GameKey, boolean>; go: (to: Route) => void }) {
  const any = on.doodle || on.champ
  return (
    <main className="screen rise games">
      <h1 className="screen__title">Games</h1>
      <div className="games-toggle" role="tablist" aria-label="Show">
        <button type="button" role="tab" aria-selected={!dashboards} className="squish" onClick={() => go(games())}>
          Play
        </button>
        <button type="button" role="tab" aria-selected={dashboards} className="squish" onClick={() => go(games(['dashboards']))}>
          Dashboards
        </button>
      </div>
      {!any ? (
        <p className="screen__lead">No games are switched on right now.</p>
      ) : dashboards ? (
        <Dashboards on={on} />
      ) : (
        <>
          {on.doodle && <DoodleCard go={go} />}
          {on.champ && <ChampCard go={go} />}
        </>
      )}
    </main>
  )
}

function DoodleCard({ go }: { go: (to: Route) => void }) {
  const { api, data } = useReady()
  const [today, setToday] = useState<DoodleToday | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    api.doodleToday().then(
      (t) => alive && setToday(t),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api])

  const moment = today ? doodleMoment(today, data.me.id, partnerName(data.members, data.me.id)) : null
  return (
    <GameCard
      title="Doodle"
      tint="var(--peach)"
      ink="var(--peach-ink)"
      icon={<PencilIcon />}
      line={moment?.line ?? (failed ? 'Draw and guess, a turn each day' : 'Looking at today…')}
      note={today ? streakLine(today.streak) : undefined}
      waiting={moment?.myTurn ?? false}
      done={moment?.done ?? false}
      onOpen={() => go(games(['doodle']))}
    />
  )
}

function ChampCard({ go }: { go: (to: Route) => void }) {
  const { api, data } = useReady()
  const [today, setToday] = useState<ChampToday | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    api.champToday().then(
      (t) => alive && setToday(t),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [api])

  const names = Object.fromEntries(data.members.map((m) => [m.id, m.display_name]))
  const moment = today ? champMoment(today, data.me.id, names) : null
  return (
    <GameCard
      title="Daily Champ"
      tint="var(--sky)"
      ink="var(--sky-ink)"
      icon={<CrownIcon />}
      line={moment?.line ?? (failed ? 'Guess the champion of the day' : 'Looking at today…')}
      waiting={moment?.myTurn ?? false}
      done={moment?.done ?? false}
      onOpen={() => go(games(['champ']))}
    />
  )
}

function GameCard({
  title,
  tint,
  ink,
  icon,
  line,
  note,
  waiting,
  done,
  onOpen,
}: {
  title: string
  tint: string
  ink: string
  icon: ReactNode
  line: string
  note?: string
  waiting: boolean
  done: boolean
  onOpen: () => void
}) {
  return (
    <button type="button" className="game-card squish" style={{ background: tint, color: ink }} onClick={onOpen}>
      <span className="game-card__icon">{icon}</span>
      <span className="game-card__text">
        <strong>{title}</strong>
        <span>{line}</span>
        {note && <small>{note}</small>}
      </span>
      {waiting && <span className="game-card__badge">Your turn</span>}
      {done && <HatchedEgg />}
    </button>
  )
}

/** Played out for today: the egg has hatched. */
function HatchedEgg() {
  return (
    <svg className="game-card__egg" width="34" height="38" viewBox="0 0 34 38" role="img" aria-label="Done for today">
      <path d="M4 22a13 13 0 0 0 26 0Z" fill="#fbefd9" stroke="#c9a46a" strokeWidth="2.4" />
      <path d="M4 22l5-4 4 4 4-4 4 4 4-4 5 4" fill="none" stroke="#c9a46a" strokeWidth="2.4" strokeLinejoin="round" />
      <circle cx="17" cy="12" r="8" fill="#f6c945" />
      <circle cx="14.5" cy="11" r="1.3" fill="#23302a" />
      <circle cx="19.5" cy="11" r="1.3" fill="#23302a" />
      <path d="M15.5 14h3l-1.5 2Z" fill="#e8873a" />
    </svg>
  )
}

function CrownIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 7 4.5 4L12 4l4.5 7L21 7l-2 12H5Z" />
      <path d="M5 19h14" />
    </svg>
  )
}

export function PencilIcon() {
  return (
    <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
      <path d="m15 5 4 4" />
    </svg>
  )
}
