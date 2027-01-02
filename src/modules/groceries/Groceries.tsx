import { useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { BirdAvatar } from '../../components/birds'
import { HatchingChick } from '../../components/HatchingChick'
import { TickBurst } from '../../components/TickBurst'
import type { MemoryRow, PresenceEntry, Profile } from '../../lib/api'
import { describeAmount, guessSection, nameKey, parseEntry, SECTIONS, type Section } from '../../lib/groceries'
import type { ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { useToast } from '../../lib/toast-context'
import { useLiveList } from '../../lib/useLiveList'
import { ItemSheet } from './ItemSheet'
import { ListSheet } from './ListSheet'
import { useGroceryListId, useGroceryMemory, useShoppingLists, type ShoppingLists } from './useGroceries'
import './Groceries.css'

const USUALS = 8
const SUGGESTIONS = 5

export function Groceries() {
  const { id: mainId, failed } = useGroceryListId()
  const shopping = useShoppingLists(mainId)
  if (mainId) {
    const listId = shopping.current ?? mainId
    const name = shopping.lists.find((l) => l.id === listId)?.name ?? 'Groceries'
    // A new key per list starts its live updates, outbox and screen afresh.
    return <GroceryList key={listId} listId={listId} name={name} plain={listId !== mainId} mainId={mainId} shopping={shopping} />
  }
  return (
    <main className="screen rise">
      <h1 className="screen__title">Groceries</h1>
      <p className="screen__lead">{failed ? "We couldn't open the list. Check the connection and try again." : 'Opening the list…'}</p>
    </main>
  )
}

/**
 * One list on screen. The main grocery list has shop sections, suggestions
 * and usuals; our own lists ("plain") are a simple checklist.
 */
function GroceryList({
  listId,
  name,
  plain,
  mainId,
  shopping,
}: {
  listId: string
  name: string
  plain: boolean
  mainId: string
  shopping: ShoppingLists
}) {
  const { data } = useReady()
  const toast = useToast()
  const list = useLiveList(listId, () => toast("Someone changed that at the same time. Here's the latest."))
  const grocery = useGroceryMemory()
  const { memory, refresh } = plain ? { memory: [] as MemoryRow[], refresh: () => {} } : grocery
  const [text, setText] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const [hatching, setHatching] = useState(false)
  const [listSheet, setListSheet] = useState<'new' | 'edit' | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const people = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])
  const toGet = list.items.filter((i) => i.got < i.quantity)
  const basket = list.items.filter((i) => i.got >= i.quantity)
  const anyFound = list.items.some((i) => i.got > 0)
  const remembered = useMemo(() => new Map(memory.map((m) => [m.name_key, m.section])), [memory])

  // The chick hatches when a tick of mine empties the list. Looked at after the
  // list has changed, so the last two ticked in one go count too, and before
  // the next tick can come in (hence the layout effect).
  const ticked = useRef(false)
  const left = toGet.length
  useLayoutEffect(() => {
    if (ticked.current && left === 0) setHatching(true)
    ticked.current = false
  }, [list.items, left])

  const addEntry = (typed: string, section?: Section) => {
    const entry = parseEntry(typed)
    if (!entry) return
    const same = toGet.find((i) => nameKey(i.name) === nameKey(entry.name) && !entry.unit && !i.unit)
    if (same) {
      list.change(same.id, { quantity: Math.min(same.quantity + entry.quantity, 99) })
      toast(`${same.name}: ${Math.min(same.quantity + entry.quantity, 99)} now`)
    } else {
      list.add({ ...entry, note: null, section: plain ? 'other' : (section ?? guessSection(entry.name, remembered)) })
    }
    setText('')
    window.setTimeout(refresh, 1500)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    addEntry(text)
    input.current?.focus()
  }

  const tick = (item: ListItem) => {
    ticked.current = true
    list.change(item.id, { got: item.got + 1 })
  }

  const untick = (item: ListItem) => list.change(item.id, { got: Math.max(item.got - 1, 0) })

  const finish = () => {
    const before = list.items.filter((i) => i.got > 0)
    list.finish()
    toast(left ? `Shopping done! ${left} left for next time` : 'Shopping done!', {
      action: { label: 'Undo', onClick: () => list.restore(before) },
    })
  }

  const remove = (item: ListItem) => {
    list.remove(item.id)
    toast(`${item.name} removed`, { action: { label: 'Undo', onClick: () => list.restore([item]) } })
  }

  const typedKey = nameKey(text)
  const suggestions = typedKey
    ? memory
        .filter((m) => m.name_key.includes(typedKey) && m.name_key !== typedKey)
        .sort((a, b) => Number(b.name_key.startsWith(typedKey)) - Number(a.name_key.startsWith(typedKey)) || b.times_added - a.times_added)
        .slice(0, SUGGESTIONS)
    : []
  const onList = new Set(toGet.map((i) => nameKey(i.name)))
  const usuals = typedKey ? [] : memory.filter((m) => m.times_added >= 2 && !onList.has(m.name_key)).slice(0, USUALS)
  const editingItem = list.items.find((i) => i.id === editing) ?? null

  return (
    <main className="screen groceries">
      <header className="groceries__head">
        <div className="groceries__title">
          <h1 className="screen__title">{name}</h1>
          <p className="screen__lead">{countLine(toGet.length, list.loaded)}</p>
        </div>
        <Presence others={list.others} people={people} />
        {plain && (
          <button type="button" className="groceries__options squish" aria-label={`Change ${name}`} onClick={() => setListSheet('edit')}>
            <DotsIcon />
          </button>
        )}
      </header>

      <ListTabs mainId={mainId} listId={listId} here={toGet.length} shopping={shopping} onNew={() => setListSheet('new')} />

      <form className="groceries__add" onSubmit={submit}>
        <label className="visually-hidden" htmlFor="grocery-add">
          Add to the list
        </label>
        <input
          id="grocery-add"
          ref={input}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={plain ? 'Add something' : 'Add something, like 2 milk'}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={80}
        />
        <button type="submit" className="groceries__add-button squish" aria-label="Add" disabled={!text.trim()}>
          <PlusIcon />
        </button>
        {suggestions.length > 0 && (
          <ul className="groceries__suggest" aria-label="Suggestions">
            {suggestions.map((m) => (
              <li key={m.name_key}>
                <button type="button" onClick={() => addEntry(m.name, m.section)}>
                  {m.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </form>

      {usuals.length > 0 && <Usuals usuals={usuals} onAdd={(m) => addEntry(m.name, m.section)} />}

      {list.waiting > 0 && (
        <p className="groceries__offline" role="status">
          <CloudIcon /> Saved on this phone. It'll send when there's signal.
        </p>
      )}

      {list.loaded && list.items.length === 0 ? (
        <EmptyNest plain={plain} />
      ) : (
        <>
          {plain
            ? toGet.length > 0 && (
                <section className="groceries__section" aria-label="To get">
                  <ul className="groceries__rows">
                    {toGet.map((item) => (
                      <Row key={item.id} item={item} people={people} onTick={() => tick(item)} onTakeBack={() => untick(item)} onEdit={() => setEditing(item.id)} />
                    ))}
                  </ul>
                </section>
              )
            : SECTIONS.map(({ key, name: sectionName }) => {
                const rows = toGet.filter((i) => i.section === key)
                if (!rows.length) return null
                return (
                  <section key={key} className="groceries__section" aria-label={sectionName}>
                    <h2 className="panel__label">{sectionName}</h2>
                    <ul className="groceries__rows">
                      {rows.map((item) => (
                        <Row key={item.id} item={item} people={people} onTick={() => tick(item)} onTakeBack={() => untick(item)} onEdit={() => setEditing(item.id)} />
                      ))}
                    </ul>
                  </section>
                )
              })}

          {basket.length > 0 && (
            <section className="groceries__section groceries__basket" aria-label="In the basket">
              <h2 className="panel__label">In the basket</h2>
              <ul className="groceries__rows">
                {basket.map((item) => (
                  <Row key={item.id} item={item} people={people} inBasket onTick={() => untick(item)} onEdit={() => setEditing(item.id)} />
                ))}
              </ul>
            </section>
          )}

          {anyFound && (
            <button type="button" className="button squish groceries__done" onClick={finish}>
              Done shopping
            </button>
          )}
        </>
      )}

      {editingItem && (
        <ItemSheet
          item={editingItem}
          showSections={!plain}
          onSave={(patch) => list.change(editingItem.id, patch)}
          onRemove={() => remove(editingItem)}
          onClose={() => setEditing(null)}
        />
      )}
      {hatching && <HatchingChick onDone={() => setHatching(false)} />}
      {listSheet === 'new' && (
        <ListSheet
          title="New list"
          onSave={async (listName) => {
            const id = await shopping.create(listName)
            if (!id) toast("That didn't save. Check the connection and try again.")
            return id !== null
          }}
          onClose={() => setListSheet(null)}
        />
      )}
      {listSheet === 'edit' && (
        <ListSheet
          title={`Change ${name}`}
          initial={name}
          onSave={async (listName) => {
            const ok = listName === name || (await shopping.rename(listId, listName))
            if (!ok) toast("That didn't save. Check the connection and try again.")
            return ok
          }}
          onRemove={async () => {
            if (!(await shopping.archive(listId, true))) return toast("That didn't save. Check the connection and try again.")
            toast(`${name} removed`, { action: { label: 'Undo', onClick: () => void shopping.archive(listId, false) } })
          }}
          onClose={() => setListSheet(null)}
        />
      )}
    </main>
  )
}

function countLine(count: number, loaded: boolean): string {
  if (!loaded) return 'Fetching the list…'
  if (count === 0) return 'Nothing to get right now'
  return count === 1 ? '1 thing to get' : `${count} things to get`
}

function Row({
  item,
  people,
  inBasket = false,
  onTick,
  onTakeBack,
  onEdit,
}: {
  item: ListItem
  people: Map<string, Profile>
  inBasket?: boolean
  onTick: () => void
  /** Un-ticks one of a part-found item, for a mis-tap. */
  onTakeBack?: () => void
  onEdit: () => void
}) {
  const [bursts, setBursts] = useState(0)
  const [closing, setClosing] = useState(false)
  const amount = describeAmount(item)
  const adder = item.added_by ? people.get(item.added_by) : undefined

  const press = () => {
    if (inBasket) return onTick()
    setBursts((n) => n + 1)
    // The last tick lets the burst play before the item moves to the basket.
    if (item.got + 1 >= item.quantity) {
      setClosing(true)
      window.setTimeout(() => {
        onTick()
        setClosing(false)
      }, 320)
    } else onTick()
  }

  const checked = inBasket || closing
  return (
    <li className={`grocery-row drop-in${checked ? ' grocery-row--done' : ''}`}>
      <button
        type="button"
        className="grocery-row__tick"
        aria-label={inBasket ? `Put back ${item.name}` : `Tick ${item.name}`}
        aria-pressed={checked}
        onClick={press}
        disabled={closing}
      >
        <span className="grocery-row__circle">{checked && <CheckIcon />}</span>
        {bursts > 0 && <TickBurst key={bursts} />}
      </button>
      <button type="button" className="grocery-row__body" aria-label={`Edit ${item.name}`} onClick={onEdit}>
        <span className="grocery-row__name">
          {item.name}
          {amount && <span className="grocery-row__amount">{amount}</span>}
        </span>
        {!inBasket && item.quantity > 1 && item.got > 0 && (
          <span className="grocery-row__progress">
            {item.got} of {item.quantity} found
          </span>
        )}
        {item.note && <span className="grocery-row__note">{item.note}</span>}
      </button>
      {!inBasket && item.got > 0 && onTakeBack && !closing && (
        <button type="button" className="grocery-row__back squish" aria-label={`Take one ${item.name} back`} onClick={onTakeBack}>
          <MinusIcon />
        </button>
      )}
      {adder && <BirdAvatar bird={adder.avatar} size={26} className="grocery-row__who" decorative />}
    </li>
  )
}

function Usuals({ usuals, onAdd }: { usuals: MemoryRow[]; onAdd: (m: MemoryRow) => void }) {
  return (
    <section className="groceries__usuals" aria-label="Usuals">
      <h2 className="panel__label">Usuals</h2>
      <div className="groceries__chips">
        {usuals.map((m) => (
          <button key={m.name_key} type="button" className="grocery-chip squish" aria-label={`Add ${m.name}`} onClick={() => onAdd(m)}>
            <PlusIcon size={14} /> {m.name}
          </button>
        ))}
      </div>
    </section>
  )
}

function Presence({ others, people }: { others: PresenceEntry[]; people: Map<string, Profile> }) {
  const someone = others.map((o) => ({ ...o, who: people.get(o.user_id) })).find((o) => o.who)
  if (!someone?.who) return null
  // Ticking something while the list is open means they're in the shop.
  const shopping = someone.ticked_at !== null
  return (
    <p className="groceries__presence pop-in">
      <BirdAvatar bird={someone.who.avatar} size={30} className="hop" decorative />
      <span>
        {someone.who.display_name} is {shopping ? 'shopping' : 'looking'}
      </span>
    </p>
  )
}

function ListTabs({
  mainId,
  listId,
  here,
  shopping,
  onNew,
}: {
  mainId: string
  listId: string
  here: number
  shopping: ShoppingLists
  onNew: () => void
}) {
  const tabs = [{ id: mainId, name: 'Groceries' }, ...shopping.lists]
  const count = (id: string) => (id === listId ? here : (shopping.counts[id] ?? 0))
  return (
    <nav className="groceries__tabs" aria-label="Lists">
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`grocery-tab squish${t.id === listId ? ' grocery-tab--on' : ''}`}
          aria-current={t.id === listId ? 'page' : undefined}
          onClick={() => shopping.show(t.id === mainId ? null : t.id)}
        >
          {t.name}
          {count(t.id) > 0 && <span className="grocery-tab__count">{count(t.id)}</span>}
        </button>
      ))}
      <button type="button" className="grocery-tab grocery-tab--new squish" onClick={onNew}>
        <PlusIcon size={14} /> New list
      </button>
    </nav>
  )
}

function EmptyNest({ plain }: { plain: boolean }) {
  return (
    <div className="groceries__empty rise">
      <svg width="120" height="84" viewBox="0 0 120 84" aria-hidden="true">
        <g className="egg-a">
          <ellipse cx="48" cy="38" rx="14" ry="18" fill="#FBEFD9" stroke="#C9A46A" strokeWidth="3" />
        </g>
        <g className="egg-b">
          <ellipse cx="72" cy="40" rx="13" ry="16" fill="#E8F0E4" stroke="#8FB996" strokeWidth="3" />
        </g>
        <path d="M14 48c6 22 26 30 46 30s40-8 46-30c-12 6-28 9-46 9s-34-3-46-9Z" fill="#B98552" />
        <path d="M20 54c14 6 26 8 40 8s26-2 40-8M28 64c10 4 20 5 32 5s22-1 32-5" fill="none" stroke="#8A5A2B" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <strong>{plain ? 'Nothing on this list' : 'Nothing to buy'}</strong>
      <span>{plain ? 'Add the first thing above.' : 'Enjoy the quiet! Add something above when you think of it.'}</span>
    </div>
  )
}

function PlusIcon({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function MinusIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M6 12h12" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

function DotsIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="2.2" />
      <circle cx="12" cy="12" r="2.2" />
      <circle cx="19" cy="12" r="2.2" />
    </svg>
  )
}

function CloudIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 18h10a4 4 0 0 0 .6-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18Z" />
    </svg>
  )
}

