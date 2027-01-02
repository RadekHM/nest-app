// What the Temu and Gifts tabs share: a card with a Bought tick, the Bought
// fold, and the sheet behind a card. Both are plain shared lists: nothing
// secret, either of us adds, and bought ones stay 30 days.
import { useEffect, useState, type ReactNode } from 'react'
import { BirdAvatar } from '../../components/birds'
import { TickBurst } from '../../components/TickBurst'
import type { Occasion, Profile } from '../../lib/api'
import { NAME_MAX, tidyName } from '../../lib/gifts'
import type { Currency, ItemPatch, ListItem } from '../../lib/live-list'
import { shortTitle } from '../../lib/temu'
import { BOUGHT_DAYS, CURRENCIES, readAmount, shopName } from '../../lib/wishes'
import { Choice, LinkIcon, Picture } from './parts'

const TICK_MS = 600

/** A card: picture, name, a line about it, and a round tick to mark it bought. */
export function TickCard({
  item,
  icon,
  meta,
  adder,
  className = '',
  onOpen,
  onBought,
}: {
  item: ListItem
  /** Shown when there's no picture; a gift box by default. */
  icon?: ReactNode
  meta: ReactNode
  adder: Profile | undefined
  className?: string
  onOpen: () => void
  onBought: () => void
}) {
  const [ticked, setTicked] = useState(false)
  return (
    <li className={`wish-card tick-card ${className}${ticked ? ' tick-card--ticked' : ''}`}>
      <button type="button" className="wish-card__body" aria-label={`Open ${item.name}`} onClick={onOpen}>
        <Picture wish={item} icon={icon} />
        <span className="wish-card__text">
          <span className="wish-card__name">{item.name}</span>
          <span className="wish-card__meta">
            {meta}
            {adder && (
              <span className="wish-card__from">
                <BirdAvatar bird={adder.avatar} size={18} decorative /> {adder.display_name}
              </span>
            )}
          </span>
        </span>
      </button>
      <span className="tick-card__wrap">
        <button
          type="button"
          className="tick-card__tick squish"
          aria-label={`Bought ${item.name}`}
          disabled={ticked}
          onClick={() => {
            setTicked(true)
            // A moment to see the tick before the card slides off to Bought.
            window.setTimeout(() => {
              onBought()
              setTicked(false)
            }, TICK_MS)
          }}
        >
          <TickIcon />
        </button>
        {ticked && <TickBurst />}
      </span>
    </li>
  )
}

/** "Bought (3)": folded away, newest first, for 30 days. */
export function BoughtFold({ items, describe, onOpen }: { items: ListItem[]; describe: (item: ListItem) => string; onOpen: (item: ListItem) => void }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return null
  return (
    <section className="wishes__group wishes__group--got" aria-label="Bought">
      <button type="button" className="wishes__fold" aria-expanded={open} onClick={() => setOpen((s) => !s)}>
        <span className="panel__label">Bought ({items.length})</span>
        <span className={`wishes__fold-arrow${open ? ' wishes__fold-arrow--open' : ''}`} aria-hidden="true">
          ›
        </span>
      </button>
      {open && (
        <ul className="wishes__cards">
          {items.map((item) => (
            <li key={item.id} className="wish-card wish-card--got">
              <button type="button" className="wish-card__body" aria-label={`Open ${item.name}`} onClick={() => onOpen(item)}>
                <span className="wish-card__name">{item.name}</span>
                <span className="wish-card__meta">{describe(item)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <p className="wishes__fold-note">Bought ones stay here for {BOUGHT_DAYS} days.</p>}
    </section>
  )
}

/**
 * Tap a Temu item or a gift to see it whole and change it. Temu items have
 * how many; gifts have who they're for and the occasion. Changes save when
 * the sheet closes.
 */
export function ItemSheet({
  item,
  kind,
  icon,
  addedBy,
  boughtBy,
  people = [],
  occasions = [],
  onSave,
  onBought,
  onStillWant,
  onRemove,
  onClose,
}: {
  item: ListItem
  kind: 'temu' | 'gift'
  icon?: ReactNode
  addedBy: string
  boughtBy: string | null
  /** Gifts: names given before, to pick from. */
  people?: string[]
  /** Gifts: the occasions a gift can be for. */
  occasions?: Occasion[]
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
  const [giftFor, setGiftFor] = useState(item.gift_for ?? '')
  const [occasion, setOccasion] = useState(item.occasion_id)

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
    if (kind === 'temu' && quantity !== item.quantity && !done) patch.quantity = quantity
    if (kind === 'gift') {
      const person = tidyName(giftFor)
      if (person !== item.gift_for) patch.gift_for = person
      if (occasion !== item.occasion_id) patch.occasion_id = occasion
    }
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

  const shop = item.link ? shopName(item.link) : null
  const others = people.filter((p) => p.toLocaleLowerCase('en') !== giftFor.trim().toLocaleLowerCase('en')).slice(0, 6)

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet rise wish-sheet" role="dialog" aria-modal="true" aria-label={item.name} onClick={(e) => e.stopPropagation()}>
        <div className="wish-sheet__top">
          <Picture wish={item} size={84} icon={icon} />
          <span className="wish-sheet__added">
            Added by {addedBy === 'You' ? 'you' : addedBy}
            {boughtBy && <br />}
            {boughtBy}
          </span>
        </div>

        <label className="field">
          {kind === 'gift' ? 'Gift' : 'What'}
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>
        {kind === 'temu' && item.name.length > 30 && name === item.name && (
          <button type="button" className="button button--quiet item-sheet__shorten" onClick={() => setName(shortTitle(name))}>
            Shorten the name
          </button>
        )}

        {kind === 'gift' && (
          <div className="field">
            <label htmlFor="gift-for">For</label>
            <input id="gift-for" value={giftFor} onChange={(e) => setGiftFor(e.target.value)} placeholder="Like Mum, or Ole" maxLength={NAME_MAX} />
            {others.length > 0 && (
              <div className="wish-chips item-sheet__people" role="group" aria-label="People">
                {others.map((p) => (
                  <Choice key={p} on={false} onClick={() => setGiftFor(p)}>
                    {p}
                  </Choice>
                ))}
              </div>
            )}
          </div>
        )}

        {kind === 'gift' && occasions.length > 0 && (
          <fieldset className="field">
            <legend>Occasion</legend>
            <div className="wish-chips">
              {occasions.map((o) => (
                <Choice key={o.id} on={occasion === o.id} onClick={() => setOccasion(occasion === o.id ? null : o.id)}>
                  {o.name}
                </Choice>
              ))}
            </div>
          </fieldset>
        )}

        <div className="field wish-sheet__price">
          <label htmlFor="item-price">{kind === 'temu' ? 'Price each' : 'Price'}</label>
          <div className="wish-sheet__price-row">
            <input
              id="item-price"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              inputMode="decimal"
              placeholder={kind === 'temu' ? 'Like 49' : 'Like 300'}
              maxLength={14}
            />
            <div className="wish-chips" role="group" aria-label="Currency">
              {CURRENCIES.map((c) => (
                <Choice key={c} on={currency === c} onClick={() => setCurrency(c)}>
                  {c}
                </Choice>
              ))}
            </div>
          </div>
        </div>

        {kind === 'temu' && !done && (
          <div className="field">
            <span id="item-many">How many</span>
            <div className="item-sheet__many" role="group" aria-labelledby="item-many">
              <button
                type="button"
                className="button button--soft squish"
                aria-label="One less"
                disabled={quantity <= 1}
                onClick={() => setQuantity((q) => q - 1)}
              >
                −
              </button>
              <span className="item-sheet__count" aria-live="polite">
                {quantity}
              </span>
              <button
                type="button"
                className="button button--soft squish"
                aria-label="One more"
                disabled={quantity >= 99}
                onClick={() => setQuantity((q) => q + 1)}
              >
                +
              </button>
            </div>
          </div>
        )}

        <label className="field">
          Link
          <input
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder={kind === 'temu' ? 'Paste the Temu link' : "Paste the shop's page"}
            inputMode="url"
            maxLength={500}
          />
        </label>

        <label className="field">
          Note
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={kind === 'temu' ? 'Like: the grey one, size M' : 'Like: she has the red one already'}
            maxLength={200}
          />
        </label>

        {item.link && (
          <a className="button button--soft wish-sheet__shop" href={item.link} target="_blank" rel="noopener noreferrer">
            <LinkIcon /> Open {kind === 'temu' ? 'in Temu' : (shop ?? 'the shop')}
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

function TickIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5 10 17 19 7" />
    </svg>
  )
}
