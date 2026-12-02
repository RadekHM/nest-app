import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { BirdAvatar } from '../../components/birds'
import type { ClaimOp, LinkInfo, Occasion, Profile, WishClaim } from '../../lib/api'
import type { ItemPatch, ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal, writeLocal } from '../../lib/storage'
import { useToast } from '../../lib/toast-context'
import { useClaims } from '../../lib/useClaims'
import { useListId } from '../../lib/useListId'
import { useLiveList } from '../../lib/useLiveList'
import { useOccasions } from '../../lib/useOccasions'
import { useRates } from '../../lib/useRates'
import {
  bottomRank,
  DEFAULT_LOVE,
  formatPrice,
  gotItThemselves,
  groupByLove,
  LOVES,
  loveName,
  loveOf,
  moveWithin,
  partnerOf,
  readWish,
  shelfOf,
  shelfOrder,
  shopName,
  splitShelf,
  totalOf,
  totalText,
  type Found,
  type Love,
  upcoming,
  type Shelf,
} from '../../lib/wishes'
import { Basket } from './Basket'
import { ComingUp, OccasionsSheet } from './Occasions'
import { Hearts, LinkIcon, LockIcon, ParcelIcon, Picture, PlusIcon } from './parts'
import { WishSheet } from './WishSheet'
import './Wishes.css'

const SHELF_KEY = 'nest.wishes.shelf'

/** The tabs along the top: the three shelves, then the Temu basket. */
export type Tab = Shelf | 'temu'

export function Wishes() {
  const { data } = useReady()
  const partner = partnerOf(data.members, data.me.id)
  const [tab, setTab] = useState<Tab>(() => {
    const saved = readLocal(SHELF_KEY)
    return saved === 'mine' || saved === 'theirs' || saved === 'temu' ? saved : 'ours'
  })
  const current: Tab = tab === 'theirs' && !partner ? 'ours' : tab
  const pick = (t: Tab) => {
    setTab(t)
    writeLocal(SHELF_KEY, t === 'ours' ? null : t)
  }
  const tabs = <WishTabs current={current} me={data.me} partner={partner} onPick={pick} />
  if (current === 'temu') return <Basket tabs={tabs} />
  return <Shelves shelf={current} tabs={tabs} />
}

function Shelves({ shelf, tabs }: { shelf: Shelf; tabs: ReactNode }) {
  const { id, failed } = useListId('wishes')
  if (id) return <WishList listId={id} current={shelf} tabs={tabs} />
  return (
    <main className="screen wishes rise">
      <h1 className="screen__title">Wishes</h1>
      {tabs}
      <p className="screen__lead">{failed ? "We couldn't open the wishes. Check the connection and try again." : 'Opening the wishes…'}</p>
    </main>
  )
}

function WishTabs({ current, me, partner, onPick }: { current: Tab; me: Profile; partner: Profile | undefined; onPick: (t: Tab) => void }) {
  return (
    <div className="wish-shelves" role="tablist" aria-label="Shelves">
      <ShelfTab on={current === 'ours'} onClick={() => onPick('ours')} label="Ours">
        <NestIcon /> Ours
      </ShelfTab>
      <ShelfTab on={current === 'mine'} onClick={() => onPick('mine')} label="Mine">
        <BirdAvatar bird={me.avatar} size={22} decorative /> Mine
      </ShelfTab>
      {partner && (
        <ShelfTab on={current === 'theirs'} onClick={() => onPick('theirs')} label={partner.display_name}>
          <BirdAvatar bird={partner.avatar} size={22} decorative /> {partner.display_name}
        </ShelfTab>
      )}
      <ShelfTab on={current === 'temu'} onClick={() => onPick('temu')} label="Temu">
        <ParcelIcon /> Temu
      </ShelfTab>
    </div>
  )
}

function WishList({ listId, current, tabs }: { listId: string; current: Shelf; tabs: ReactNode }) {
  const { api, data } = useReady()
  const toast = useToast()
  const me = data.me.id
  const list = useLiveList(listId, () => toast("Someone changed that at the same time. Here's the latest."))
  const newest = list.items.reduce((at, i) => (i.updated_at > at ? i.updated_at : at), '')
  const claims = useClaims(`${list.items.length}:${newest}`, () => toast("That surprise couldn't be saved. Here's the latest."))
  const rates = useRates()
  const days = useOccasions()
  const partner = partnerOf(data.members, me)
  const byId = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])

  // Opened just now: plenty for "the last 30 days".
  const [now] = useState(() => new Date())
  const [editing, setEditing] = useState<string | null>(null)
  const [showGotIt, setShowGotIt] = useState(false)
  const [shush, setShush] = useState(false)
  const [star, setStar] = useState(0)
  // Our days sheet: open on one occasion, or on the list (null).
  const [ourDays, setOurDays] = useState<{ start: Occasion | null } | null>(null)
  const occasionById = useMemo(() => new Map(days.occasions.map((o) => [o.id, o])), [days.occasions])

  const onShelf = list.items.filter((w) => shelfOf(w, me) === current && (current !== 'theirs' || w.wish_for === partner?.id))
  const view = splitShelf(onShelf, claims.byWish, now)
  const groups = groupByLove(view.open)
  const order = shelfOrder(view.open)
  const total = current === 'ours' ? totalText(totalOf(view.open, rates)) : null
  const heads = current === 'theirs' ? view.gotIt.filter((w) => gotItThemselves(w, claims.byWish.get(w.id), me)) : []

  const add = (fields: AddedWish): string => {
    const group = view.open.filter((w) => loveOf(w) === fields.love)
    const id = list.add({
      name: fields.name,
      quantity: 1,
      unit: null,
      note: null,
      section: 'other',
      price: fields.price,
      currency: fields.currency,
      link: fields.link,
      image_url: fields.image,
      love: fields.love,
      rank: bottomRank(group),
      wish_for: current === 'ours' ? null : current === 'mine' ? me : (partner?.id ?? null),
      secret_from: current === 'theirs' ? (partner?.id ?? null) : null,
    })
    setStar((n) => n + 1)
    return id
  }

  const change = (wish: ListItem, patch: ItemPatch) => {
    list.change(wish.id, patch)
    // A new link: fetch its picture, and its price if the wish has none.
    if (patch.link) {
      void api.readLink(patch.link).then((info) => {
        if (!info) return
        const fill: ItemPatch = {}
        if (info.image) fill.image_url = info.image
        if (info.price !== null && wish.price === null && patch.price == null) {
          fill.price = info.price
          fill.currency = info.currency
        }
        if (Object.keys(fill).length) list.change(wish.id, fill)
      })
    }
  }

  const setLove = (wish: ListItem, love: Love) => {
    if (loveOf(wish) === love) return
    const group = view.open.filter((w) => loveOf(w) === love)
    change(wish, { love, rank: bottomRank(group) })
  }

  const move = (wish: ListItem, to: number) => {
    const group = view.open.filter((w) => loveOf(w) === loveOf(wish))
    for (const step of moveWithin(group, wish.id, to)) list.change(step.id, { rank: step.rank })
  }

  const gotIt = (wish: ListItem) => {
    change(wish, { got: 1 })
    toast(`${wish.name}: got it!`, { action: { label: 'Undo', onClick: () => change(wish, { got: 0 }) } })
  }

  const remove = (wish: ListItem) => {
    list.remove(wish.id)
    toast(`${wish.name} removed`, { action: { label: 'Undo', onClick: () => list.restore([wish]) } })
  }

  const sendClaim = (wish: ListItem, op: ClaimOp) => {
    claims.send(op)
    const forPartner = wish.wish_for !== null && wish.wish_for !== me
    const name = partner?.display_name ?? 'They'
    if (op.kind === 'claim' && forPartner) setShush(true)
    if (op.kind === 'claim' && !forPartner) toast(`You're getting ${wish.name}`)
    if (op.kind === 'give') {
      // The database ticks it; show that straight away too.
      list.change(wish.id, { got: 1 })
      toast(forPartner ? `Given! ${name} can see it now.` : `${wish.name}: got it!`, {
        action: {
          label: 'Undo',
          onClick: () => {
            claims.send({ kind: 'ungive', item_id: wish.id })
            list.change(wish.id, { got: 0 })
          },
        },
      })
    }
    if (op.kind === 'drop') toast(`Let go of ${wish.name}`)
    if (op.kind === 'occasion') {
      const day = op.occasion_id ? occasionById.get(op.occasion_id) : undefined
      toast(day ? `${wish.name} is for ${day.name}` : `${wish.name} isn't for a day yet`)
    }
  }

  const editingWish = list.items.find((w) => w.id === editing) ?? null
  const empty = list.loaded && view.open.length === 0 && view.gotIt.length === 0 && view.gifts.length === 0

  return (
    <main className="screen wishes">
      <header className="wishes__head">
        <h1 className="screen__title">Wishes</h1>
        <p className="screen__lead">{list.loaded ? lead(current, view.open.length, total, partner) : 'Fetching the wishes…'}</p>
        {star > 0 && <ShootingStar key={star} />}
      </header>

      <ComingUp occasions={days.occasions} claims={claims.byWish.values()} me={me} today={now} onOpen={(start) => setOurDays({ start })} />

      {tabs}

      <AddWish shelf={current} partner={partner} onAdd={add} onFill={(id, patch) => list.change(id, patch)} />

      {list.waiting > 0 && (
        <p className="wishes__offline" role="status">
          Saved on this phone. It'll send when there's signal.
        </p>
      )}

      {heads.map((w) => (
        <p key={w.id} className="wishes__heads-up pop-in" role="status">
          {partner?.display_name ?? 'They'} got <strong>{w.name}</strong> themselves. You might want to swap yours.
          <button type="button" className="button button--quiet" onClick={() => sendClaim(w, { kind: 'drop', item_id: w.id })}>
            Let it go
          </button>
        </p>
      ))}

      {empty ? (
        <LuckyBird shelf={current} partner={partner} />
      ) : (
        <>
          {groups.map((group) => (
            <WishGroup
              key={group.love}
              love={group.love}
              name={group.name}
              wishes={group.wishes}
              numbered={current === 'ours'}
              numberOf={(w) => order.indexOf(w) + 1}
              claims={claims.byWish}
              occasions={occasionById}
              me={me}
              byId={byId}
              canChange={current !== 'theirs'}
              onOpen={(w) => setEditing(w.id)}
              onLove={setLove}
              onMove={move}
            />
          ))}

          {view.gifts.length > 0 && (
            <section className="wishes__group wishes__group--gifts" aria-label="Gifts">
              <h2 className="panel__label">Gifts</h2>
              <ul className="wishes__cards">
                {view.gifts.map((w) => (
                  <GiftCard key={w.id} wish={w} claim={claims.byWish.get(w.id)} byId={byId} onOpen={() => setEditing(w.id)} />
                ))}
              </ul>
            </section>
          )}

          {view.gotIt.length > 0 && (
            <section className="wishes__group wishes__group--got" aria-label="Got it">
              <button type="button" className="wishes__fold" aria-expanded={showGotIt} onClick={() => setShowGotIt((s) => !s)}>
                <span className="panel__label">Got it ({view.gotIt.length})</span>
                <span className={`wishes__fold-arrow${showGotIt ? ' wishes__fold-arrow--open' : ''}`} aria-hidden="true">
                  ›
                </span>
              </button>
              {showGotIt && (
                <ul className="wishes__cards">
                  {view.gotIt.map((w) => (
                    <li key={w.id} className="wish-card wish-card--got">
                      <button type="button" className="wish-card__body" aria-label={`Open ${w.name}`} onClick={() => setEditing(w.id)}>
                        <span className="wish-card__name">{w.name}</span>
                        {w.price !== null && <span className="wish-card__meta">{formatPrice(w.price, w.currency)}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {editingWish && (
        <WishSheet
          wish={editingWish}
          shelf={shelfOf(editingWish, me)}
          claim={claims.byWish.get(editingWish.id)}
          // Not your own birthday: nobody plans a surprise for themselves.
          occasions={upcoming(days.occasions.filter((o) => o.for_person !== me), now)}
          me={me}
          partner={partner}
          byId={byId}
          position={{
            at: view.open.filter((w) => loveOf(w) === loveOf(editingWish)).sort((a, b) => order.indexOf(a) - order.indexOf(b)).indexOf(editingWish),
            of: view.open.filter((w) => loveOf(w) === loveOf(editingWish)).length,
          }}
          onSave={(patch) => change(editingWish, patch)}
          onLove={(love) => setLove(editingWish, love)}
          onMove={(to) => move(editingWish, to)}
          onGotIt={() => gotIt(editingWish)}
          onStillWant={() => change(editingWish, { got: 0 })}
          onRemove={() => remove(editingWish)}
          onClaim={(op) => sendClaim(editingWish, op)}
          onClose={() => setEditing(null)}
        />
      )}
      {ourDays && (
        <OccasionsSheet
          occasions={days.occasions}
          start={ourDays.start}
          me={data.me}
          partner={partner}
          today={now}
          onSave={days.save}
          onRemove={async (id) => {
            const ok = await days.remove(id)
            // Its surprises stay; the server lets go of the day, so fetch them again.
            if (ok) claims.refresh()
            return ok
          }}
          onClose={() => setOurDays(null)}
        />
      )}
      {shush && <ShushBird name={partner?.display_name ?? 'They'} onDone={() => setShush(false)} />}
    </main>
  )
}

function lead(shelf: Shelf, count: number, total: string | null, partner: Profile | undefined): string {
  if (shelf === 'ours') {
    if (!count) return 'Things we want for the home'
    return `${count} for the home${total ? ` · ${total}` : ''}`
  }
  if (shelf === 'mine') return count ? `${count} ${count === 1 ? 'wish' : 'wishes'}. Surprises stay hidden from you.` : 'What would you love?'
  return `${partner ? `${partner.display_name}'s` : 'Their'} wishes. Only you can see what you're getting.`
}

function ShelfTab({ on, onClick, label, children }: { on: boolean; onClick: () => void; label: string; children: ReactNode }) {
  return (
    <button type="button" role="tab" aria-selected={on} aria-label={label} className={`wish-shelf squish${on ? ' wish-shelf--on' : ''}`} onClick={onClick}>
      {children}
    </button>
  )
}

// ---------------------------------------------------------------------------
// The add box
// ---------------------------------------------------------------------------

interface AddedWish {
  name: string
  price: number | null
  currency: ListItem['currency']
  link: string | null
  image: string | null
  love: Love
}

/** What the shop page adds to what was typed: never overriding it. */
function fromShop(read: NonNullable<ReturnType<typeof readWish>>, info: LinkInfo | null) {
  // A pasted link alone is named from its address until the page says better.
  const placeholder = read.guessed
  return {
    name: placeholder && info?.name ? info.name : read.name,
    price: read.price ?? info?.price ?? null,
    currency: read.price !== null ? read.currency : (info?.currency ?? null),
    image: info?.image ?? null,
    placeholder,
  }
}

function AddWish({
  shelf,
  partner,
  onAdd,
  onFill,
}: {
  shelf: Shelf
  partner: Profile | undefined
  onAdd: (wish: AddedWish) => string
  /** Fills in what the shop page said, for a wish added before it answered. */
  onFill: (id: string, patch: ItemPatch) => void
}) {
  const { api } = useReady()
  const [text, setText] = useState('')
  const [ignore, setIgnore] = useState<Found[]>([])
  const [love, setLove] = useState<Love>(DEFAULT_LOVE)
  const [pages, setPages] = useState<Record<string, LinkInfo | null>>({})
  const asked = useRef(new Map<string, Promise<LinkInfo | null>>())
  const input = useRef<HTMLInputElement>(null)
  const read = text.trim() ? readWish(text, ignore) : null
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

  // Look the link up a moment after it's pasted.
  useEffect(() => {
    if (!link || asked.current.has(link)) return
    const timer = window.setTimeout(() => void lookUp(link), 300)
    return () => window.clearTimeout(timer)
  }, [link, lookUp])

  const known = link !== null && link in pages
  const info = link && known ? pages[link] : null
  const looking = link !== null && !known
  const shown = read ? fromShop(read, info) : null

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!read || !shown) return
    const id = onAdd({ name: shown.name, price: shown.price, currency: shown.currency, link: read.link, image: shown.image, love })
    // Added before the shop answered: fill it in when it does.
    if (link && !known) {
      const before = read
      void lookUp(link).then((later) => {
        if (!later) return
        const fill = fromShop(before, later)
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
    setLove(DEFAULT_LOVE)
    input.current?.focus()
  }

  const placeholder =
    shelf === 'ours'
      ? 'Add for the home, like Sofa 12 000 kr'
      : shelf === 'mine'
        ? 'Add a wish, or paste a link'
        : `A secret gift idea for ${partner?.display_name ?? 'them'}`

  return (
    <form className={`wishes__add${shelf === 'theirs' ? ' wishes__add--secret' : ''}`} onSubmit={submit}>
      <div className="wishes__add-box">
        <label className="visually-hidden" htmlFor="wish-add">
          {shelf === 'theirs' ? 'Add a secret gift idea' : 'Add a wish'}
        </label>
        {shelf === 'theirs' && (
          <span className="wishes__add-lock" aria-hidden="true">
            <LockIcon />
          </span>
        )}
        <input
          id="wish-add"
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) setIgnore([])
          }}
          placeholder={placeholder}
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
            <Piece label={`Price ${formatPrice(read.price, read.currency)}`} onDrop={() => setIgnore((l) => [...l, 'price'])}>
              {formatPrice(read.price, read.currency)}
            </Piece>
          )}
          {read.price === null && shown.price !== null && (
            <span className="wish-chip wish-chip--read pop-in" aria-label={`Price from the shop ${formatPrice(shown.price, shown.currency)}`}>
              {formatPrice(shown.price, shown.currency)}
            </span>
          )}
          {read.link && (
            <Piece label={`Link to ${read.words.link}`} onDrop={() => setIgnore((l) => [...l, 'link'])}>
              <LinkIcon /> {read.words.link}
            </Piece>
          )}
          {LOVES.map((l) => (
            <button
              key={l.love}
              type="button"
              className={`wish-chip wish-chip--quiet squish${love === l.love ? ' wish-chip--on' : ''}`}
              aria-pressed={love === l.love}
              onClick={() => setLove(l.love)}
            >
              <Hearts love={l.love} size={11} /> {l.name}
            </button>
          ))}
          {shelf === 'theirs' && <span className="wishes__secret-note">Only you will see this</span>}
        </div>
      )}
    </form>
  )
}

function Piece({ label, onDrop, children }: { label: string; onDrop: () => void; children: ReactNode }) {
  return (
    <button type="button" className="wish-chip wish-chip--read squish pop-in" aria-label={`${label}. Tap to remove`} onClick={onDrop}>
      {children}
      <span className="wish-chip__x" aria-hidden="true">
        ×
      </span>
    </button>
  )
}

// ---------------------------------------------------------------------------
// A priority group, with cards you hold and drag into order
// ---------------------------------------------------------------------------

interface Drag {
  id: string
  startY: number
  dy: number
  /** The middle of each card when the drag began, top to bottom. */
  middles: number[]
  from: number
}

function WishGroup({
  love,
  name,
  wishes,
  numbered,
  numberOf,
  claims,
  occasions,
  me,
  byId,
  canChange,
  onOpen,
  onLove,
  onMove,
}: {
  love: Love
  name: string
  wishes: ListItem[]
  numbered: boolean
  numberOf: (w: ListItem) => number
  claims: ReadonlyMap<string, WishClaim>
  occasions: ReadonlyMap<string, Occasion>
  me: string
  byId: Map<string, Profile>
  canChange: boolean
  onOpen: (w: ListItem) => void
  onLove: (w: ListItem, love: Love) => void
  onMove: (w: ListItem, to: number) => void
}) {
  const ul = useRef<HTMLUListElement>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  const target = (d: Drag) => {
    const middle = d.middles[d.from] + d.dy
    return d.middles.filter((m, i) => i !== d.from && m < middle).length
  }

  const start = (w: ListItem, e: ReactPointerEvent<HTMLButtonElement>) => {
    const cards = [...(ul.current?.querySelectorAll<HTMLElement>(':scope > li') ?? [])]
    const middles = cards.map((c) => {
      const r = c.getBoundingClientRect()
      return r.top + r.height / 2
    })
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ id: w.id, startY: e.clientY, dy: 0, middles, from: wishes.indexOf(w) })
  }

  const end = () => {
    if (!drag) return
    const to = target(drag)
    const w = wishes.find((x) => x.id === drag.id)
    setDrag(null)
    if (w && to !== drag.from) onMove(w, to)
  }

  return (
    <section className={`wishes__group wishes__group--love${love}`} aria-label={name}>
      <h2 className="panel__label wishes__group-head">
        <Hearts love={love} size={12} /> {name}
      </h2>
      <ul className="wishes__cards" ref={ul}>
        {wishes.map((w) => {
          const dragging = drag?.id === w.id
          return (
            <WishCard
              key={w.id}
              wish={w}
              number={numbered ? numberOf(w) : null}
              claim={claims.get(w.id)}
              occasions={occasions}
              me={me}
              byId={byId}
              canChange={canChange}
              lifted={dragging}
              offset={dragging ? drag.dy : 0}
              onOpen={() => onOpen(w)}
              onLove={() => onLove(w, (love === 3 ? 1 : love + 1) as Love)}
              handle={
                canChange && wishes.length > 1 ? (
                  <button
                    type="button"
                    className="wish-card__handle"
                    aria-label={`Hold and drag to move ${w.name}`}
                    onPointerDown={(e) => start(w, e)}
                    onPointerMove={(e) => drag?.id === w.id && setDrag({ ...drag, dy: e.clientY - drag.startY })}
                    onPointerUp={end}
                    onPointerCancel={() => setDrag(null)}
                  >
                    <GripIcon />
                  </button>
                ) : null
              }
            />
          )
        })}
      </ul>
    </section>
  )
}

function WishCard({
  wish,
  number,
  claim,
  occasions,
  me,
  byId,
  canChange,
  lifted,
  offset,
  onOpen,
  onLove,
  handle,
}: {
  wish: ListItem
  number: number | null
  claim: WishClaim | undefined
  occasions: ReadonlyMap<string, Occasion>
  me: string
  byId: Map<string, Profile>
  canChange: boolean
  lifted: boolean
  offset: number
  onOpen: () => void
  onLove: () => void
  handle: ReactNode
}) {
  const [pops, setPops] = useState(0)
  const love = loveOf(wish)
  const shop = wish.link ? shopName(wish.link) : null
  const claimer = claim ? byId.get(claim.claimed_by) : undefined
  const mineClaim = claim?.claimed_by === me
  // Only your own claims carry their day: the other person's are hidden or shared.
  const forDay = mineClaim && claim.occasion_id ? occasions.get(claim.occasion_id) : undefined
  const secret = wish.secret_from !== null

  return (
    <li
      className={`wish-card${lifted ? ' wish-card--lifted' : ''}${mineClaim ? ' wish-card--claimed' : ''}${love === 3 ? ' wish-card--must' : ''}`}
      style={lifted ? { transform: `translateY(${offset}px) scale(1.03)` } : undefined}
    >
      {number !== null && (
        <span className="wish-card__number" aria-label={`Number ${number}`}>
          {number}
        </span>
      )}
      <button type="button" className="wish-card__body" aria-label={`Open ${wish.name}`} onClick={onOpen}>
        <Picture wish={wish} />
        <span className="wish-card__text">
          <span className="wish-card__name">{wish.name}</span>
          <span className="wish-card__meta">
            {wish.price !== null && <span className="wish-card__price">{formatPrice(wish.price, wish.currency)}</span>}
            {shop && <span>{shop}</span>}
            {secret && (
              <span className="wish-card__secret">
                <LockIcon /> Secret
              </span>
            )}
            {claim && claim.state !== 'given' && (
              <span className="wish-card__claim">
                {mineClaim ? (claim.state === 'bought' ? 'You bought it' : "You're getting it") : `${claimer?.display_name ?? 'Someone'} is getting it`}
                {forDay && ` for ${forDay.name}`}
              </span>
            )}
          </span>
        </span>
      </button>
      {canChange ? (
        <button
          type="button"
          className="wish-card__love"
          aria-label={`${loveName(love)}. Tap to change`}
          onClick={() => {
            setPops((n) => n + 1)
            onLove()
          }}
        >
          <Hearts love={love} size={14} key={pops} pop={pops > 0} />
        </button>
      ) : (
        <span className="wish-card__love" aria-label={loveName(love)}>
          <Hearts love={love} size={14} />
        </span>
      )}
      {handle}
      {mineClaim && <Ribbon />}
    </li>
  )
}

function GiftCard({ wish, claim, byId, onOpen }: { wish: ListItem; claim: WishClaim | undefined; byId: Map<string, Profile>; onOpen: () => void }) {
  const from = claim ? byId.get(claim.claimed_by) : undefined
  const when = claim?.given_at ? new Date(claim.given_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : null
  return (
    <li className="wish-card wish-card--gift">
      <button type="button" className="wish-card__body" aria-label={`Open ${wish.name}`} onClick={onOpen}>
        <Picture wish={wish} />
        <span className="wish-card__text">
          <span className="wish-card__name">{wish.name}</span>
          <span className="wish-card__meta">
            <span className="wish-card__from">
              {from && <BirdAvatar bird={from.avatar} size={18} decorative />} From {from?.display_name ?? 'the nest'}
              {when && ` · ${when}`}
            </span>
          </span>
        </span>
      </button>
    </li>
  )
}

// ---------------------------------------------------------------------------
// Playful bits
// ---------------------------------------------------------------------------

/** Adding a wish: a tiny shooting star across the top. */
function ShootingStar() {
  return (
    <svg className="shooting-star" width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
      <path d="M2 30 L24 14" stroke="#F2C76E" strokeWidth="3" strokeLinecap="round" opacity="0.6" />
      <path d="M30 4l2.4 5.6 6 .6-4.6 4 1.4 6-5.2-3.2-5.2 3.2 1.4-6-4.6-4 6-.6Z" fill="#F2C76E" />
    </svg>
  )
}

/** A little ribbon on the corner of a wish you're getting. */
function Ribbon() {
  return (
    <svg className="wish-ribbon" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <path d="M8 0h8l14 14v8Z" fill="#B49AE0" />
      <circle cx="21" cy="9" r="2.6" fill="#FFF6E0" />
    </svg>
  )
}

const SHUSH_MS = 2200

/** Claiming a surprise: a bird with a wing to its beak. Tap to skip. */
function ShushBird({ name, onDone }: { name: string; onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, SHUSH_MS)
    return () => window.clearTimeout(timer)
  }, [onDone])
  return (
    <div className="shush-bird" role="status" onClick={onDone}>
      <svg className="shush-bird__art" width="110" height="100" viewBox="0 0 110 100" aria-hidden="true">
        <ellipse cx="55" cy="62" rx="32" ry="28" fill="#A97142" />
        <ellipse cx="55" cy="70" rx="19" ry="14" fill="#EBD7B8" />
        <circle cx="44" cy="50" r="3.6" fill="#23302A" />
        <circle cx="66" cy="50" r="3.6" fill="#23302A" />
        <path d="M50 58 L55 66 L60 58 Z" fill="#E8A23B" />
        <path className="shush-bird__wing" d="M80 70c-6-14-20-18-24-12 6 2 12 6 14 14Z" fill="#8A5A2B" />
        <rect className="shush-bird__finger" x="53" y="50" width="4" height="18" rx="2" fill="#8A5A2B" />
      </svg>
      <span className="shush-bird__words pop-in">Shh… {name} won't see this.</span>
    </div>
  )
}

/** An empty shelf: a content bird in the nest. */
function LuckyBird({ shelf, partner }: { shelf: Shelf; partner: Profile | undefined }) {
  const words =
    shelf === 'ours'
      ? 'Nothing for the home yet. Add the first thing we want.'
      : shelf === 'mine'
        ? 'Nothing wished for. Lucky bird.'
        : `${partner?.display_name ?? 'They'} hasn't wished for anything yet. You can still keep a secret idea here.`
  return (
    <div className="wishes__empty rise">
      <svg width="140" height="90" viewBox="0 0 140 90" aria-hidden="true">
        <path d="M20 58c10 22 90 22 100 0" fill="#C9A46A" />
        <path d="M18 58c14-8 90-8 104 0" stroke="#8A5A2B" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M26 66c20 6 68 6 88 0" stroke="#8A5A2B" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.5" />
        <g className="wishes__lucky">
          <ellipse cx="70" cy="46" rx="22" ry="16" fill="#A97142" />
          <circle cx="86" cy="36" r="10" fill="#A97142" />
          <path d="M82 35c1.6 1.4 4 1.4 5.6 0" stroke="#23302A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M95 36 L103 38 L95 40 Z" fill="#E8A23B" />
        </g>
        <path className="wishes__lucky-heart" d="M108 18s-5-3-5-7a2.8 2.8 0 0 1 5-1.8 2.8 2.8 0 0 1 5 1.8c0 4-5 7-5 7Z" fill="#E58FA0" />
      </svg>
      <span>{words}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Icons
// ---------------------------------------------------------------------------

function GripIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      {[6, 12, 18].map((y) => (
        <g key={y}>
          <circle cx="9" cy={y} r="1.8" />
          <circle cx="15" cy={y} r="1.8" />
        </g>
      ))}
    </svg>
  )
}

function NestIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M3 12c2 7 16 7 18 0" />
      <path d="M4 12c4-2 12-2 16 0" />
      <ellipse cx="10" cy="10" rx="2.4" ry="3" />
      <ellipse cx="14.5" cy="10" rx="2.4" ry="3" />
    </svg>
  )
}
