import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { BirdAvatar } from '../../components/birds'
import { HatchingChick } from '../../components/HatchingChick'
import { TickBurst } from '../../components/TickBurst'
import { clearDraft, forSending, type Stroke } from '../../lib/doodle'
import {
  LEVEL_NAMES,
  doodleMoment,
  guessesLeft,
  nextHintIn,
  nextPillowIn,
  streakStage,
  points,
  type DoodleChoice,
  type DoodleGuess,
  type DoodleGuessResult,
  type DoodleHint,
  type DoodleStreak,
  type DoodleToday,
} from '../../lib/games'
import { SendError } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { useToast } from '../../lib/toast-context'
import { DrawPad } from './DrawPad'
import { GamePage } from './GamePage'
import { gamesRoute, partnerName } from './nav'
import { Replay } from './Replay'
import { Pillow, StreakArt } from './StreakArt'
import './Streak.css'

/** Today's Doodle: pick a word and draw it, or watch and guess. */
export function Doodle({ go }: { go: (to: Route) => void }) {
  const { api, data } = useReady()
  const toast = useToast()
  const me = data.me.id
  const partner = partnerName(data.members, me)
  const [today, setToday] = useState<DoodleToday | null>(null)
  const [failed, setFailed] = useState(false)
  const [guesses, setGuesses] = useState<DoodleGuess[]>([])
  const [drawing, setDrawing] = useState<Stroke[] | null>(null)
  const [hatching, setHatching] = useState(false)
  const roundRef = useRef<string | undefined>(undefined)

  // Bumped to fetch today's round again: on opening, when a round changes
  // live, and after each move.
  const [version, setVersion] = useState(0)
  const load = useCallback(async () => setVersion((v) => v + 1), [])

  useEffect(() => {
    let alive = true
    const fetchRound = async () => {
      try {
        const t = await api.doodleToday()
        const sent = t.round_id && t.state !== 'drawing'
        const [g, d] = sent
          ? await Promise.all([api.doodleGuesses(t.round_id as string), api.doodleDrawing(t.round_id as string)])
          : [[], null]
        if (!alive) return
        roundRef.current = t.round_id
        setToday(t)
        setFailed(false)
        setGuesses(g)
        setDrawing(d)
      } catch {
        if (alive) setFailed(true)
      }
    }
    void fetchRound()
    return () => {
      alive = false
    }
  }, [api, version])

  useEffect(
    () =>
      api.subscribeGames({
        onRound: () => setVersion((v) => v + 1),
        onGuess: (g) => {
          if (g.round_id !== roundRef.current) return
          setGuesses((all) => (all.some((x) => x.id === g.id) ? all : [...all, g]))
        },
        onStatus: () => undefined,
      }),
    [api],
  )

  const back = () => go(gamesRoute())
  const streak = today?.streak

  if (!today) {
    return (
      <GamePage title="Doodle" back={back}>
        <p className="screen__lead">{failed ? "We couldn't open today's Doodle. Check the connection and try again." : 'Sharpening the pencils…'}</p>
        {failed && (
          <button type="button" className="button squish" onClick={() => void load()}>
            Try again
          </button>
        )}
      </GamePage>
    )
  }

  const drawer = today.drawer === me
  const moment = doodleMoment(today, me, partner)

  /** A guess came back: show its result straight away. */
  const guessed = (text: string, result: DoodleGuessResult) => {
    setToday((t) => (t ? { ...t, state: result.state, wrong: result.wrong, hint: result.hint, points: result.points, word: result.word ?? t.word } : t))
    setGuesses((all) =>
      all.some((g) => g.id === result.guess_id)
        ? all
        : [...all, { id: result.guess_id, round_id: today.round_id ?? '', player: me, guess: text, correct: result.correct, created_at: new Date().toISOString() }],
    )
    if (result.correct) setHatching(true)
    else if (result.state === 'lost') toast(`Out of guesses. It was "${result.word}".`)
  }

  return (
    <GamePage title="Doodle" back={back} lead={moment.line} className="doodle">
      {streak && <StreakBar streak={streak} />}

      {today.state === 'need_two' && <p className="screen__lead">Doodle needs two of us. Add someone in Run the nest.</p>}

      {today.state === 'drawing' && drawer && <DrawStep today={today} onChanged={load} />}

      {today.state === 'drawing' && !drawer && <Waiting who={partner} bird={data.members.find((m) => m.id === today.drawer)?.avatar} />}

      {today.state !== 'drawing' && today.state !== 'need_two' && (
        <>
          {today.word && <WordReveal word={today.word} level={today.level} over={today.state !== 'guessing'} won={today.state === 'won'} />}
          {drawing && drawing.length > 0 && <Replay strokes={drawing} label={drawer ? 'Your drawing' : `${partner}'s drawing`} />}
          {today.state === 'guessing' && !drawer && (
            <GuessBox round={today.round_id ?? ''} wrong={today.wrong ?? 0} hint={today.hint} onResult={guessed} onStale={load} />
          )}
          {today.state === 'guessing' && drawer && <p className="doodle__note">Sent! Watch {partner}'s guesses come in.</p>}
          <GuessList guesses={guesses} />
          {today.state === 'won' && <p className="doodle__note">{points(today.points ?? 0)} for us. See you tomorrow!</p>}
          {today.state === 'lost' && <p className="doodle__note">Not this time. The streak starts again tomorrow.</p>}
        </>
      )}

      <nav className="doodle__links">
        <button type="button" className="button button--soft squish" onClick={() => go(gamesRoute(['sketchbook']))}>
          Sketchbook
        </button>
        <button type="button" className="button button--soft squish" onClick={() => go(gamesRoute(['words']))}>
          Our words
        </button>
      </nav>

      {hatching && <HatchingChick message="You got it!" onDone={() => setHatching(false)} />}
    </GamePage>
  )
}

/**
 * The shared streak as a bird growing up in a nest, the pillows saved up,
 * and how far it is to the next stage and the next pillow.
 */
function StreakBar({ streak }: { streak: DoodleStreak }) {
  const next = nextPillowIn(streak)
  const stage = streakStage(streak.current)
  return (
    <section
      className={`streak streak--${stage.stage} ${stage.fresh ? 'streak--fresh' : ''}`}
      aria-label={`Streak ${streak.current}, best ${streak.best}, ${streak.pillows} of 3 pillows`}
    >
      <StreakArt stage={stage.stage} />
      <div className="streak__words">
        <span className="streak__stage">{stage.name}</span>
        <span className="streak__count">
          <strong>{streak.current}</strong> day streak
        </span>
        {stage.nextLine && <small>{stage.nextLine}</small>}
      </div>
      <div className="streak__pillows">
        <span aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <Pillow key={i} full={i < streak.pillows} />
          ))}
        </span>
        <small>{next === null ? 'All 3 pillows saved' : `Next pillow in ${next} won ${next === 1 ? 'day' : 'days'}`}</small>
      </div>
    </section>
  )
}

/** The drawer's turn: pick one of three words, then draw it and send it. */
function DrawStep({ today, onChanged }: { today: DoodleToday; onChanged: () => Promise<void> }) {
  const { api } = useReady()
  const toast = useToast()
  const [choosing, setChoosing] = useState(today.pick === undefined)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [busy, setBusy] = useState(false)
  const round = today.round_id ?? ''

  const pick = async (i: number) => {
    setBusy(true)
    try {
      await api.doodlePick(round, i)
      await onChanged()
      setChoosing(false)
    } catch {
      toast("That didn't go through. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  const send = async () => {
    const slim = forSending(strokes)
    if (!slim) {
      toast('That drawing is too big to send. Try clearing a bit.')
      return
    }
    setBusy(true)
    try {
      await api.doodleSend(round, slim)
      clearDraft()
      await onChanged()
    } catch (e) {
      toast(e instanceof SendError && e.offline ? 'No signal. Your drawing is kept, send it when you can.' : "That didn't send. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  if (choosing || today.pick === undefined) {
    return <PickWord choices={today.choices ?? []} picked={today.pick} busy={busy} onPick={pick} />
  }

  return (
    <section className="doodle__draw" aria-label="Your drawing">
      <div className="doodle__word">
        <span>
          Draw <strong>{today.word}</strong>
        </span>
        <button type="button" className="button--quiet squish" onClick={() => setChoosing(true)}>
          Change word
        </button>
      </div>
      <DrawPad roundId={round} onChange={setStrokes} />
      <button type="button" className="button squish" disabled={strokes.length === 0 || busy} onClick={() => void send()}>
        Send it
      </button>
    </section>
  )
}

function PickWord({
  choices,
  picked,
  busy,
  onPick,
}: {
  choices: DoodleChoice[]
  picked?: number
  busy: boolean
  onPick: (i: number) => void
}) {
  return (
    <section className="pick" aria-label="Pick a word">
      <h2 className="panel__label">Pick a word to draw</h2>
      {choices.map((c, i) => (
        <button
          key={c.word}
          type="button"
          className={`pick__word pick__word--${c.level} squish`}
          aria-pressed={picked === i}
          disabled={busy}
          onClick={() => onPick(i)}
        >
          <span className="pick__level">
            {LEVEL_NAMES[c.level]} · {points(c.level)}
          </span>
          <strong>{c.word}</strong>
          <small>{c.category}</small>
        </button>
      ))}
    </section>
  )
}

function Waiting({ who, bird }: { who: string; bird?: Parameters<typeof BirdAvatar>[0]['bird'] }) {
  return (
    <div className="doodle__waiting">
      {bird && <BirdAvatar bird={bird} size={72} decorative className="doodle__waiting-bird" />}
      <p>
        {who} is drawing. It'll appear here as soon as it's sent, and you'll get to guess.
      </p>
    </div>
  )
}

function WordReveal({ word, level, over, won }: { word: string; level?: number; over: boolean; won: boolean }) {
  return (
    <div className={`reveal${over ? ' reveal--over' : ''}${won ? ' reveal--won' : ''}`}>
      <small>{over ? 'The word was' : 'You drew'}</small>
      <strong>{word}</strong>
      {level && <small>{LEVEL_NAMES[level as 1 | 2 | 3]}</small>}
    </div>
  )
}

/** The guesser's box, with the hints earned so far. */
function GuessBox({
  round,
  wrong,
  hint,
  onResult,
  onStale,
}: {
  round: string
  wrong: number
  hint?: DoodleHint
  onResult: (text: string, result: DoodleGuessResult) => void
  onStale: () => Promise<void>
}) {
  const { api } = useReady()
  const toast = useToast()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [bursts, setBursts] = useState(0)
  // A guess that didn't get an answer keeps its id, so sending it again
  // can't count twice.
  const pending = useRef<{ text: string; id: string } | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const guess = text.trim()
    if (!guess || busy) return
    const id = pending.current?.text === guess ? pending.current.id : crypto.randomUUID()
    pending.current = { text: guess, id }
    setBusy(true)
    try {
      const result = await api.doodleGuess(round, id, guess)
      pending.current = null
      setText('')
      if (result.correct) setBursts((n) => n + 1)
      onResult(guess, result)
    } catch (err) {
      if (err instanceof SendError && err.offline) {
        toast('No signal. Your guess is kept, tap Guess again.')
      } else {
        pending.current = null
        toast(err instanceof Error ? friendly(err.message) : "That guess didn't go through.")
        await onStale()
      }
    } finally {
      setBusy(false)
    }
  }

  const left = guessesLeft(wrong)
  const next = nextHintIn(wrong)
  return (
    <form className="guess" onSubmit={(e) => void submit(e)}>
      {hint && (hint.pattern || hint.first || hint.category) && (
        <div className="guess__hints" aria-label="Hints">
          {hint.pattern && <span className="guess__pattern">{hint.pattern.split('').join(' ')}</span>}
          {hint.first && <span className="guess__chip">Starts with {hint.first}</span>}
          {hint.category && <span className="guess__chip">{hint.category}</span>}
        </div>
      )}
      <div className="guess__row">
        <input
          aria-label="Your guess"
          placeholder="What is it?"
          value={text}
          maxLength={60}
          autoComplete="off"
          autoCapitalize="none"
          enterKeyHint="send"
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="button squish guess__button" disabled={!text.trim() || busy}>
          Guess
          {bursts > 0 && <TickBurst key={bursts} />}
        </button>
      </div>
      <small className="guess__left">
        {left} {left === 1 ? 'guess' : 'guesses'} left{next ? ` · ${next}` : ''}
      </small>
    </form>
  )
}

/** The database's refusals, in kinder words. */
function friendly(message: string): string {
  if (/over/i.test(message)) return "That round is over. Here's today's."
  if (/isn't open/i.test(message)) return 'This round is finished.'
  return "That guess didn't go through."
}

function GuessList({ guesses }: { guesses: DoodleGuess[] }) {
  if (!guesses.length) return null
  return (
    <ol className="guess-list" aria-label="Guesses">
      {guesses.map((g) => (
        <li key={g.id} className={g.correct ? 'guess-list__right' : undefined}>
          {g.guess}
          <span aria-label={g.correct ? 'right' : 'wrong'}>{g.correct ? '✓' : '✗'}</span>
        </li>
      ))}
    </ol>
  )
}
