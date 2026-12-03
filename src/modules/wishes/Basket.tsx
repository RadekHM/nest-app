// The Temu tab in Wishes: what we want in our next Temu order. Either of us
// pastes a Temu link or an item number; nothing here is secret. An item stays
// until someone ticks it bought or removes it, and bought ones fold away for
// 30 days. The same Temu item can't be on it twice while it's still wanted.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { LinkInfo } from '../../lib/api'
import type { ItemPatch, ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import {
  basketLead,
  basketTotal,
  fromTemuPage,
  readTemu,
  temuIdOf,
  wantedAlready,
  type ReadTemu,
} from '../../lib/temu'
import { useToast } from '../../lib/toast-context'
import { clearShared, readShared } from '../../lib/share'
import { useLinkLookUp } from '../../lib/useLinkLookUp'
import { useListId } from '../../lib/useListId'
import { useLiveList } from '../../lib/useLiveList'
import { useRates } from '../../lib/useRates'
import { boughtText, formatPrice, priceText, splitBought, type Found } from '../../lib/wishes'
import { BoughtFold, ItemSheet, TickCard } from './ItemParts'
import { ParcelIcon, PlusIcon } from './parts'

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
  const [drops, setDrops] = useState(0)

  const view = splitBought(list.items, now)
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
                  <TickCard
                    key={item.id}
                    item={item}
                    className="tick-card--temu"
                    icon={<ParcelIcon size={24} />}
                    meta={priceText(item) && <span className="wish-card__price">{priceText(item)}</span>}
                    adder={byId.get(item.added_by ?? '')}
                    onOpen={() => setEditing(item.id)}
                    onBought={() => bought(item)}
                  />
                ))}
              </ul>
            </section>
          )}

          <BoughtFold items={view.bought} describe={(item) => boughtText(item, byId, me)} onOpen={(item) => setEditing(item.id)} />
        </>
      )}

      {editingItem && (
        <ItemSheet
          item={editingItem}
          kind="temu"
          icon={<ParcelIcon size={36} />}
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
  // Shared from another app: it waits here, ready to add.
  const [text, setText] = useState(() => readShared() ?? '')
  useEffect(() => clearShared(), [])
  const [ignore, setIgnore] = useState<Found[]>([])
  const input = useRef<HTMLInputElement>(null)
  const read = text.trim() ? readTemu(text, ignore) : null
  // Temu's page is read from the link as pasted; the shorter one is kept.
  const link = read?.readFrom ?? null
  const { info, looking, known, lookUp } = useLinkLookUp(link)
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
