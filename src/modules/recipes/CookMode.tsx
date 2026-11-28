import { useEffect, useState, type TouchEvent } from 'react'
import type { Recipe } from '../../lib/recipe-book'
import { describeYield, formatAmount, isHeading, minutesIn } from '../../lib/recipes'
import { useToast } from '../../lib/toast-context'
import { recipesRoute, scales, type Go } from './nav'
import { startTimer, stopTimer, timeLeft, useTimers } from './timers'
import type { RecipeBook } from './useRecipeBook'

const STEAM_MS = 1600

/** Keeps the screen on while cooking, where the phone allows it. */
function useWakeLock() {
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    let alive = true
    const ask = async () => {
      try {
        const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
        if (wl && document.visibilityState === 'visible') {
          const got = await wl.request('screen')
          if (alive) lock = got
          else void got.release()
        }
      } catch {
        // Low battery mode and older phones say no; cooking still works.
      }
    }
    void ask()
    // The phone drops the lock when the app is hidden; ask again on return.
    document.addEventListener('visibilitychange', ask)
    return () => {
      alive = false
      document.removeEventListener('visibilitychange', ask)
      void lock?.release()
    }
  }, [])
}

/**
 * A kitchen card for floury hands: big text, one step per screen, swipe or
 * tap the arrows, the screen stays on, and timers for steps with minutes.
 */
export function CookMode({ recipe, book, go }: { recipe: Recipe; book: RecipeBook; go: Go }) {
  useWakeLock()
  const toast = useToast()
  const timers = useTimers()
  const factor = scales.get(recipe.id) ?? 1
  const pages = recipe.steps.length + 2
  const [page, setPage] = useState(0)
  const [gotIn, setGotIn] = useState<Set<number>>(new Set())
  const [touchX, setTouchX] = useState<number | null>(null)
  const [steaming, setSteaming] = useState(false)

  const next = () => setPage((p) => Math.min(p + 1, pages - 1))
  const back = () => setPage((p) => Math.max(p - 1, 0))
  const onTouchEnd = (e: TouchEvent) => {
    if (touchX === null) return
    const dx = e.changedTouches[0].clientX - touchX
    if (dx < -60) next()
    if (dx > 60) back()
    setTouchX(null)
  }

  const finish = () => {
    const logId = book.cooked(recipe.id)
    setSteaming(true)
    window.setTimeout(() => {
      go(recipesRoute(recipe.id))
      toast('Marked as made today', { action: { label: 'Undo', onClick: () => book.uncooked(logId) } })
    }, STEAM_MS)
  }

  const step = page >= 1 && page <= recipe.steps.length ? recipe.steps[page - 1] : null
  const minutes = step ? minutesIn(step) : null

  return (
    <main className="cook" onTouchStart={(e) => setTouchX(e.touches[0].clientX)} onTouchEnd={onTouchEnd}>
      <header className="cook__bar">
        <button type="button" className="recipes__back" onClick={() => go(recipesRoute(recipe.id))}>
          ✕ Close
        </button>
        <span className="cook__count" aria-live="polite">
          {page === 0 ? 'Get ready' : step ? `Step ${page} of ${recipe.steps.length}` : 'Finished'}
        </span>
      </header>

      {timers.length > 0 && (
        <ul className="cook__timers" aria-label="Timers">
          {timers.map((t) => (
            <li key={t.id} className={t.rang ? 'cook__timer cook__timer--rang' : 'cook__timer'}>
              <span>{t.label}</span>
              <b>{timeLeft(t)}</b>
              <button type="button" aria-label={`Stop ${t.label} timer`} onClick={() => stopTimer(t.id)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      <section className="cook__card rise" key={page}>
        {page === 0 && (
          <>
            <h1 className="cook__title">{recipe.title}</h1>
            <p className="cook__lead">{describeYield(recipe.yield_amount * factor, recipe.yield_unit)}. Tick things off as they go in.</p>
            <ul className="cook__ingredients">
              {recipe.ingredients.map((line, i) =>
                isHeading(line) ? (
                  <li key={i} className="recipe__group">
                    {line.heading}
                  </li>
                ) : (
                  <li key={i}>
                    <button
                      type="button"
                      className={gotIn.has(i) ? 'cook__ingredient cook__ingredient--in' : 'cook__ingredient'}
                      aria-pressed={gotIn.has(i)}
                      onClick={() => setGotIn((s) => (s.has(i) ? new Set([...s].filter((x) => x !== i)) : new Set(s).add(i)))}
                    >
                      {formatAmount(line, factor) && <b>{formatAmount(line, factor)} </b>}
                      {line.name}
                      {line.note && <span className="recipe__note">, {line.note}</span>}
                    </button>
                  </li>
                ),
              )}
            </ul>
          </>
        )}

        {step && (
          <>
            <p className="cook__step">{step}</p>
            {minutes && (
              <button type="button" className="button button--soft squish cook__start" onClick={() => startTimer(`Step ${page}`, minutes)}>
                Start a {minutes} min timer
              </button>
            )}
          </>
        )}

        {page === pages - 1 && (
          <div className="cook__done">
            <h1 className="cook__title">All done?</h1>
            <p className="cook__lead">We'll remember you made it today.</p>
            <button type="button" className="button squish" onClick={finish} disabled={steaming}>
              Done cooking
            </button>
          </div>
        )}
      </section>

      <nav className="cook__nav" aria-label="Steps">
        <button type="button" className="cook__arrow squish" aria-label="Previous step" disabled={page === 0} onClick={back}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <button type="button" className="cook__arrow cook__arrow--next squish" aria-label="Next step" disabled={page === pages - 1} onClick={next}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m9 5 7 7-7 7" />
          </svg>
        </button>
      </nav>

      {steaming && (
        <div className="cook__steam" role="status">
          <svg width="160" height="170" viewBox="0 0 160 170" aria-hidden="true">
            <path className="puff puff--1" d="M60 70c-8-10 8-16 0-28s8-18 0-28" />
            <path className="puff puff--2" d="M80 70c-8-10 8-16 0-28s8-18 0-28" />
            <path className="puff puff--3" d="M100 70c-8-10 8-16 0-28s8-18 0-28" />
            <path d="M30 90h100v30a26 26 0 0 1-26 26H56a26 26 0 0 1-26-26Z" fill="var(--accent)" />
            <rect x="22" y="82" width="116" height="12" rx="6" fill="var(--accent)" />
          </svg>
          <strong>Bon appétit!</strong>
        </div>
      )}
    </main>
  )
}
