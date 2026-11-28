import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { nameKey, sectionName } from '../../lib/groceries'
import type { ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import type { Recipe } from '../../lib/recipe-book'
import { planListChanges, shoppingLines, type Memory, type ShoppingLine } from '../../lib/recipes'
import { useToast } from '../../lib/toast-context'
import { useLiveList } from '../../lib/useLiveList'
import { useGroceryListId, useGroceryMemory } from '../groceries/useGroceries'

const FLY_MS = 700

/**
 * The recipe's ingredients with everything ticked. Tap off what's already at
 * home, and the rest goes on the grocery list, sorted into shop sections.
 */
export function AddToGroceries({ recipe, factor, onClose }: { recipe: Recipe; factor: number; onClose: () => void }) {
  const { id, failed } = useGroceryListId()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // On the page body, so the recipe page's slide-in can't move it.
  return createPortal(
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet add-sheet rise" role="dialog" aria-modal="true" aria-label="Add to Groceries" onClick={(e) => e.stopPropagation()}>
        {id ? (
          <AddList listId={id} recipe={recipe} factor={factor} onClose={onClose} />
        ) : (
          <p className="screen__lead">{failed ? "We couldn't open the grocery list. Check the connection and try again." : 'Opening the grocery list…'}</p>
        )}
      </div>
    </div>,
    document.body,
  )
}

function AddList({ listId, recipe, factor, onClose }: { listId: string; recipe: Recipe; factor: number; onClose: () => void }) {
  const { api, data } = useReady()
  const toast = useToast()
  const list = useLiveList(listId)
  const { memory } = useGroceryMemory()
  const [chosen, setChosen] = useState<Map<string, boolean>>(new Map())
  const [cleared, setCleared] = useState<Set<string>>(new Set())
  const [flying, setFlying] = useState(false)

  const remembered = useMemo(
    () =>
      new Map<string, Memory>(
        memory.map((m) => [m.name_key, { section: m.section, usually_at_home: !!m.usually_at_home && !cleared.has(m.name_key) }]),
      ),
    [memory, cleared],
  )
  const lines = useMemo(() => shoppingLines(recipe.ingredients, factor, remembered), [recipe.ingredients, factor, remembered])
  const onList = useMemo(() => new Set(list.items.filter((i) => i.got < i.quantity).map((i) => nameKey(i.name))), [list.items])

  const ticked = (line: ShoppingLine) => chosen.get(line.key) ?? !line.atHome
  const toggle = (line: ShoppingLine) => setChosen((c) => new Map(c).set(line.key, !ticked(line)))
  const kept = lines.filter(ticked)
  const groceriesOn = data.modules.some((m) => m.module_key === 'groceries' && m.enabled)

  const notUsually = (line: ShoppingLine) => {
    setCleared((c) => new Set(c).add(line.key))
    setChosen((c) => new Map(c).set(line.key, true))
    api.setUsuallyAtHome(line.key, false).catch(() => {
      // It'll just be suggested as "at home" again next time.
    })
  }

  const add = () => {
    const changes = planListChanges(kept, list.items, recipe.title)
    const added: string[] = []
    const before: ListItem[] = []
    for (const change of changes) {
      if (change.kind === 'add') {
        const { name, quantity, unit, section } = change.line
        added.push(list.add({ name, quantity, unit, note: change.note, section }))
      } else if (change.kind === 'top_up') {
        const item = list.items.find((i) => i.id === change.id)
        if (item) before.push(item)
        list.change(change.id, { quantity: change.quantity, unit: change.unit, note: change.note })
      }
    }
    const skipped = lines.filter((l) => !ticked(l)).map(({ name, section }) => ({ name, section }))
    api.rememberSkipped(skipped).catch(() => {
      // Without signal the skips simply aren't counted this time.
    })

    const count = added.length + before.length
    setFlying(true)
    window.setTimeout(() => {
      onClose()
      toast(count ? `Added ${count} to Groceries` : 'All of it is already on the list', {
        action: count
          ? {
              label: 'Undo',
              onClick: () => {
                for (const id of added) list.remove(id)
                list.restore(before)
              },
            }
          : undefined,
      })
    }, FLY_MS)
  }

  return (
    <>
      <div>
        <h2 className="add-sheet__title">Add to Groceries</h2>
        <p className="screen__lead">Tap off what you already have at home.</p>
      </div>

      {lines.length === 0 ? (
        <p className="screen__lead">This recipe has no ingredients yet.</p>
      ) : (
        <ul className="add-sheet__rows">
          {lines.map((line, i) => {
            const on = ticked(line)
            return (
              <li
                key={line.key}
                className={`add-row${on ? '' : ' add-row--off'}${flying && on ? ' add-row--fly' : ''}`}
                style={{ animationDelay: `${i * 45}ms` }}
              >
                <button type="button" className="add-row__tick" aria-pressed={on} aria-label={`${on ? 'Buy' : 'Skip'} ${line.name}`} onClick={() => toggle(line)}>
                  <span className="add-row__box" aria-hidden="true">
                    {on ? '✓' : ''}
                  </span>
                  <span className="add-row__name">
                    {line.name}
                    {(line.unit || line.quantity > 1) && <small> {line.unit ?? `× ${line.quantity}`}</small>}
                  </span>
                  <span className="add-row__where">
                    {onList.has(line.key) ? 'on the list' : !on && line.atHome ? 'usually at home' : sectionName(line.section)}
                  </span>
                </button>
                {!on && line.atHome && (
                  <button type="button" className="add-row__clear" onClick={() => notUsually(line)} aria-label={`We don't always have ${line.name}`}>
                    ×
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {!groceriesOn && <p className="add-sheet__note">Groceries is switched off at the moment. It can be switched on in Us → Run the nest.</p>}

      <div className="sheet__actions">
        <button type="button" className="button button--quiet" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="button squish" disabled={!kept.length || flying} onClick={add}>
          {kept.length ? `Add ${kept.length} to Groceries` : 'Nothing to add'}
        </button>
      </div>
    </>
  )
}
