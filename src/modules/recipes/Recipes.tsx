import { useMemo, useState } from 'react'
import { HeartNest } from '../../components/ChefBird'
import { HatchingChick } from '../../components/HatchingChick'
import { allTags, bookOrder, pickSurprise, type Recipe } from '../../lib/recipe-book'
import { pendingImports } from '../../lib/recipe-import'
import { describeYield, matchesSearch } from '../../lib/recipes'
import { useToast } from '../../lib/toast-context'
import { CookMode } from './CookMode'
import { ImportRecipe, NewRecipeSheet } from './ImportRecipe'
import { recipesRoute, type Go } from './nav'
import { RecipeEdit } from './RecipeEdit'
import { RecipePhoto } from './RecipePhoto'
import { RecipeView } from './RecipeView'
import { usePhotoLinks, useRecipeBook, type RecipeBook } from './useRecipeBook'
import './Recipes.css'

export function Recipes({ sub, go }: { sub: string[]; go: Go }) {
  const toast = useToast()
  const book = useRecipeBook(() => toast("Someone changed that at the same time. Here's the latest."))
  const [id, page] = sub

  if (!id) return <RecipeList book={book} go={go} />
  if (id === 'import') return <ImportRecipe key={page} mode={page === 'link' ? 'link' : 'photo'} go={go} />
  // A new recipe opens straight away, even without signal.
  if (page === 'new') return <RecipeEdit key={id} id={id} book={book} go={go} />

  const recipe = book.book.recipes.find((r) => r.id === id)
  if (recipe && page === 'edit') return <RecipeEdit key={id} id={id} book={book} go={go} />
  if (recipe && page === 'cook') return <CookMode recipe={recipe} book={book} go={go} />
  if (recipe) return <RecipeView recipe={recipe} book={book} go={go} />
  return (
    <main className="screen rise">
      <button type="button" className="recipes__back" onClick={() => go(recipesRoute())}>
        ‹ Recipes
      </button>
      <p className="screen__lead">{book.loaded ? "We couldn't find that recipe. It may have been deleted." : 'Opening the recipe…'}</p>
    </main>
  )
}

const LOVED = '♥ Loved'

function RecipeList({ book, go }: { book: RecipeBook; go: Go }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<string | null>(null)
  const recipes = useMemo(() => bookOrder(book.book.recipes), [book.book.recipes])
  const tags = useMemo(() => allTags(recipes), [recipes])
  const links = usePhotoLinks(useMemo(() => recipes.map((r) => r.photo_path), [recipes]))

  const hearts = (r: Recipe) => book.book.hearts.filter((h) => h.recipe_id === r.id).length
  const shown = recipes.filter(
    (r) =>
      matchesSearch(r, query) &&
      (!filter || (filter === LOVED ? hearts(r) > 0 : r.tags.some((t) => t.toLowerCase() === filter.toLowerCase()))),
  )

  const newRecipe = () => go(recipesRoute(crypto.randomUUID(), 'new'))
  const [choosing, setChoosing] = useState(false)
  const [surprise, setSurprise] = useState<Recipe | null>(null)
  // Imported recipes not looked at yet, if she left an import halfway.
  const waiting = [...pendingImports].filter(([pid]) => !book.book.recipes.some((r) => r.id === pid))

  return (
    <main className="screen recipes">
      <header className="recipes__head">
        <div>
          <h1 className="screen__title">Recipes</h1>
          <p className="screen__lead">
            {!book.loaded && !recipes.length
              ? 'Opening the book…'
              : recipes.length === 0
                ? 'Nothing in the book yet'
                : recipes.length === 1
                ? '1 recipe'
                : `${recipes.length} recipes`}
          </p>
        </div>
        <button type="button" className="button squish recipes__new" onClick={() => setChoosing(true)}>
          + New
        </button>
      </header>
      {choosing && <NewRecipeSheet go={go} onClose={() => setChoosing(false)} />}

      {waiting.length > 0 && (
        <div className="panel import__waiting">
          <strong>{waiting.length === 1 ? 'An imported recipe is waiting to be checked' : `${waiting.length} imported recipes are waiting to be checked`}</strong>
          {waiting.map(([pid, w]) => (
            <button key={pid} type="button" className="button button--soft squish" onClick={() => go(recipesRoute(pid, 'new'))}>
              Check {w.fields.title || 'it'}
            </button>
          ))}
        </div>
      )}

      {recipes.length > 1 && (
        <button type="button" className="recipes__surprise squish" onClick={() => setSurprise(pickSurprise(recipes, book.book.cooked))}>
          <svg width="18" height="22" viewBox="0 0 18 22" aria-hidden="true">
            <ellipse cx="9" cy="12" rx="8" ry="9.5" fill="#fbefd9" stroke="#c9a46a" strokeWidth="2" />
            <path d="M4 11l2.5 2 2.5-2.5 2.5 2.5 2.5-2" fill="none" stroke="#c9a46a" strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
          Surprise me
        </button>
      )}
      {surprise && (
        <HatchingChick
          message={`How about ${surprise.title}?`}
          onDone={() => {
            const picked = surprise
            setSurprise(null)
            go(recipesRoute(picked.id))
          }}
        />
      )}

      {recipes.length > 0 && (
        <>
          <label className="visually-hidden" htmlFor="recipe-search">
            Search recipes
          </label>
          <input
            id="recipe-search"
            className="recipes__search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search, like chickpeas or dinner"
            autoComplete="off"
            enterKeyHint="search"
          />
          {(tags.length > 0 || recipes.some((r) => hearts(r) > 0)) && (
            <div className="recipes__chips" role="group" aria-label="Show only">
              {[LOVED, ...tags].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`recipe-chip squish ${filter === t ? 'recipe-chip--on' : ''}`}
                  aria-pressed={filter === t}
                  onClick={() => setFilter((f) => (f === t ? null : t))}
                >
                  {t}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {book.loaded || recipes.length ? (
        recipes.length === 0 ? (
          <EmptyBook onNew={newRecipe} onImport={() => setChoosing(true)} />
        ) : shown.length === 0 ? (
          <p className="recipes__none">Nothing matches{query ? ` “${query.trim()}”` : ''}. Try another word.</p>
        ) : (
          <ul className="recipes__grid stagger" aria-label="Recipes">
            {shown.map((r) => (
              <li key={r.id}>
                <a className="recipe-card squish" href={`#/m/recipes/${r.id}`}>
                  <RecipePhoto id={r.id} url={r.photo_path ? links[r.photo_path] : null} className="recipe-card__photo" />
                  <span className="recipe-card__title">{r.title}</span>
                  <span className="recipe-card__meta">
                    {describeYield(r.yield_amount, r.yield_unit)}
                    {r.minutes ? ` · ${r.minutes} min` : ''}
                  </span>
                  {hearts(r) >= 2 ? (
                    <span className="recipe-card__love">
                      <HeartNest size={26} />
                    </span>
                  ) : hearts(r) === 1 ? (
                    <span className="recipe-card__love" role="img" aria-label="Loved">
                      ♥
                    </span>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </main>
  )
}

function EmptyBook({ onNew, onImport }: { onNew: () => void; onImport: () => void }) {
  return (
    <div className="recipes__empty rise">
      <svg width="140" height="120" viewBox="0 0 140 120" aria-hidden="true">
        <g className="recipes__peek">
          <circle cx="70" cy="40" r="18" fill="#c9a46a" />
          <circle cx="76" cy="36" r="3" fill="#23302a" />
          <path d="M86 40l8 3-8 3Z" fill="#e8a33d" />
        </g>
        <path d="M30 60h80v26a20 20 0 0 1-20 20H50a20 20 0 0 1-20-20Z" fill="var(--accent)" />
        <rect x="24" y="54" width="92" height="10" rx="5" fill="var(--accent)" />
        <path d="M16 70h14M110 70h14" stroke="var(--accent)" strokeWidth="6" strokeLinecap="round" />
      </svg>
      <strong>Your first recipe goes here</strong>
      <span>Start with a favourite from the notepad. One ingredient per line, just like on paper.</span>
      <button type="button" className="button squish" onClick={onNew}>
        Write a recipe
      </button>
      <button type="button" className="button button--soft squish" onClick={onImport}>
        From a photo or a link
      </button>
    </div>
  )
}
