import { useEffect, useState } from 'react'
import { ChefBird, HeartNest } from '../../components/ChefBird'
import { useReady } from '../../lib/nest-context'
import { cookingStats, type Recipe } from '../../lib/recipe-book'
import { describeYield, formatAmount, isHeading, scaleFactor } from '../../lib/recipes'
import { lastSeen } from '../../lib/time'
import { AddToGroceries } from './AddToGroceries'
import { recipesRoute, scales, type Go } from './nav'
import { RecipePhoto } from './RecipePhoto'
import { timeLeft, useTimers } from './timers'
import { usePhotoLinks, type RecipeBook } from './useRecipeBook'

/** "Serves" recipes step one serving at a time; the rest double, halve and so on. */
const MULTIPLES = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10]

export function RecipeView({ recipe, book, go }: { recipe: Recipe; book: RecipeBook; go: Go }) {
  const { data } = useReady()
  const links = usePhotoLinks([recipe.photo_path])
  const byServing = recipe.yield_unit === 'servings'
  // Comes back at the size it was last scaled to while the app is open.
  const lastFactor = scales.get(recipe.id) ?? 1
  const [servings, setServings] = useState(recipe.yield_amount * lastFactor)
  const [multiple, setMultiple] = useState(lastFactor)
  const [adding, setAdding] = useState(false)
  const timers = useTimers()

  const wanted = byServing ? servings : recipe.yield_amount * multiple
  const factor = scaleFactor(recipe.yield_amount, wanted)
  useEffect(() => {
    scales.set(recipe.id, factor)
  }, [recipe.id, factor])
  const at = Math.max(0, MULTIPLES.indexOf(multiple))
  const fewer = () => (byServing ? setServings((s) => Math.max(1, Math.ceil(s) - 1)) : setMultiple(MULTIPLES[Math.max(0, at - 1)]))
  const more = () => (byServing ? setServings((s) => Math.min(99, Math.floor(s) + 1)) : setMultiple(MULTIPLES[Math.min(MULTIPLES.length - 1, at + 1)]))
  const canFewer = byServing ? servings > 1 : at > 0
  const canMore = byServing ? servings < 99 : at < MULTIPLES.length - 1

  const writer = data.members.find((m) => m.id === recipe.created_by)
  const hearts = book.book.hearts.filter((h) => h.recipe_id === recipe.id)
  const mine = hearts.some((h) => h.profile_id === data.me.id)
  const cooked = cookingStats(book.book.cooked, recipe.id)

  return (
    <main className="screen recipe rise">
      <button type="button" className="recipes__back" onClick={() => go(recipesRoute())}>
        ‹ Recipes
      </button>

      <RecipePhoto id={recipe.id} url={recipe.photo_path ? links[recipe.photo_path] : null} className="recipe__photo" />

      <header className="recipe__head">
        <h1 className="screen__title">{recipe.title}</h1>
        <div className="recipe__byline">
          {writer && (
            <>
              <ChefBird bird={writer.avatar} size={34} />
              <span>by {writer.display_name}</span>
            </>
          )}
          {recipe.minutes ? <span className="recipe__pill">{recipe.minutes} min</span> : null}
          {cooked.times > 0 && (
            <span className="recipe__pill">
              Made {cooked.times === 1 ? 'once' : `${cooked.times} times`}, last {lastSeen(cooked.last)}
            </span>
          )}
        </div>
        {recipe.tags.length > 0 && (
          <ul className="recipe__tags" aria-label="Tags">
            {recipe.tags.map((t) => (
              <li key={t} className="recipe-chip">
                {t}
              </li>
            ))}
          </ul>
        )}
      </header>

      {timers.length > 0 && (
        <button type="button" className="recipe__timers squish" onClick={() => go(recipesRoute(recipe.id, 'cook'))}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true">
            <circle cx="12" cy="13" r="8" />
            <path d="M12 9v4l2 2M9 2h6" />
          </svg>
          {timers.map((t) => `${t.label} ${timeLeft(t)}`).join(' · ')}
        </button>
      )}

      <div className="recipe__go">
        <button type="button" className="button squish" onClick={() => go(recipesRoute(recipe.id, 'cook'))}>
          Start cooking
        </button>
        <button type="button" className="button button--soft squish" onClick={() => setAdding(true)} disabled={!recipe.ingredients.length}>
          Add to Groceries
        </button>
      </div>

      <div className="recipe__actions">
        <button
          type="button"
          className={`recipe__heart squish ${mine ? 'recipe__heart--on' : ''}`}
          aria-pressed={mine}
          onClick={() => book.toggleHeart(recipe.id)}
        >
          {hearts.length >= 2 ? <HeartNest size={24} /> : <span aria-hidden="true">{mine ? '♥' : '♡'}</span>}
          {mine ? 'Loved' : 'Love this'}
        </button>
        <button type="button" className="button button--soft squish" onClick={() => go(recipesRoute(recipe.id, 'edit'))}>
          Edit
        </button>
      </div>

      <section className="panel recipe__ingredients" aria-label="Ingredients">
        <div className="recipe__scale">
          <span className="panel__label">Ingredients</span>
          <div className="stepper stepper--small">
            <button type="button" className="stepper__button squish" aria-label="Make less" disabled={!canFewer} onClick={fewer}>
              −
            </button>
            <span className="stepper__value" aria-live="polite">
              {describeYield(wanted, recipe.yield_unit)}
              {!byServing && multiple !== 1 && <small> (× {multiple})</small>}
            </span>
            <button type="button" className="stepper__button squish" aria-label="Make more" disabled={!canMore} onClick={more}>
              +
            </button>
          </div>
        </div>
        {recipe.ingredients.length === 0 ? (
          <p className="recipe__quiet">No ingredients yet.</p>
        ) : (
          <ul className="recipe__lines">
            {recipe.ingredients.map((line, i) =>
              isHeading(line) ? (
                <li key={i} className="recipe__group">
                  {line.heading}
                </li>
              ) : (
                <li key={i}>
                  {formatAmount(line, factor) && <b>{formatAmount(line, factor)} </b>}
                  {line.name}
                  {line.note && <span className="recipe__note">, {line.note}</span>}
                </li>
              ),
            )}
          </ul>
        )}
      </section>

      {recipe.steps.length > 0 && (
        <section className="panel" aria-label="Method">
          <span className="panel__label">Method</span>
          <ol className="recipe__steps">
            {recipe.steps.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </section>
      )}

      {(recipe.notes || recipe.source) && (
        <section className="panel" aria-label="Notes">
          <span className="panel__label">Notes</span>
          {recipe.notes && <p className="recipe__notes">{recipe.notes}</p>}
          {recipe.source && <p className="recipe__quiet">From {recipe.source}</p>}
        </section>
      )}
      {adding && <AddToGroceries recipe={recipe} factor={factor} onClose={() => setAdding(false)} />}
    </main>
  )
}
