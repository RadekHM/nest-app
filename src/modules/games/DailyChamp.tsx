import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { HatchingChick } from '../../components/HatchingChick'
import {
  HINTS,
  RIOT_NOTICE,
  champMoment,
  duration,
  firstRosterCheck,
  hintOpenedBy,
  newerVersion,
  searchChampions,
  type ChampGuess,
  type ChampGuessResult,
  type ChampToday,
  type Champion,
  type HintKey,
} from '../../lib/champ'
import { SendError } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { useToast } from '../../lib/toast-context'
import { DuelCard, GuessCard, Portrait } from './ChampParts'
import { GamePage } from './GamePage'
import { gamesRoute } from './nav'

/** Today's Daily Champ: guess the champion, then see how the other one did. */
export function DailyChamp({ go }: { go: (to: Route) => void }) {
  const { api, data } = useReady()
  const me = data.me.id
  const names = useMemo(() => Object.fromEntries(data.members.map((m) => [m.id, m.display_name])), [data.members])
  const [today, setToday] = useState<ChampToday | null>(null)
  const [failed, setFailed] = useState(false)
  const [roster, setRoster] = useState<Champion[]>([])
  const [guesses, setGuesses] = useState<ChampGuess[]>([])
  const [freshId, setFreshId] = useState<string | null>(null)
  const [hatching, setHatching] = useState(false)
  // The hint that the last guess just opened, so it can make a fuss.
  const [newHint, setNewHint] = useState<HintKey | null>(null)
  const [version, setVersion] = useState(0)
  const toast = useToast()

  useEffect(() => {
    let alive = true
    const fetchDay = async () => {
      try {
        const t = await api.champToday()
        const g = t.round_id ? await api.champGuesses(t.round_id) : []
        if (!alive) return
        setToday(t)
        setGuesses(g)
        setFailed(false)
      } catch {
        if (alive) setFailed(true)
      }
    }
    void fetchDay()
    return () => {
      alive = false
    }
  }, [api, version])

  useEffect(() => {
    let alive = true
    api.champions().then(
      (all) => alive && setRoster(all),
      () => undefined,
    )
    return () => {
      alive = false
    }
  }, [api, version])

  // The other phone finishing touches the round; fetch again when it does.
  useEffect(
    () =>
      api.subscribeGames({
        onRound: () => setVersion((v) => v + 1),
        onGuess: () => undefined,
        onStatus: () => undefined,
      }),
    [api],
  )

  // New champions and names come from Riot's Data Dragon, read on this phone.
  const ddVersion = today?.dd_version
  const loaded = today !== null
  useEffect(() => {
    if (!loaded || !firstRosterCheck()) return
    void (async () => {
      try {
        const latest = await api.ddragonVersion()
        if (!newerVersion(latest, ddVersion)) return
        const list = await api.ddragonRoster(latest)
        if (!list.length) return
        await api.champRosterSync(latest, list)
        setVersion((v) => v + 1)
      } catch {
        // No signal or Riot is down: try again next time.
      }
    })()
  }, [api, loaded, ddVersion])

  const back = () => go(gamesRoute())

  if (!today) {
    return (
      <GamePage title="Daily Champ" back={back}>
        <p className="screen__lead">{failed ? "We couldn't reach today's champion. Check the connection." : 'Finding today’s champion…'}</p>
      </GamePage>
    )
  }

  if (today.state === 'no_champions' || !today.round_id) {
    return (
      <GamePage title="Daily Champ" back={back}>
        <p className="screen__lead">No champions are ready yet. The admin can add them in Run the nest.</p>
        <RiotNotice />
      </GamePage>
    )
  }

  const round = today.round_id
  const mineSide = today.me
  const solved = mineSide?.solved ?? false
  const mine = guesses.filter((g) => g.player === me)
  const theirs = guesses.filter((g) => g.player !== me)
  const myCount = mineSide?.guesses ?? mine.length
  const moment = champMoment(today, me, names)

  const onResult = (result: ChampGuessResult) => {
    setFreshId(result.guess_id)
    setGuesses((all) =>
      all.some((g) => g.id === result.guess_id)
        ? all
        : [...all, { id: result.guess_id, player: me, correct: result.correct, result: result.result, created_at: new Date().toISOString() }],
    )
    if (result.correct) setHatching(true)
    const opened = result.correct ? undefined : hintOpenedBy(result.guesses)
    if (opened) {
      setNewHint(opened.key)
      toast(`A new hint is ready: ${opened.name}. Tap it to see.`)
    }
    setVersion((v) => v + 1)
  }

  return (
    <GamePage title="Daily Champ" lead={moment.line} back={back} className="champ">
      {!solved && (
        <>
          <ChampSearch
            round={round}
            roster={roster}
            guessed={new Set(mine.map((g) => g.result.key))}
            version={today.dd_version}
            onResult={onResult}
            onStale={async () => setVersion((v) => v + 1)}
          />
          <HintRow
            round={round}
            guesses={myCount}
            opened={today.hints ?? {}}
            fresh={newHint}
            onOpened={() => {
              setNewHint(null)
              setVersion((v) => v + 1)
            }}
          />
        </>
      )}

      {solved && today.champion && (
        <section className="panel champ-found" aria-label="Today's champion">
          <Portrait version={today.dd_version} ddId={today.champion.dd_id} name={today.champion.name} size={84} />
          <div>
            <span className="panel__label">Today's champion</span>
            <strong>{today.champion.name}</strong>
            <small>{today.champion.title}</small>
            <span>
              Found in {myCount} {myCount === 1 ? 'guess' : 'guesses'} · {duration(mineSide?.seconds)}
            </span>
          </div>
        </section>
      )}

      {solved && (
        <DuelCard
          title="Today"
          outcome={today.outcome}
          sides={[mineSide!, ...(today.others ?? [])]}
          members={data.members}
          me={me}
          version={today.dd_version}
        />
      )}

      {mine.length > 0 && (
        <ol className="champ-guesses" aria-label="Your guesses" reversed>
          {[...mine].reverse().map((g) => (
            <GuessCard key={g.id} shown={g.result} version={today.dd_version} fresh={g.id === freshId} />
          ))}
        </ol>
      )}

      {solved && theirs.length > 0 && <TheirGuesses guesses={theirs} names={names} version={today.dd_version} />}

      {today.yesterday && (
        <DuelCard
          title="Yesterday"
          outcome={today.yesterday.outcome}
          sides={today.yesterday.sides}
          members={data.members}
          me={me}
          champion={today.yesterday.champion}
          version={today.dd_version}
        />
      )}

      <RiotNotice />
      {hatching && <HatchingChick message="You found it!" onDone={() => setHatching(false)} />}
    </GamePage>
  )
}

/** Type a name, tap a champion: that's a guess. */
function ChampSearch({
  round,
  roster,
  guessed,
  version,
  onResult,
  onStale,
}: {
  round: string
  roster: Champion[]
  guessed: Set<number>
  version?: string
  onResult: (result: ChampGuessResult) => void
  onStale: () => Promise<void>
}) {
  const { api } = useReady()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  // A guess that didn't get an answer keeps its id, so trying again can't
  // count twice.
  const pending = useRef<{ key: number; id: string } | null>(null)
  const ready = useMemo(() => roster.filter((c) => c.ready), [roster])
  const matches = searchChampions(ready, text, guessed, 6)

  const send = async (c: Champion) => {
    if (busy) return
    const id = pending.current?.key === c.key ? pending.current.id : crypto.randomUUID()
    pending.current = { key: c.key, id }
    setBusy(true)
    try {
      const result = await api.champGuess(round, id, c.key)
      pending.current = null
      setText('')
      onResult(result)
    } catch (err) {
      if (err instanceof SendError && err.offline) {
        toast(`No signal. ${c.name} is kept, tap it again.`)
      } else {
        pending.current = null
        toast(err instanceof Error ? err.message : "That guess didn't go through.")
        await onStale()
      }
    } finally {
      setBusy(false)
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (matches[0]) void send(matches[0])
  }

  return (
    <form className="champ-search" onSubmit={submit} role="search">
      <input
        aria-label="Guess a champion"
        placeholder={ready.length ? 'Type a champion…' : 'Opening the roster…'}
        value={text}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="go"
        disabled={!ready.length}
        onChange={(e) => setText(e.target.value)}
      />
      {text.trim() !== '' && (
        <ul className="champ-search__list" aria-label="Champions">
          {matches.length === 0 && <li className="champ-search__none">No champion by that name, or you've guessed it</li>}
          {matches.map((c) => (
            <li key={c.key}>
              <button type="button" className="squish" disabled={busy} onClick={() => void send(c)}>
                <Portrait version={version} ddId={c.dd_id} name={c.name} size={36} />
                <span>
                  <strong>{c.name}</strong>
                  <small>{c.title}</small>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}

/** The three free hints, each opening after a number of guesses. */
function HintRow({
  round,
  guesses,
  opened,
  fresh,
  onOpened,
}: {
  round: string
  guesses: number
  opened: Partial<Record<HintKey, string>>
  /** The hint that has just become ready. */
  fresh: HintKey | null
  onOpened: () => void
}) {
  const { api } = useReady()
  const toast = useToast()
  const open = async (which: HintKey) => {
    try {
      await api.champHint(round, which)
      onOpened()
    } catch {
      toast("That hint didn't open. Try again in a moment.")
    }
  }
  return (
    <ul className="champ-hints" aria-label="Hints">
      {HINTS.map((h) => {
        const text = opened[h.key]
        const left = h.after - guesses
        return (
          <li key={h.key} className={text ? 'champ-hint champ-hint--open' : 'champ-hint'}>
            {text ? (
              <>
                <small>{h.name}</small>
                <span>{text}</span>
              </>
            ) : left > 0 ? (
              <>
                <small>{h.name}</small>
                <span>
                  in {left} more {left === 1 ? 'guess' : 'guesses'}
                </span>
              </>
            ) : (
              <button
                type="button"
                className={`squish champ-hint__ready ${fresh === h.key ? 'champ-hint__ready--new' : ''}`}
                onClick={() => void open(h.key)}
              >
                <small>{h.name}</small>
                <span>Tap to see</span>
                {fresh === h.key && (
                  <b className="champ-hint__sparks" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                    <i />
                  </b>
                )}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function TheirGuesses({ guesses, names, version }: { guesses: ChampGuess[]; names: Record<string, string>; version?: string }) {
  const [open, setOpen] = useState(false)
  const who = names[guesses[0].player] ?? 'Their'
  return (
    <section className="champ-theirs">
      <button type="button" className="button button--soft squish" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? `Hide ${who}'s guesses` : `See ${who}'s guesses`}
      </button>
      {open && (
        <ol className="champ-guesses" aria-label={`${who}'s guesses`}>
          {guesses.map((g) => (
            <GuessCard key={g.id} shown={g.result} version={version} />
          ))}
        </ol>
      )}
    </section>
  )
}

export function RiotNotice() {
  return <p className="riot-notice">{RIOT_NOTICE}</p>
}
