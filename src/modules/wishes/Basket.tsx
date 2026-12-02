// The Temu tab in Wishes: what we want in our next Temu order. Either of us
// pastes a Temu link or an item number; nothing here is secret. An item stays
// until someone ticks it bought or removes it, and bought ones fold away for
// 30 days. The same Temu item can't be on it twice while it's still wanted.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BirdAvatar } from '../../components/birds'
import { TickBurst } from '../../components/TickBurst'
import type { LinkInfo, Profile } from '../../lib/api'
import type { Currency, ItemPatch, ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import {
  basketLead,
  basketTotal,
  BOUGHT_DAYS,
  fromTemuPage,
  readTemu,
  shortTitle,
  splitBasket,
  temuIdOf,
  wantedAlready,
  type ReadTemu,
} from '../../lib/temu'
import { useToast } from '../../lib/toast-context'
import { useListId } from '../../lib/useListId'
import { useLiveList } from '../../lib/useLiveList'
import { useRates } from '../../lib/useRates'
import { CURRENCIES, formatPrice, readAmount, type Found } from '../../lib/wishes'
import { Choice, LinkIcon, ParcelIcon, Picture, PlusIcon } from './parts'

export function Basket({ tabs }: { tabs: ReactNode }) {
  const { id, failed } = useListId('temu')
  if (id) return <BasketList listId={id} tabs={tabs} />
  return (
    <main className="screen wishes rise">
      <h1 className="screen__title">Wishes</h1>
      {tabs}
      <p className="screen__lead">{failed ? "We couldn't open the Temu list. Check the connection and try again." : 'Opening the Temu list…'}</p>
    </main>
  )
}

function BasketList({ listId, tabs }: { listId: string; tabs: ReactNode }) {
  const { api, data } = useReady()
  const toast = useToast()
  const me = data.me.id
  const list = useLiveList(listId, () => toast("Someone changed that at the same time. Here's the latest."))
  const rates = useRates()
  const byId = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])
  const [now] = useState(() => new Date())
  const [editing, setEditing] = useState<string | null>(null)
  const [showBought, setShowBought] = useState(false)
  const [drops, setDrops] = useState(0)

  const view = splitBasket(list.items, now)
  const total = basketTotal(view.open, rates)
  // For answers that come back after the screen has moved on.
  const items = useRef(list.items)
  useEffect(() => {
    items.current = list.items
  }, [list.items])

  const whoAdded = (item: ListItem) => (item.added_by === me ? 'You' : (byId.get(item.added_by ?? '')?.display_name ?? 'Someone'))

  const oneMore = (item: ListItem) => list.change(item.id, { quantity: Math.min(item.quantity + 1, 99) })

  /** It's on the list already: say who put it there, with a way to want two. */
  const already = (item: ListItem) =>
    toast(`${whoAdded(item)} added ${item.name} already`, { action: { label: '+1', onClick: () => oneMore(item) } })

  const add = (read: ReadTemu, page: LinkInfo | null, later: Promise<LinkInfo | null> | null) => {
    const shown = fromTemuPage(read, page)
    const twin = wantedAlready(items.current, shown.temuId)
    if (twin) {
      already(twin)
      return
    }
    const id = list.add({
      name: shown.name,
      quantity: 1,
      unit: null,
      note: null,
      section: 'other',
      price: shown.price,
      currency: shown.currency,
      link: shown.link,
      image_url: shown.image,
      temu_id: shown.temuId,
    })
    setDrops((n) => n + 1)
    // Added before Temu answered: fill it in when it does.
    void later?.then((info) => {
      if (!info) return
      const fill = fromTemuPage(read, info)
      if (fill.temuId && !shown.temuId) {
        // A share link turned out to be something already wanted.
        const twinLater = wantedAlready(items.current, fill.temuId, id)
        if (twinLater) {
          list.remove(id)
          already(twinLater)
          return
        }
      }
      const patch: ItemPatch = {}
      if (fill.name !== shown.name) patch.name = fill.name
      if (fill.image && !shown.image) patch.image_url = fill.image
      if (fill.price !== null && shown.price === null) {
        patch.price = fill.price
        patch.currency = fill.currency
      }
      if (fill.link !== shown.link) patch.link = fill.link
      if (fill.temuId !== shown.temuId) patch.temu_id = fill.temuId
      if (Object.keys(patch).length) list.change(id, patch)
    })
  }

  const change = (item: ListItem, patch: ItemPatch) => {
    // A new link: its item number, unless that one is wanted already.
    if (patch.link !== undefined) {
      const temuId = patch.link ? temuIdOf(patch.link) : null
      if (!wantedAlready(items.current, temuId, item.id)) patch = { ...patch, temu_id: temuId }
    }
    list.change(item.id, patch)
    if (patch.link) {
      void api.readLink(patch.link).then((info) => {
        if (!info) return
        const fill: ItemPatch = {}
        if (info.image) fill.image_url = info.image
        if (info.price !== null && item.price === null && patch.price == null) {
          fill.price = info.price
          fill.currency = info.currency
        }
        if (Object.keys(fill).length) list.change(item.id, fill)
      })
    }
  }

  const bought = (item: ListItem) => {
    list.change(item.id, { got: item.quantity })
    toast(`${item.name}: bought!`, { action: { label: 'Undo', onClick: () => list.change(item.id, { got: 0 }) } })
  }

  const remove = (item: ListItem) => {
    list.remove(item.id)
    toast(`${item.name} removed`, { action: { label: 'Undo', onClick: () => list.restore([item]) } })
  }

  const editingItem = list.items.find((i) => i.id === editing) ?? null
  const empty = list.loaded && view.open.length === 0 && view.bought.length === 0

  return (
    <main className="screen wishes wishes--temu">
      <header className="wishes__head">
        <h1 className="screen__title">Wishes</h1>
        <p className="screen__lead">{list.loaded ? basketLead(view.open.length, total) : 'Fetching the Temu list…'}</p>
        {drops > 0 && <DroppingParcel key={drops} />}
      </header>

      {tabs}

      <AddTemu items={list.items} onAdd={add} whoAdded={whoAdded} />

      {list.waiting > 0 && (
        <p className="wishes__offline" role="status">
          Saved on this phone. It'll send when there's signal.
        </p>
      )}

      {empty ? (
        <EmptyBox />
      ) : (
        <>
          {view.open.length > 0 && (
            <section className="wishes__group" aria-label="For the next order">
              <ul className="wishes__cards">
                {view.open.map((item) => (
                  <TemuCard
                    key={item.id}
                    item={item}
                    adder={byId.get(item.added_by ?? '')}
                    onOpen={() => setEditing(item.id)}
                    onBought={() => bought(item)}
                  />
                ))}
              </ul>
            </section>
          )}

          {view.bought.length > 0 && (
            <section className="wishes__group wishes__group--got" aria-label="Bought">
              <button type="button" className="wishes__fold" aria-expanded={showBought} onClick={() => setShowBought((s) => !s)}>
                <span className="panel__label">Bought ({view.bought.length})</span>
                <span className={`wishes__fold-arrow${showBought ? ' wishes__fold-arrow--open' : ''}`} aria-hidden="true">
                  ›
                </span>
              </button>
              {showBought && (
                <ul className="wishes__cards">
                  {view.bought.map((item) => (
                    <li key={item.id} className="wish-card wish-card--got">
                      <button type="button" className="wish-card__body" aria-label={`Open ${item.name}`} onClick={() => setEditing(item.id)}>
                        <span className="wish-card__name">{item.name}</span>
                        <span className="wish-card__meta">{boughtText(item, byId, me)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {showBought && <p className="wishes__fold-note">Bought ones stay here for {BOUGHT_DAYS} days.</p>}
            </section>
          )}
        </>
      )}

      {editingItem && (
        <TemuSheet
          item={editingItem}
          addedBy={whoAdded(editingItem)}
          boughtBy={editingItem.done_at ? boughtText(editingItem, byId, me) : null}
          onSave={(patch) => change(editingItem, patch)}
          onBought={() => bought(editingItem)}
          onStillWant={() => change(editingItem, { got: 0 })}
          onRemove={() => remove(editingItem)}
          onClose={() => setEditing(null)}
        />
      )}
    </main>
  )
}

/** "Bought by Didem · 2 Dec". */
function boughtText(item: ListItem, byId: Map<string, Profile>, me: string): string {
  const who = item.done_by === me ? 'you' : (byId.get(item.done_by ?? '')?.display_name ?? 'someone')
  const when = item.done_at ? new Date(item.done_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null
  return `Bought by ${who}${when ? ` · ${when}` : ''}`
}

/** "2 × 49 kr" or "49 kr". */
function priceText(item: Pick<ListItem, 'price' | 'currency' | 'quantity'>): string | null {
  if (item.price === null) return item.quantity > 1 ? `${item.quantity} of these` : null
  const each = formatPrice(item.price, item.currency)
  return item.quantity > 1 ? `${item.quantity} × ${each}` : each
}

// ---------------------------------------------------------------------------
// The add box
// ---------------------------------------------------------------------------

function AddTemu({
  items,
  onAdd,
  whoAdded,
}: {
  items: ListItem[]
  onAdd: (read: ReadTemu, page: LinkInfo | null, later: Promise<LinkInfo | null> | null) => void
  whoAdded: (item: ListItem) => string
}) {
  const { api } = useReady()
  const [text, setText] = useState('')
  const [ignore, setIgnore] = useState<Found[]>([])
  const [pages, setPages] = useState<Record<string, LinkInfo | null>>({})
  const asked = useRef(new Map<string, Promise<LinkInfo | null>>())
  const input = useRef<HTMLInputElement>(null)
  const read = text.trim() ? readTemu(text, ignore) : null
  const link = read?.link ?? null

  const lookUp = useCallback(
    (url: string) => {
      let answer = asked.current.get(url)
      if (!answer) {
        answer = api.readLink(url).catch(() => null)
        asked.current.set(url, answer)
        void answer.then((info) => setPages((p) => ({ ...p, [url]: info })))
      }
      return answer
    },
    [api],
  )

  // Look at Temu's page a moment after the link is pasted.
  useEffect(() => {
    if (!link || asked.current.has(link)) return
    const timer = window.setTimeout(() => void lookUp(link), 300)
    return () => window.clearTimeout(timer)
  }, [link, lookUp])

  const known = link !== null && link in pages
  const info = link && known ? pages[link] : null
  const looking = link !== null && !known
  const shown = read ? fromTemuPage(read, info) : null
  const twin = shown ? wantedAlready(items, shown.temuId) : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!read) return
    onAdd(read, info, link && !known ? lookUp(link) : null)
    setText('')
    setIgnore([])
    input.current?.focus()
  }

  return (
    <form className="wishes__add wishes__add--temu" onSubmit={submit}>
      <div className="wishes__add-box">
        <label className="visually-hidden" htmlFor="temu-add">
          Add to the next Temu order
        </label>
        <input
          id="temu-add"
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) setIgnore([])
          }}
          placeholder="Paste a Temu link or item number"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={800}
        />
        <button type="submit" className="wishes__add-button squish" aria-label="Add" disabled={!read}>
          <PlusIcon />
        </button>
      </div>

      {read && shown && (
        <div className="wishes__reading" aria-label="What it understood">
          {(shown.image || info?.name || read.guessed) && (
            <span className="wishes__found pop-in">
              {shown.image && <img src={shown.image} alt="" width={36} height={36} referrerPolicy="no-referrer" />}
              <span>{shown.name}</span>
            </span>
          )}
          {looking && (
            <span className="wish-chip wish-chip--quiet wishes__looking" role="status">
              Looking at Temu…
            </span>
          )}
          {twin && (
            <span className="wish-chip wish-chip--warn pop-in" role="status">
              {whoAdded(twin) === 'You' ? 'You added this already' : `${whoAdded(twin)} added this already`}
            </span>
          )}
          {read.price !== null && (
            <button
              type="button"
              className="wish-chip wish-chip--read squish pop-in"
              aria-label={`Price ${formatPrice(read.price, read.currency)}. Tap to remove`}
              onClick={() => setIgnore((l) => [...l, 'price'])}
            >
              {formatPrice(read.price, read.currency)}
              <span className="wish-chip__x" aria-hidden="true">
                ×
              </span>
            </button>
          )}
          {read.price === null && shown.price !== null && (
            <span className="wish-chip wish-chip--read pop-in" aria-label={`Price on Temu ${formatPrice(shown.price, shown.currency)}`}>
              {formatPrice(shown.price, shown.currency)}
            </span>
          )}
          {shown.temuId && (
            <span className="wish-chip wish-chip--read pop-in">
              <ParcelIcon size={13} /> Temu item
            </span>
          )}
        </div>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------------
// A card, and the sheet behind it
// ---------------------------------------------------------------------------

const TICK_MS = 600

function TemuCard({ item, adder, onOpen, onBought }: { item: ListItem; adder: Profile | undefined; onOpen: () => void; onBought: () => void }) {
  const [ticked, setTicked] = useState(false)
  const price = priceText(item)

  return (
    <li className={`wish-card temu-card${ticked ? ' temu-card--ticked' : ''}`}>
      <button type="button" className="wish-card__body" aria-label={`Open ${item.name}`} onClick={onOpen}>
        <Picture wish={item} icon={<ParcelIcon size={24} />} />
        <span className="wish-card__text">
          <span className="wish-card__name">{item.name}</span>
          <span className="wish-card__meta">
            {price && <span className="wish-card__price">{price}</span>}
            {adder && (
              <span className="wish-card__from">
                <BirdAvatar bird={adder.avatar} size={18} decorative /> {adder.display_name}
              </span>
            )}
          </span>
        </span>
      </button>
      <span className="temu-card__tick-wrap">
        <button
          type="button"
          className="temu-card__tick squish"
          aria-label={`Bought ${item.name}`}
          disabled={ticked}
          onClick={() => {
            setTicked(true)
            // A moment to see the tick before the card slides off to Bought.
            window.setTimeout(onBought, TICK_MS)
          }}
        >
          <TickIcon />
        </button>
        {ticked && <TickBurst />}
      </span>
    </li>
  )
}

/**
 * Tap a Temu item to see it whole and change it: name, price, how many,
 * link and note. Changes save when the sheet closes.
 */
function TemuSheet({
  item,
  addedBy,
  boughtBy,
  onSave,
  onBought,
  onStillWant,
  onRemove,
  onClose,
}: {
  item: ListItem
  addedBy: string
  boughtBy: string | null
  onSave: (patch: ItemPatch) => void
  onBought: () => void
  onStillWant: () => void
  onRemove: () => void
  onClose: () => void
}) {
  const done = item.done_at !== null
  const [name, setName] = useState(item.name)
  const [note, setNote] = useState(item.note ?? '')
  const [price, setPrice] = useState(item.price === null ? '' : String(item.price))
  const [currency, setCurrency] = useState<Currency>(item.currency ?? 'NOK')
  const [quantity, setQuantity] = useState(item.quantity)
  const [link, setLink] = useState(item.link ?? '')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = () => {
    const patch: ItemPatch = {}
    const trimmed = name.trim().replace(/\s+/g, ' ')
    if (trimmed && trimmed !== item.name) patch.name = trimmed.slice(0, 80)
    if ((note.trim() || null) !== item.note) patch.note = note.trim() || null
    const amount = price.trim() ? readAmount(price) : null
    const cur = amount === null ? null : currency
    if (amount !== item.price || cur !== item.currency) {
      patch.price = amount
      patch.currency = cur
    }
    if (quantity !== item.quantity && !done) patch.quantity = quantity
    const url = link.trim()
    const goodLink = /^https?:\/\/\S+$/i.test(url) ? url.slice(0, 500) : null
    if (goodLink !== item.link && (goodLink || !url)) {
      patch.link = goodLink
      if (item.image_url) patch.image_url = null
    }
    if (Object.keys(patch).length) onSave(patch)
  }

  const close = () => {
    save()
    onClose()
  }

  const then = (action: () => void) => () => {
    save()
    action()
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet rise wish-sheet" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()}>
        <div className="wish-sheet__top">
          <Picture wish={item} size={84} icon={<ParcelIcon size={36} />} />
          <span className="wish-sheet__added">
            Added by {addedBy === 'You' ? 'you' : addedBy}
            {boughtBy && <br />}
            {boughtBy}
          </span>
        </div>

        <label className="field">
          What
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        {item.name.length > 30 && name === item.name && (
          <button type="button" className="button button--quiet temu-sheet__shorten" onClick={() => setName(shortTitle(name))}>
            Shorten the name
          </button>
        )}

        <div className="field wish-sheet__price">
          <label htmlFor="temu-price">Price each</label>
          <div className="wish-sheet__price-row">
            <input id="temu-price" value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" placeholder="Like 49" maxLength={14} />
            <div className="wish-chips" role="group" aria-label="Currency">
              {CURRENCIES.map((c) => (
                <Choice key={c} on={currency === c} onClick={() => setCurrency(c)}>
                  {c}
                </Choice>
              ))}
            </div>
          </div>
        </div>

        {!done && (
          <div className="field">
            <span id="temu-many">How many</span>
            <div className="temu-sheet__many" role="group" aria-labelledby="temu-many">
              <button type="button" className="button button--soft squish" aria-label="One less" disabled={quantity <= 1} onClick={() => setQuantity((q) => q - 1)}>
                −
              </button>
              <span className="temu-sheet__count" aria-live="polite">
                {quantity}
              </span>
              <button type="button" className="button button--soft squish" aria-label="One more" disabled={quantity >= 99} onClick={() => setQuantity((q) => q + 1)}>
                +
              </button>
            </div>
          </div>
        )}

        <label className="field">
          Link
          <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the Temu link" inputMode="url" maxLength={500} />
        </label>

        <label className="field">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Like: the grey one, size M" maxLength={200} />
        </label>

        {item.link && (
          <a className="button button--soft wish-sheet__shop" href={item.link} target="_blank" rel="noopener noreferrer">
            <LinkIcon /> Open in Temu
          </a>
        )}

        <div className="sheet__actions">
          <button type="button" className="button button--quiet sheet__remove" onClick={then(onRemove)}>
            Remove
          </button>
          {done ? (
            <button type="button" className="button button--soft squish" onClick={then(onStillWant)}>
              Still want it
            </button>
          ) : (
            <button type="button" className="button button--soft squish" onClick={then(onBought)}>
              Bought
            </button>
          )}
          <button type="button" className="button squish" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Playful bits
// ---------------------------------------------------------------------------

/** Adding something: a little parcel drops into place. */
function DroppingParcel() {
  return (
    <span className="dropping-parcel" aria-hidden="true">
      <ParcelIcon size={30} />
    </span>
  )
}

/** Nothing wanted: an open, empty box with a bird peeking in. */
function EmptyBox() {
  return (
    <div className="wishes__empty wishes__empty--temu rise">
      <svg width="140" height="90" viewBox="0 0 140 90" aria-hidden="true">
        <path d="M38 40 22 28h40l8 12Z" fill="#F2CFA9" />
        <path d="M102 40l16-12H78l-8 12Z" fill="#D9A273" />
        <g className="wishes__lucky">
          <ellipse cx="70" cy="38" rx="14" ry="11" fill="#A97142" />
          <circle cx="66" cy="34" r="1.8" fill="#23302A" />
          <circle cx="74" cy="34" r="1.8" fill="#23302A" />
          <path d="M67.5 38 L70 41.5 L72.5 38 Z" fill="#E8A23B" />
        </g>
        <path d="M38 44h64v36H38Z" fill="#E7B98F" />
        <path d="M38 44h64" stroke="#B9814F" strokeWidth="3" />
        <path d="M60 60h20" stroke="#B9814F" strokeWidth="3" strokeLinecap="round" opacity="0.5" />
      </svg>
      <span>Nothing for the next order yet. Paste a Temu link or an item number.</span>
    </div>
  )
}

function TickIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5 10 17 19 7" />
    </svg>
  )
}
