// The Gifts tab in Wishes: presents we're thinking of for people outside the
// app, for Christmas, birthdays and whatever comes. Like the Ours shelf (any
// shop, a link, a picture, a price), but each gift says who it's for, and
// maybe the occasion. Shared by both of us; nothing secret. Bought ones show
// who bought them and fold away for 30 days.
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import type { Occasion } from '../../lib/api'
import { giftsLead, groupByPerson, initialsOf, NAME_MAX, nextOccasion, peopleOf, tidyName } from '../../lib/gifts'
import type { ItemPatch, ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { useToast } from '../../lib/toast-context'
import { clearShared, readShared } from '../../lib/share'
import { useLinkLookUp } from '../../lib/useLinkLookUp'
import { useListId } from '../../lib/useListId'
import { useLiveList } from '../../lib/useLiveList'
import { useOccasions } from '../../lib/useOccasions'
import { useRates } from '../../lib/useRates'
import { boughtText, formatPrice, fromShopPage, readWish, shopName, splitBought, upcoming, type Found } from '../../lib/wishes'
import { BoughtFold, ItemSheet, TickCard } from './ItemParts'
import { Choice, LinkIcon, PlusIcon } from './parts'

export function Gifts({ tabs }: { tabs: ReactNode }) {
  const { id, failed } = useListId('gifts')
  if (id) return <GiftList listId={id} tabs={tabs} />
  return (
    <main className="screen wishes rise">
      <h1 className="screen__title">Wishes</h1>
      {tabs}
      <p className="screen__lead">{failed ? "We couldn't open the gifts. Check the connection and try again." : 'Opening the gifts…'}</p>
    </main>
  )
}

interface NewGift {
  name: string
  price: number | null
  currency: ListItem['currency']
  link: string | null
  image: string | null
  giftFor: string | null
  occasionId: string | null
}

function GiftList({ listId, tabs }: { listId: string; tabs: ReactNode }) {
  const { api, data } = useReady()
  const toast = useToast()
  const me = data.me.id
  const list = useLiveList(listId, () => toast("Someone changed that at the same time. Here's the latest."))
  const rates = useRates()
  const days = useOccasions()
  const byId = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])
  const [now] = useState(() => new Date())
  const [editing, setEditing] = useState<string | null>(null)
  const [bows, setBows] = useState(0)

  // Gifts are for other people's days: Christmas, "Mum's birthday". Our own
  // birthdays have their surprises on our shelves.
  const occasions = useMemo(() => upcoming(days.occasions.filter((o) => o.for_person === null), now), [days.occasions, now])
  const occasionById = useMemo(() => new Map(days.occasions.map((o) => [o.id, o])), [days.occasions])
  const people = useMemo(() => peopleOf(list.items), [list.items])

  const view = splitBought(list.items, now)
  const groups = groupByPerson(view.open, rates)
  const soon = nextOccasion(view.open, occasions, now)

  const whoAdded = (item: ListItem) => (item.added_by === me ? 'You' : (byId.get(item.added_by ?? '')?.display_name ?? 'Someone'))

  const add = (gift: NewGift): string => {
    const id = list.add({
      name: gift.name,
      quantity: 1,
      unit: null,
      note: null,
      section: 'other',
      price: gift.price,
      currency: gift.currency,
      link: gift.link,
      image_url: gift.image,
      gift_for: gift.giftFor,
      occasion_id: gift.occasionId,
    })
    setBows((n) => n + 1)
    return id
  }

  const change = (item: ListItem, patch: ItemPatch) => {
    list.change(item.id, patch)
    // A new link: fetch its picture, and its price if the gift has none.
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
    <main className="screen wishes wishes--gifts">
      <header className="wishes__head">
        <h1 className="screen__title">Wishes</h1>
        <p className="screen__lead">{list.loaded ? giftsLead(view.open, rates) : 'Fetching the gifts…'}</p>
        {soon && (
          <p className={`gifts__soon pop-in${soon.occasion.kind === 'christmas' ? ' gifts__soon--snow' : ''}`}>
            {soon.occasion.kind === 'christmas' && <Snow />}
            {soon.text}
          </p>
        )}
        {bows > 0 && <TyingBow key={bows} />}
      </header>

      {tabs}

      <AddGift people={people} occasions={occasions} onAdd={add} onFill={(id, patch) => list.change(id, patch)} />

      {list.waiting > 0 && (
        <p className="wishes__offline" role="status">
          Saved on this phone. It'll send when there's signal.
        </p>
      )}

      {empty ? (
        <EmptyGifts />
      ) : (
        <>
          {groups.map((group) => {
            const label = group.person ?? 'Not sure who yet'
            return (
              <section key={label} className="wishes__group gifts__person" aria-label={label}>
                <h2 className="gifts__person-head">
                  <span className="gifts__badge" aria-hidden="true">
                    {group.person ? initialsOf(group.person) || '?' : '?'}
                  </span>
                  <span className="gifts__person-name">{label}</span>
                  {group.total && <span className="gifts__person-total">{group.total}</span>}
                </h2>
                <ul className="wishes__cards">
                  {group.gifts.map((item) => (
                    <TickCard
                      key={item.id}
                      item={item}
                      className="tick-card--gift"
                      meta={<GiftMeta item={item} occasion={item.occasion_id ? occasionById.get(item.occasion_id) : undefined} />}
                      adder={byId.get(item.added_by ?? '')}
                      onOpen={() => setEditing(item.id)}
                      onBought={() => bought(item)}
                    />
                  ))}
                </ul>
              </section>
            )
          })}

          <BoughtFold
            items={view.bought}
            describe={(item) => `${boughtText(item, byId, me)}${item.gift_for ? ` · for ${item.gift_for}` : ''}`}
            onOpen={(item) => setEditing(item.id)}
          />
        </>
      )}

      {editingItem && (
        <ItemSheet
          item={editingItem}
          kind="gift"
          addedBy={whoAdded(editingItem)}
          boughtBy={editingItem.done_at ? boughtText(editingItem, byId, me) : null}
          people={people}
          occasions={occasions}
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

function GiftMeta({ item, occasion }: { item: ListItem; occasion: Occasion | undefined }) {
  const shop = item.link ? shopName(item.link) : null
  return (
    <>
      {item.price !== null && <span className="wish-card__price">{formatPrice(item.price, item.currency)}</span>}
      {shop && <span>{shop}</span>}
      {occasion && <span className="gifts__occasion">For {occasion.name}</span>}
    </>
  )
}

// ---------------------------------------------------------------------------
// The add box: what, then who it's for and when
// ---------------------------------------------------------------------------

const SHOWN_PEOPLE = 8
const SHOWN_OCCASIONS = 4

function AddGift({
  people,
  occasions,
  onAdd,
  onFill,
}: {
  people: string[]
  occasions: Occasion[]
  onAdd: (gift: NewGift) => string
  onFill: (id: string, patch: ItemPatch) => void
}) {
  // Shared from another app: it waits here, ready to add.
  const [text, setText] = useState(() => readShared() ?? '')
  useEffect(() => clearShared(), [])
  const [ignore, setIgnore] = useState<Found[]>([])
  // Who and when stay picked after adding, for several gifts for Mum in a row.
  const [person, setPerson] = useState('')
  const [someoneNew, setSomeoneNew] = useState(false)
  const [occasion, setOccasion] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const read = text.trim() ? readWish(text, ignore) : null
  const link = read?.link ?? null
  const { info, looking, known, lookUp } = useLinkLookUp(link)
  const shown = read ? fromShopPage(read, info) : null
  const forWhom = tidyName(person)
  const typingName = someoneNew || people.length === 0

  useEffect(() => {
    if (someoneNew) nameInput.current?.focus()
  }, [someoneNew])

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!read || !shown) return
    const id = onAdd({ name: shown.name, price: shown.price, currency: shown.currency, link: read.link, image: shown.image, giftFor: forWhom, occasionId: occasion })
    // Added before the shop answered: fill it in when it does.
    if (link && !known) {
      const before = read
      void lookUp(link).then((later) => {
        if (!later) return
        const fill = fromShopPage(before, later)
        const patch: ItemPatch = {}
        if (fill.placeholder && later.name) patch.name = later.name
        if (fill.image) patch.image_url = fill.image
        if (before.price === null && later.price !== null) {
          patch.price = later.price
          patch.currency = later.currency
        }
        if (Object.keys(patch).length) onFill(id, patch)
      })
    }
    setText('')
    setIgnore([])
    if (forWhom) {
      setPerson(forWhom)
      setSomeoneNew(false)
    }
    input.current?.focus()
  }

  const pickPerson = (p: string) => {
    setSomeoneNew(false)
    setPerson(forWhom?.toLocaleLowerCase('en') === p.toLocaleLowerCase('en') ? '' : p)
  }

  // A name typed before stays a chip while it's picked, even if it's new.
  const chips = forWhom && !people.some((p) => p.toLocaleLowerCase('en') === forWhom.toLocaleLowerCase('en')) && !typingName
    ? [forWhom, ...people]
    : people

  return (
    <form className="wishes__add wishes__add--gift" onSubmit={submit}>
      <div className="wishes__add-box">
        <label className="visually-hidden" htmlFor="gift-add">
          Add a gift idea
        </label>
        <input
          id="gift-add"
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) setIgnore([])
          }}
          placeholder={forWhom ? `A gift for ${forWhom}, or paste a link` : 'Add a gift idea, like Scarf 300 kr'}
          autoComplete="off"
          enterKeyHint="done"
          maxLength={600}
        />
        <button type="submit" className="wishes__add-button squish" aria-label="Add" disabled={!read}>
          <PlusIcon />
        </button>
      </div>

      {read && shown && (
        <div className="wishes__reading" aria-label="What it understood">
          {(shown.image || (info?.name && shown.placeholder)) && (
            <span className="wishes__found pop-in">
              {shown.image && <img src={shown.image} alt="" width={36} height={36} referrerPolicy="no-referrer" />}
              <span>{shown.name}</span>
            </span>
          )}
          {looking && (
            <span className="wish-chip wish-chip--quiet wishes__looking" role="status">
              Looking at the shop…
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
            <span className="wish-chip wish-chip--read pop-in" aria-label={`Price from the shop ${formatPrice(shown.price, shown.currency)}`}>
              {formatPrice(shown.price, shown.currency)}
            </span>
          )}
          {read.link && (
            <button
              type="button"
              className="wish-chip wish-chip--read squish pop-in"
              aria-label={`Link to ${read.words.link}. Tap to remove`}
              onClick={() => setIgnore((l) => [...l, 'link'])}
            >
              <LinkIcon /> {read.words.link}
              <span className="wish-chip__x" aria-hidden="true">
                ×
              </span>
            </button>
          )}
        </div>
      )}

      <div className="gifts__pick" role="group" aria-label="For">
        <span className="gifts__pick-label">For</span>
        {chips.slice(0, SHOWN_PEOPLE).map((p) => (
          <Choice key={p} on={!typingName && forWhom?.toLocaleLowerCase('en') === p.toLocaleLowerCase('en')} onClick={() => pickPerson(p)}>
            {p}
          </Choice>
        ))}
        {typingName ? (
          <input
            ref={nameInput}
            className="gifts__name"
            aria-label="Who is it for"
            value={person}
            onChange={(e) => setPerson(e.target.value)}
            placeholder="Who? Like Mum"
            maxLength={NAME_MAX}
            autoComplete="off"
          />
        ) : (
          <Choice
            on={false}
            onClick={() => {
              setPerson('')
              setSomeoneNew(true)
            }}
          >
            + Someone new
          </Choice>
        )}
      </div>

      {occasions.length > 0 && (
        <div className="gifts__pick" role="group" aria-label="Occasion">
          <span className="gifts__pick-label">When</span>
          {occasions.slice(0, SHOWN_OCCASIONS).map((o) => (
            <Choice key={o.id} on={occasion === o.id} onClick={() => setOccasion(occasion === o.id ? null : o.id)}>
              {o.name}
            </Choice>
          ))}
        </div>
      )}
    </form>
  )
}

// ---------------------------------------------------------------------------
// Playful bits
// ---------------------------------------------------------------------------

/** Adding a gift: a bow ties itself by the title. */
function TyingBow() {
  return (
    <svg className="tying-bow" width="44" height="30" viewBox="0 0 44 30" aria-hidden="true">
      <path className="tying-bow__left" d="M22 15c-6-9-18-11-18-3s12 6 18 3Z" fill="#E58FA0" />
      <path className="tying-bow__right" d="M22 15c6-9 18-11 18-3s-12 6-18 3Z" fill="#E58FA0" />
      <path d="M22 15l-6 13M22 15l6 13" stroke="#D07085" strokeWidth="3" strokeLinecap="round" />
      <circle cx="22" cy="15" r="3.6" fill="#D07085" />
    </svg>
  )
}

/** Christmas close by: a few flakes drift down over its line. */
function Snow() {
  return (
    <span className="gifts__snow" aria-hidden="true">
      {[0, 1, 2, 3, 4].map((i) => (
        <i key={i} />
      ))}
    </span>
  )
}

/** No gifts yet: a wrapped present with a bird sitting on top. */
function EmptyGifts() {
  return (
    <div className="wishes__empty wishes__empty--gifts rise">
      <svg width="140" height="96" viewBox="0 0 140 96" aria-hidden="true">
        <rect x="40" y="46" width="60" height="44" rx="6" fill="#B49AE0" />
        <rect x="36" y="38" width="68" height="12" rx="4" fill="#C9B6EC" />
        <path d="M70 38v52" stroke="#E58FA0" strokeWidth="7" />
        <path d="M70 38c-8-10-20-10-16-2s16 2 16 2Zm0 0c8-10 20-10 16-2s-16 2-16 2Z" fill="#E58FA0" />
        <g className="wishes__lucky">
          <ellipse cx="96" cy="30" rx="11" ry="9" fill="#A97142" />
          <circle cx="100" cy="27" r="1.7" fill="#23302A" />
          <path d="M106 28 L112 30 L106 32 Z" fill="#E8A23B" />
        </g>
      </svg>
      <span>No gift ideas yet. Who are we buying for?</span>
    </div>
  )
}
