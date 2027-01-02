import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { useReady } from '../../lib/nest-context'
import { shrinkPhoto } from '../../lib/photo'
import { diffRecipe, NEW_RECIPE, parseTags, type Recipe, type RecipeFields } from '../../lib/recipe-book'
import { pendingImports, translatedFrom, type PendingImport } from '../../lib/recipe-import'
import { ingredientsToText, parseIngredients, parseSteps, splitPastedRecipe, type YieldUnit } from '../../lib/recipes'
import { useToast } from '../../lib/toast-context'
import { recipesRoute, type Go } from './nav'
import { RecipePhoto } from './RecipePhoto'
import { usePhotoLinks, type RecipeBook } from './useRecipeBook'

const SAVE_AFTER_MS = 700

const YIELD_UNITS: { key: YieldUnit; label: string }[] = [
  { key: 'servings', label: 'servings' },
  { key: 'pieces', label: 'pieces' },
  { key: 'g', label: 'g' },
  { key: 'kg', label: 'kg' },
  { key: 'ml', label: 'ml' },
  { key: 'dl', label: 'dl' },
  { key: 'l', label: 'litres' },
]

/** What's in the boxes, exactly as typed. */
interface Draft {
  title: string
  yieldAmount: string
  yieldUnit: YieldUnit
  minutes: string
  ingredients: string
  steps: string
  notes: string
  tags: string
  source: string
  photo_path: string | null
}

const toDraft = (r: RecipeFields): Draft => ({
  title: r.title,
  yieldAmount: String(r.yield_amount).replace('.', ','),
  yieldUnit: r.yield_unit,
  minutes: r.minutes ? String(r.minutes) : '',
  ingredients: ingredientsToText(r.ingredients),
  steps: r.steps.join('\n'),
  notes: r.notes ?? '',
  tags: r.tags.join(', '),
  source: r.source ?? '',
  photo_path: r.photo_path,
})

const fieldsOf = (r: Recipe): RecipeFields => ({
  title: r.title,
  yield_amount: r.yield_amount,
  yield_unit: r.yield_unit,
  minutes: r.minutes,
  ingredients: r.ingredients,
  steps: r.steps,
  notes: r.notes,
  tags: r.tags,
  photo_path: r.photo_path,
  source: r.source,
})

/** The boxes as a recipe. A box that doesn't make sense keeps its last good value. */
function fromDraft(d: Draft, before: RecipeFields): RecipeFields {
  const amount = Number(d.yieldAmount.replace(',', '.'))
  const minutes = Number(d.minutes)
  return {
    title: d.title.trim().replace(/\s+/g, ' ').slice(0, 80) || before.title,
    yield_amount: amount > 0 && amount <= 10000 ? amount : before.yield_amount,
    yield_unit: d.yieldUnit,
    minutes: d.minutes.trim() === '' ? null : minutes >= 1 && minutes <= 2880 ? Math.round(minutes) : before.minutes,
    ingredients: parseIngredients(d.ingredients, before.ingredients),
    steps: parseSteps(d.steps),
    notes: d.notes.trim().slice(0, 4000) || null,
    tags: parseTags(d.tags),
    source: d.source.trim().slice(0, 300) || null,
    photo_path: d.photo_path,
  }
}

/**
 * Writing or changing a recipe. Everything saves by itself a moment after
 * you stop typing (and when you leave), so there's no Save button to miss.
 * A new recipe is created once it has a title. An imported one comes in
 * filled, with a note on what to check.
 */
export function RecipeEdit({ id, book, go }: { id: string; book: RecipeBook; go: Go }) {
  const { api, data } = useReady()
  const toast = useToast()
  const existing = book.book.recipes.find((r) => r.id === id)
  const [isNew] = useState(!existing)
  const [imported] = useState<PendingImport | undefined>(() => (existing ? undefined : pendingImports.get(id)))
  const [draft, setDraft] = useState<Draft>(() => toDraft(existing ? fieldsOf(existing) : (imported?.fields ?? NEW_RECIPE)))
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const photoInput = useRef<HTMLInputElement>(null)
  const links = usePhotoLinks([draft.photo_path])

  // What the server has (or will have, once the outbox is sent).
  const savedRef = useRef<RecipeFields | null>(existing ? fieldsOf(existing) : null)
  const draftRef = useRef(draft)
  const timer = useRef<number | null>(null)

  const bookRef = useRef(book)
  useEffect(() => {
    bookRef.current = book
  })

  const save = useRef(() => {
    timer.current = null
    const before = savedRef.current
    const fields = fromDraft(draftRef.current, before ?? NEW_RECIPE)
    if (!fields.title) return
    if (!before) {
      bookRef.current.create(id, fields)
    } else {
      const patch = diffRecipe(before, fields)
      if (Object.keys(patch).length) bookRef.current.update(id, patch)
    }
    savedRef.current = fields
  })

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch }
      draftRef.current = next
      return next
    })
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => save.current(), SAVE_AFTER_MS)
  }

  // Leaving the screen saves straight away.
  useEffect(
    () => () => {
      if (timer.current) {
        window.clearTimeout(timer.current)
        save.current()
      }
    },
    [],
  )

  // An import is saved like any change, so it isn't lost if she wanders off.
  useEffect(() => {
    if (!imported) return
    if (!timer.current) timer.current = window.setTimeout(() => save.current(), SAVE_AFTER_MS)
    return () => {
      pendingImports.delete(id)
    }
  }, [id, imported])

  const done = () => {
    if (timer.current) window.clearTimeout(timer.current)
    save.current()
    if (imported?.next) go(recipesRoute(imported.next, 'new'))
    else go(savedRef.current ? recipesRoute(id) : recipesRoute())
  }

  // Back from an import goes to the book; any others wait there to be checked.
  const back = () => {
    if (!imported) return done()
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    save.current()
    go(recipesRoute())
  }

  const fillFromPaste = () => {
    const split = splitPastedRecipe(pasted)
    change({
      title: draft.title.trim() ? draft.title : split.title,
      ingredients: ingredientsToText(split.ingredients),
      steps: split.steps.join('\n'),
    })
    setPasting(false)
    setPasted('')
    toast('Filled in. Have a look and fix anything that landed in the wrong box.')
  }

  const pickPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const old = draftRef.current.photo_path
    const local = URL.createObjectURL(file)
    setPreview(local)
    setUploading(true)
    try {
      const photo = await shrinkPhoto(file)
      const path = `${data.me.household_id}/${id}-${Date.now().toString(36)}.jpg`
      await api.uploadRecipePhoto(path, photo)
      change({ photo_path: path })
      if (old) void api.removeRecipePhoto(old)
    } catch {
      setPreview(null)
      toast("The photo didn't upload. It needs signal, so try again in a moment.")
    } finally {
      setUploading(false)
      URL.revokeObjectURL(local)
    }
  }

  const remove = () => {
    if (timer.current) window.clearTimeout(timer.current)
    timer.current = null
    if (savedRef.current) {
      const title = savedRef.current.title
      book.archive(id)
      toast(`${title} deleted`, { action: { label: 'Undo', onClick: () => book.restore(id) } })
    }
    savedRef.current = null
    go(recipesRoute())
  }

  return (
    <main className="screen recipe-edit rise">
      <div className="recipe-edit__bar">
        <button type="button" className="recipes__back" onClick={back}>
          ‹ {isNew ? 'Recipes' : 'Back'}
        </button>
        <button type="button" className="button squish" onClick={done}>
          {imported?.next ? 'Next recipe' : 'Done'}
        </button>
      </div>

      <h1 className="screen__title">{imported ? 'Check the recipe' : isNew ? 'New recipe' : 'Edit recipe'}</h1>

      {imported && <ImportNote imported={imported} />}

      {isNew && !imported && !pasting && (
        <button type="button" className="button button--soft squish" onClick={() => setPasting(true)}>
          Paste a whole recipe
        </button>
      )}
      {pasting && (
        <div className="panel">
          <label className="field">
            Paste it here
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={8}
              placeholder={'Pancakes\n3 eggs\n5 dl milk\n…\nWhisk the eggs and milk…'}
            />
          </label>
          <div className="sheet__actions">
            <button type="button" className="button button--quiet" onClick={() => setPasting(false)}>
              Cancel
            </button>
            <button type="button" className="button squish" disabled={!pasted.trim()} onClick={fillFromPaste}>
              Fill in the boxes
            </button>
          </div>
        </div>
      )}

      <label className="field">
        Name
        <input
          value={draft.title}
          onChange={(e) => change({ title: e.target.value })}
          placeholder="Like Mum's lasagne"
          maxLength={80}
          autoFocus={isNew && !imported}
        />
      </label>

      <div className="recipe-edit__photo">
        <RecipePhoto id={id} url={draft.photo_path ? links[draft.photo_path] : null} preview={preview} className="recipe-edit__picture" />
        <button type="button" className="button button--soft squish" disabled={uploading} onClick={() => photoInput.current?.click()}>
          {uploading ? 'Uploading…' : draft.photo_path ? 'Change photo' : 'Add a photo'}
        </button>
        <input ref={photoInput} className="visually-hidden" type="file" accept="image/*" aria-label="Choose a photo" onChange={pickPhoto} />
      </div>

      <div className="recipe-edit__row">
        <label className="field">
          Makes
          <input
            inputMode="decimal"
            value={draft.yieldAmount}
            onChange={(e) => change({ yieldAmount: e.target.value })}
            aria-label="How much it makes"
          />
        </label>
        <label className="field">
          <span className="visually-hidden">Unit</span>
          <span aria-hidden="true">&nbsp;</span>
          <select value={draft.yieldUnit} onChange={(e) => change({ yieldUnit: e.target.value as YieldUnit })} aria-label="Unit">
            {YIELD_UNITS.map((u) => (
              <option key={u.key} value={u.key}>
                {u.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Minutes
          <input inputMode="numeric" value={draft.minutes} onChange={(e) => change({ minutes: e.target.value.replace(/\D/g, '') })} placeholder="30" />
        </label>
      </div>

      <label className="field">
        Ingredients
        <textarea
          value={draft.ingredients}
          onChange={(e) => change({ ingredients: e.target.value })}
          rows={8}
          placeholder={'For the dough:\n500 g flour\n2 eggs\n1 tsp salt'}
        />
        <small className="field__hint">One per line, like on paper. End a line with “:” to start a group.</small>
      </label>

      <label className="field">
        Method
        <textarea value={draft.steps} onChange={(e) => change({ steps: e.target.value })} rows={8} placeholder={'Heat the oven to 200°C.\nMix the flour and salt.'} />
        <small className="field__hint">One step per line.</small>
      </label>

      <label className="field">
        Tags
        <input value={draft.tags} onChange={(e) => change({ tags: e.target.value })} placeholder="Dinner, Quick" />
        <small className="field__hint">Separate them with commas.</small>
      </label>

      <label className="field">
        Notes
        <textarea value={draft.notes} onChange={(e) => change({ notes: e.target.value })} rows={3} placeholder="Tips, swaps, what to serve it with" />
      </label>

      <label className="field">
        Where it's from
        <input value={draft.source} onChange={(e) => change({ source: e.target.value })} placeholder="My notepad, a cookbook, a friend" maxLength={300} />
      </label>

      {existing && (
        <button type="button" className="button button--quiet recipe-edit__delete" onClick={remove}>
          Delete recipe
        </button>
      )}
    </main>
  )
}

/** What came in, and what to look at before going on. */
function ImportNote({ imported }: { imported: PendingImport }) {
  const language = translatedFrom(imported.fields.notes)
  return (
    <div className="panel import-note" role="note">
      <strong>
        {imported.from === 'photo' ? 'Read from your photo' : 'Read from the link'}
        {imported.count > 1 ? `, recipe ${imported.index} of ${imported.count}` : ''}
      </strong>
      <span>
        Check it over and fix anything that came out wrong.
        {language ? ` It was translated from ${language}; the original is at the end of Notes.` : ''}
      </span>
      {imported.unsure.length > 0 && (
        <>
          <span>Have a closer look at these:</span>
          <ul className="import-note__unsure">
            {imported.unsure.map((u) => (
              <li key={u}>{u}</li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
