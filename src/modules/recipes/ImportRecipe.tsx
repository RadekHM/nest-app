import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { useReady } from '../../lib/nest-context'
import { useToast } from '../../lib/toast-context'
import { shrinkPhoto } from '../../lib/photo'
import { IMPORT_TROUBLE, photoToBase64, queueImports, type ImportedRecipe } from '../../lib/recipe-import'
import { recipesRoute, type Go } from './nav'

const MAX_PHOTOS = 4
const NOT_READ = 'That recipe couldn’t be read. Try it again from Recipes.'

/** "+ New": write it, or bring it in from a photo or a link. */
export function NewRecipeSheet({ go, onClose }: { go: Go; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const choices = [
    { label: 'Write it', hint: 'Type it in, or paste it', to: recipesRoute(crypto.randomUUID(), 'new'), icon: <path d="M5 19l1-4L16 5l3 3L9 18Zm9-12 3 3" /> },
    {
      label: 'From a photo',
      hint: 'Of a notebook or cookbook page',
      to: recipesRoute('import', 'photo'),
      icon: (
        <>
          <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
          <circle cx="12" cy="13" r="3.5" />
        </>
      ),
    },
    {
      label: 'From a link',
      hint: 'Any recipe website',
      to: recipesRoute('import', 'link'),
      icon: (
        <>
          <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
          <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
        </>
      ),
    },
  ]

  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet new-sheet rise" role="dialog" aria-modal="true" aria-label="New recipe" onClick={(e) => e.stopPropagation()}>
        <h2 className="new-sheet__title">New recipe</h2>
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            className="new-sheet__choice squish"
            onClick={() => {
              onClose()
              go(c.to)
            }}
          >
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {c.icon}
            </svg>
            <span>
              <strong>{c.label}</strong>
              <small>{c.hint}</small>
            </span>
          </button>
        ))}
        <button type="button" className="button button--quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>,
    document.body,
  )
}

interface Picked {
  id: number
  file: File
  url: string
}

let picked = 0

const READING_WORDS = {
  photo: ['Reading the notebook…', 'Working out the amounts…', 'Tidying up the method…', 'Nearly there…'],
  link: ['Opening the page…', 'Reading the recipe…', 'Nearly there…'],
}

/** Bringing recipes in from notebook photos or a link. */
export function ImportRecipe({ mode, go }: { mode: 'photo' | 'link'; go: Go }) {
  const { api } = useReady()
  const toast = useToast()
  const [photos, setPhotos] = useState<Picked[]>([])
  const [link, setLink] = useState('')
  const [reading, setReading] = useState(false)
  const [trouble, setTrouble] = useState<string | null>(null)
  const [found, setFound] = useState<ImportedRecipe[] | null>(null)
  const [ready, setReady] = useState<boolean | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const photosRef = useRef(photos)
  useEffect(() => {
    photosRef.current = photos
  }, [photos])

  useEffect(() => {
    let alive = true
    void api.recipeImportReady().then((r) => alive && setReady(r))
    return () => {
      alive = false
    }
  }, [api])

  // The previews are made on the phone; let them go when leaving.
  useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  const here = useRef(true)
  useEffect(() => {
    here.current = true
    return () => {
      here.current = false
    }
  }, [])

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith('image/'))
    e.target.value = ''
    setTrouble(null)
    const added = files.slice(0, MAX_PHOTOS - photos.length).map((file) => ({ id: ++picked, file, url: URL.createObjectURL(file) }))
    setPhotos((now) => [...now, ...added])
  }

  const removePhoto = (i: number) =>
    setPhotos((now) => {
      URL.revokeObjectURL(now[i].url)
      return now.filter((_, j) => j !== i)
    })

  const open = (recipes: ImportedRecipe[]) => {
    const first = queueImports(recipes, mode)
    if (first) go(recipesRoute(first, 'new'))
  }

  // She went to do something else meanwhile: put them in line, and say so.
  const leaveReady = (recipes: ImportedRecipe[]) => {
    const first = queueImports(recipes, mode)
    if (!first) return
    toast(recipes.length === 1 ? `${recipes[0].title} is ready to check` : `${recipes.length} recipes are ready to check`, {
      action: { label: 'Check', onClick: () => go(recipesRoute(first, 'new')) },
    })
  }

  const read = async () => {
    setTrouble(null)
    setReading(true)
    try {
      let result
      if (mode === 'photo') {
        let shrunk: string[]
        try {
          shrunk = await Promise.all(photos.map(async (p) => photoToBase64(await shrinkPhoto(p.file))))
        } catch {
          setTrouble('One of those photos couldn’t be opened. Try taking it again.')
          return
        }
        result = await api.importRecipe({ action: 'photo', photos: shrunk })
      } else {
        result = await api.importRecipe({ action: 'link', url: withScheme(link) })
      }
      if (!here.current) {
        if (result.ok) leaveReady(result.recipes)
        else toast(NOT_READ)
      } else if (!result.ok) setTrouble(IMPORT_TROUBLE[result.reason])
      else if (result.recipes.length === 1) open(result.recipes)
      else setFound(result.recipes)
    } catch {
      if (here.current) setTrouble(IMPORT_TROUBLE.offline)
      else toast(NOT_READ)
    } finally {
      setReading(false)
    }
  }

  if (found) return <PickRecipes recipes={found} onBack={() => setFound(null)} onPick={open} />

  const photoBlocked = mode === 'photo' && ready === false
  const canRead = mode === 'photo' ? photos.length > 0 && !photoBlocked : link.trim().length > 3

  return (
    <main className="screen import rise">
      <button type="button" className="recipes__back" onClick={() => go(recipesRoute())}>
        ‹ Recipes
      </button>
      <h1 className="screen__title">{mode === 'photo' ? 'From a photo' : 'From a link'}</h1>

      {reading ? (
        <ReadingBird words={READING_WORDS[mode]} />
      ) : mode === 'photo' ? (
        <>
          <p className="screen__lead">Lay the page flat in good light. A recipe over two pages? Add both, in order.</p>
          {photoBlocked && <p className="import__trouble">{IMPORT_TROUBLE.not_set_up}</p>}
          <ul className="import__photos" aria-label="Photos to read">
            {photos.map((p, i) => (
              <li key={p.id}>
                <img src={p.url} alt={`Page ${i + 1}`} />
                <button type="button" className="import__remove" aria-label={`Remove page ${i + 1}`} onClick={() => removePhoto(i)}>
                  ×
                </button>
              </li>
            ))}
            {photos.length < MAX_PHOTOS && (
              <li>
                <button type="button" className="import__add squish" onClick={() => input.current?.click()} disabled={photoBlocked}>
                  <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                    <path d="M4 8h3l2-3h6l2 3h3v11H4Z" />
                    <path d="M12 10v6M9 13h6" />
                  </svg>
                  {photos.length ? 'Add a page' : 'Take or choose a photo'}
                </button>
              </li>
            )}
          </ul>
          <input ref={input} className="visually-hidden" type="file" accept="image/*" multiple aria-label="Choose photos" onChange={addPhotos} />
        </>
      ) : (
        <>
          <p className="screen__lead">Paste the address of the recipe page. English and Turkish recipes both work.</p>
          <label className="field">
            Recipe link
            <input
              type="url"
              inputMode="url"
              value={link}
              onChange={(e) => {
                setLink(e.target.value)
                setTrouble(null)
              }}
              onKeyDown={(e) => e.key === 'Enter' && canRead && void read()}
              placeholder="https://"
              autoFocus
            />
          </label>
        </>
      )}

      {trouble && !reading && (
        <p className="import__trouble" role="alert">
          {trouble}
        </p>
      )}

      {!reading && (
        <button type="button" className="button squish import__read" disabled={!canRead} onClick={() => void read()}>
          Read it
        </button>
      )}
    </main>
  )
}

/** "www.site.com/x" works too. */
const withScheme = (link: string) => (/^https?:\/\//i.test(link.trim()) ? link.trim() : `https://${link.trim()}`)

const howMany = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function PickRecipes({ recipes, onBack, onPick }: { recipes: ImportedRecipe[]; onBack: () => void; onPick: (r: ImportedRecipe[]) => void }) {
  const [chosen, setChosen] = useState(() => new Set(recipes.map((_, i) => i)))
  const toggle = (i: number) =>
    setChosen((now) => {
      const next = new Set(now)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })

  return (
    <main className="screen import rise">
      <button type="button" className="recipes__back" onClick={onBack}>
        ‹ Back
      </button>
      <h1 className="screen__title">We found {recipes.length} recipes</h1>
      <p className="screen__lead">Pick the ones to keep. You'll check each one before it goes in the book.</p>
      <ul className="import__found">
        {recipes.map((r, i) => (
          <li key={i}>
            <label className="import__pick">
              <input type="checkbox" checked={chosen.has(i)} onChange={() => toggle(i)} />
              <span>
                <strong>{r.title}</strong>
                <small>
                  {howMany(r.ingredients.filter((l) => !l.trim().endsWith(':')).length, 'ingredient')}
                  {r.steps.length ? `, ${howMany(r.steps.length, 'step')}` : ''}
                </small>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="button squish import__read"
        disabled={!chosen.size}
        onClick={() => onPick(recipes.filter((_, i) => chosen.has(i)))}
      >
        {chosen.size === 1 ? 'Check it' : `Check ${chosen.size} recipes`}
      </button>
    </main>
  )
}

/** A bird in reading glasses going over a notebook, while the reader works. */
function ReadingBird({ words }: { words: string[] }) {
  const [at, setAt] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setAt((n) => Math.min(n + 1, words.length - 1)), 4000)
    return () => window.clearInterval(timer)
  }, [words.length])

  return (
    <div className="reading" role="status" aria-live="polite">
      <svg width="200" height="162" viewBox="0 0 160 130" aria-hidden="true">
        <g className="reading__book">
          <path d="M20 96c18-8 40-8 60 0 20-8 42-8 60 0v20c-18-8-40-8-60 0-20-8-42-8-60 0Z" fill="#fffdf7" stroke="#c9b48a" strokeWidth="2" />
          <path d="M80 96v20" stroke="#c9b48a" strokeWidth="2" />
          <path className="reading__line" d="M32 100h36M32 106h30M92 100h36M92 106h26" stroke="#9aa59d" strokeWidth="2" strokeLinecap="round" />
        </g>
        <g className="reading__bird">
          <circle cx="80" cy="56" r="26" fill="#c9a46a" />
          <path d="M104 58l12 5-12 5Z" fill="#e8a33d" />
          <circle cx="72" cy="52" r="7" fill="none" stroke="#23302a" strokeWidth="2.5" />
          <circle cx="90" cy="52" r="7" fill="none" stroke="#23302a" strokeWidth="2.5" />
          <path d="M79 52h4" stroke="#23302a" strokeWidth="2.5" />
          <circle className="reading__eye" cx="73" cy="54" r="2.4" fill="#23302a" />
          <circle className="reading__eye" cx="91" cy="54" r="2.4" fill="#23302a" />
          <path d="M60 74c6 8 34 8 40 0" stroke="#a9874f" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      </svg>
      <p className="reading__words" key={at}>
        {words[at]}
      </p>
      <small>This takes about half a minute. You can do something else meanwhile; we’ll tell you when it’s ready.</small>
    </div>
  )
}
