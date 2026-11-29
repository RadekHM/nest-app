import { useEffect, useState, type FormEvent } from 'react'
import { ConfirmButton } from '../../components/ConfirmButton'
import { LEVEL_NAMES, cleanWord, type Level, type OurWord } from '../../lib/games'
import { useReady } from '../../lib/nest-context'
import type { Route } from '../../lib/route'
import { useToast } from '../../lib/toast-context'
import { GamePage } from './GamePage'
import { gamesRoute } from './nav'

const LEVELS: Level[] = [1, 2, 3]

/**
 * Words of our own for Doodle: a favourite café, an inside joke. They're
 * offered to the drawer now and then, alongside the usual words.
 */
export function OurWords({ go }: { go: (to: Route) => void }) {
  const { api } = useReady()
  const toast = useToast()
  const [words, setWords] = useState<OurWord[] | null>(null)
  const [text, setText] = useState('')
  const [level, setLevel] = useState<Level>(2)

  useEffect(() => {
    let alive = true
    api.ourWords().then(
      (w) => alive && setWords(w),
      () => alive && setWords([]),
    )
    return () => {
      alive = false
    }
  }, [api])

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const word = cleanWord(text)
    if (!word) return
    try {
      const added = await api.addOurWord(word, level)
      if (!added) {
        toast(`"${word}" is already one of ours`)
        return
      }
      setText('')
      setWords(await api.ourWords())
      toast(`"${word}" added`)
    } catch {
      toast("That didn't save. Try again in a moment.")
    }
  }

  const remove = async (w: OurWord) => {
    try {
      await api.removeOurWord(w.id)
      setWords((all) => all?.filter((x) => x.id !== w.id) ?? null)
    } catch {
      toast("That didn't go through. Try again in a moment.")
    }
  }

  return (
    <GamePage title="Our words" lead="Things only we would draw" back={() => go(gamesRoute(['doodle']))}>
      <form className="panel our-words__add" onSubmit={(e) => void add(e)}>
        <input
          aria-label="A word of ours"
          placeholder="Our café, Grandma's cat…"
          value={text}
          maxLength={30}
          onChange={(e) => setText(e.target.value)}
        />
        <div className="our-words__levels" role="radiogroup" aria-label="How hard to draw">
          {LEVELS.map((l) => (
            <button key={l} type="button" role="radio" aria-checked={level === l} className="squish" onClick={() => setLevel(l)}>
              {LEVEL_NAMES[l]}
            </button>
          ))}
        </div>
        <button type="submit" className="button squish" disabled={!cleanWord(text)}>
          Add word
        </button>
      </form>
      {words && words.length > 0 && (
        <ul className="panel our-words__list">
          {words.map((w) => (
            <li key={w.id}>
              <span>
                <strong>{w.word}</strong>
                <small>{LEVEL_NAMES[w.level]}</small>
              </span>
              <ConfirmButton className="button button--quiet" confirm="Remove?" onConfirm={() => void remove(w)}>
                Remove
              </ConfirmButton>
            </li>
          ))}
        </ul>
      )}
      {words && words.length === 0 && <p className="screen__lead">No words of our own yet.</p>}
    </GamePage>
  )
}
