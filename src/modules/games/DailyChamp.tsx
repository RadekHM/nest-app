import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { HatchingChick } from '../../components/HatchingChick'
import {
  DEFAULT_TILES,
  HINTS,
  MAX_GUESSES,
  RIOT_NOTICE,
  TRAITS,
  TRAIT_ABOUT,
  TRAIT_NAMES,
  champMoment,
  duration,
  firstRosterCheck,
  hintOpenedBy,
  newerVersion,
  searchChampions,
  tileChoice,
  type ChampGuess,
  type ChampGuessResult,
  type ChampToday,
  type Champion,
  type HintKey,
  type Trait,
} from '../../lib/champ'
import { SendError } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { useToast } from '../../lib/toast-context'
import { DuelCard, GuessCard, Portrait } from './ChampParts'
import { GamePage } from './GamePage'
import { gamesRoute } from './nav'

/** How many champions' own Data Dragon files are read per new version. */
const REFRESH_PER_VERSION = 12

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
  // The tiles I just picked, until the day comes back with them.
  const [picked, setPicked] = useState<Trait[] | null>(null)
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
        // Each champion's own file has their ability names, skins and
        // ultimate cooldown. A new champion's is always read; of the rest, the
        // ones read longest ago, a few per version, so every phone shares the
        // work and it never costs much.
        const ours = await api.champions()
        const known = new Set(ours.map((c) => String(c.key)))
        const stale = [...ours]
          .sort((a, b) => (a.dd_checked ?? '').localeCompare(b.dd_checked ?? ''))
          .slice(0, REFRESH_PER_VERSION)
          .map((c) => String(c.key))
        const toRead = [...list.filter((c) => !known.has(c.key)).slice(0, 10), ...list.filter((c) => stale.includes(c.key))]
        for (const entry of toRead) {
          try {
            const file = await api.ddragonChampion(latest, entry.id)
            Object.assign(entry, known.has(entry.key) ? { skins: file.skins, ult_cooldown: file.ult_cooldown } : file)
          } catch {
            // Next version, or the admin fills it in.
          }
        }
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
  const out = !solved && (mineSide?.out ?? false)
  const done = solved || out
  const mine = guesses.filter((g) => g.player === me)
  // Tiles are picked before the day's first guess, then they stay.
  const started = (mineSide?.started ?? false) || mine.length > 0
  const theirs = guesses.filter((g) => g.player !== me)
  const myCount = mineSide?.guesses ?? mine.length
  const most = today.max_guesses ?? MAX_GUESSES
  const moment = champMoment(today, me, names)
  const tiles = picked ?? tileChoice(today.tiles)

  const pickTiles = async (next: Trait[]) => {
    const before = tiles
    setPicked(next)
    try {
      await api.setChampTiles(next)
    } catch (err) {
      setPicked(before)
      if (err instanceof SendError && !err.offline && err.message.includes('set for today')) {
        toast(err.message)
        setVersion((v) => v + 1)
      } else {
        toast("Your tiles didn't save. Try again in a moment.")
      }
    }
  }

  const onResult = (result: ChampGuessResult) => {
    setFreshId(result.guess_id)
    setGuesses((all) =>
      all.some((g) => g.id === result.guess_id)
        ? all
        : [...all, { id: result.guess_id, player: me, correct: result.correct, result: result.result, created_at: new Date().toISOString() }],
    )
    if (result.correct) setHatching(true)
    if (result.out && result.champion) toast(`That was your last guess. Today's champion was ${result.champion.name}.`)
    const opened = result.correct || result.out ? undefined : hintOpenedBy(result.guesses)
    if (opened) {
      setNewHint(opened.key)
      toast(`A new hint is ready: ${opened.name}. Tap it to see.`)
    }
    setVersion((v) => v + 1)
  }

  return (
    <GamePage title="Daily Champ" lead={moment.line} back={back} className="champ">
      {!done && (
        <>
          <ChampSearch
            round={round}
            roster={roster}
            guessed={new Set(mine.map((g) => g.result.key))}
            version={today.dd_version}
            onResult={onResult}
            onStale={async () => setVersion((v) => v + 1)}
          />
          <GuessesLeft used={myCount} most={most} />
          <HintRow
            round={round}
            guesses={myCount}
            opened={today.hints ?? {}}
            names={today.hint_names ?? {}}
            fresh={newHint}
            onOpened={() => {
              setNewHint(null)
              setVersion((v) => v + 1)
            }}
          />
        </>
      )}

      {out && today.champion && (
        <section className="panel champ-found champ-found--out" aria-label="Today's champion">
          <Portrait version={today.dd_version} ddId={today.champion.dd_id} name={today.champion.name} size={84} />
          <div>
            <span className="panel__label">Out of guesses. It was</span>
            <strong>{today.champion.name}</strong>
            <small>{today.champion.title}</small>
            <span>A new champion tomorrow!</span>
          </div>
        </section>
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

      {done && (
        <DuelCard
          title="Today"
          outcome={today.outcome}
          sides={[mineSide!, ...(today.others ?? [])]}
          members={data.members}
          me={me}
          version={today.dd_version}
        />
      )}

      {!started && <TilePicker tiles={tiles} onPick={(next) => void pickTiles(next)} />}

      {mine.length > 0 && (
        <ol className="champ-guesses" aria-label="Your guesses" reversed>
          {[...mine].reverse().map((g) => (
            <GuessCard key={g.id} shown={g.result} version={today.dd_version} fresh={g.id === freshId} tiles={tiles} />
          ))}
        </ol>
      )}

      {done && theirs.length > 0 && <TheirGuesses guesses={theirs} names={names} version={today.dd_version} tiles={tiles} />}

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
                <strong>{c.name}</strong>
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
  names,
  fresh,
  onOpened,
}: {
  round: string
  guesses: number
  opened: Partial<Record<HintKey, string>>
  /** A hint that's called something else today ("Another ability"). */
  names: Partial<Record<HintKey, string>>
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
                <small>{names[h.key] ?? h.name}</small>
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

function TheirGuesses({
  guesses,
  names,
  version,
  tiles,
}: {
  guesses: ChampGuess[]
  names: Record<string, string>
  version?: string
  tiles: readonly Trait[]
}) {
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
            <GuessCard key={g.id} shown={g.result} version={version} tiles={tiles} />
          ))}
        </ol>
      )}
    </section>
  )
}

/** "12 of 15 guesses left", louder near the end. */
function GuessesLeft({ used, most }: { used: number; most: number }) {
  const left = Math.max(0, most - used)
  return (
    <p className={`champ-left ${left <= 3 ? 'champ-left--low' : ''}`} aria-live="polite">
      {used === 0 ? `${most} guesses today` : left === 1 ? 'Last guess!' : `${left} of ${most} guesses left`}
    </p>
  )
}

/**
 * Which eight tiles each guess shows. Tap one you see, then one to put in
 * its place (or another you see, to swap them round). Saved for you only,
 * and only before the day's first guess.
 */
function TilePicker({ tiles, onPick }: { tiles: readonly Trait[]; onPick: (next: Trait[]) => void }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<{ slot: number } | { spare: Trait } | null>(null)
  const spares = TRAITS.filter((t) => !tiles.includes(t))
  const usual = tiles.length === DEFAULT_TILES.length && tiles.every((t, i) => t === DEFAULT_TILES[i])

  const put = (slot: number, trait: Trait) => {
    const next = [...tiles]
    const from = next.indexOf(trait)
    if (from >= 0) next[from] = next[slot]
    next[slot] = trait
    setChosen(null)
    onPick(next)
  }
  const tapSlot = (i: number) => {
    if (!chosen) return setChosen({ slot: i })
    if ('slot' in chosen) return chosen.slot === i ? setChosen(null) : put(i, tiles[chosen.slot])
    put(i, chosen.spare)
  }
  const tapSpare = (t: Trait) => {
    if (chosen && 'slot' in chosen) return put(chosen.slot, t)
    setChosen(chosen && 'spare' in chosen && chosen.spare === t ? null : { spare: t })
  }

  if (!open) {
    return (
      <button type="button" className="button button--soft squish champ-picker__open" onClick={() => setOpen(true)}>
        Pick your tiles
      </button>
    )
  }
  const hint = !chosen
    ? 'Tap a tile you see, then one to swap it for. Once you guess, they stay until tomorrow.'
    : 'slot' in chosen
      ? `Now tap what goes where ${TRAIT_NAMES[tiles[chosen.slot]]} is.`
      : `Now tap the tile ${TRAIT_NAMES[chosen.spare]} should replace.`
  return (
    <section className="panel champ-picker" aria-label="Pick your tiles">
      <div className="champ-picker__head">
        <span className="panel__label">Your tiles</span>
        <p>{hint}</p>
      </div>
      <ul className="champ-picker__tiles" aria-label="Tiles you see">
        {tiles.map((t, i) => (
          <li key={t}>
            <button
              type="button"
              className={`squish champ-picker__tile ${chosen && 'slot' in chosen && chosen.slot === i ? 'champ-picker__tile--chosen' : ''}`}
              aria-pressed={!!chosen && 'slot' in chosen && chosen.slot === i}
              onClick={() => tapSlot(i)}
            >
              {TRAIT_NAMES[t]}
            </button>
          </li>
        ))}
      </ul>
      {spares.length > 0 && (
        <>
          <span className="panel__label">More tiles</span>
          <ul className="champ-picker__spares" aria-label="More tiles">
            {spares.map((t) => (
              <li key={t}>
                <button
                  type="button"
                  className={`squish champ-picker__spare ${chosen && 'spare' in chosen && chosen.spare === t ? 'champ-picker__tile--chosen' : ''}`}
                  aria-pressed={!!chosen && 'spare' in chosen && chosen.spare === t}
                  onClick={() => tapSpare(t)}
                >
                  <strong>{TRAIT_NAMES[t]}</strong>
                  <small>{TRAIT_ABOUT[t]}</small>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="champ-picker__actions">
        {!usual && (
          <button
            type="button"
            className="button button--soft squish"
            onClick={() => {
              setChosen(null)
              onPick([...DEFAULT_TILES])
            }}
          >
            Back to the usual
          </button>
        )}
        <button
          type="button"
          className="button squish"
          onClick={() => {
            setChosen(null)
            setOpen(false)
          }}
        >
          Done
        </button>
      </div>
    </section>
  )
}

export function RiotNotice() {
  return <p className="riot-notice">{RIOT_NOTICE}</p>
}
