import { useEffect, useState } from 'react'
import { BirdAvatar } from '../../components/birds'
import { TickBurst } from '../../components/TickBurst'
import type { ClaimOp, Occasion, Profile, WishClaim } from '../../lib/api'
import type { Currency, ItemPatch, ListItem } from '../../lib/live-list'
import { claimStepName, claimView, CLAIM_STEPS, CURRENCIES, LOVES, loveOf, nextStep, readAmount, shopName, type Love, type Shelf } from '../../lib/wishes'
import { Choice, Hearts, LinkIcon, LockIcon, Picture } from './parts'

/**
 * Tap a wish to see it whole: picture, price, link, note and priority, and
 * (on someone else's wish or a shared one) the "I'll get this" steps.
 * Changes save when the sheet closes. Someone else's own wish is read only.
 */
export function WishSheet({
  wish,
  shelf,
  claim,
  occasions,
  me,
  partner,
  byId,
  position,
  onSave,
  onLove,
  onMove,
  onGotIt,
  onStillWant,
  onRemove,
  onClaim,
  onClose,
}: {
  wish: ListItem
  shelf: Shelf
  claim: WishClaim | undefined
  /** Our days, the next one first, to plan a surprise for. */
  occasions: Occasion[]
  me: string
  partner: Profile | undefined
  byId: Map<string, Profile>
  /** Where it sits in its priority group, for Move up / Move down. */
  position: { at: number; of: number }
  onSave: (patch: ItemPatch) => void
  onLove: (love: Love) => void
  onMove: (to: number) => void
  onGotIt: () => void
  onStillWant: () => void
  onRemove: () => void
  onClaim: (op: ClaimOp) => void
  onClose: () => void
}) {
  const secret = wish.secret_from !== null
  // Their own wish is theirs to word; a secret idea is yours.
  const editable = shelf !== 'theirs' || secret
  const done = wish.done_at !== null

  const [name, setName] = useState(wish.name)
  const [note, setNote] = useState(wish.note ?? '')
  const [price, setPrice] = useState(wish.price === null ? '' : String(wish.price))
  const [currency, setCurrency] = useState<Currency>(wish.currency ?? 'NOK')
  const [link, setLink] = useState(wish.link ?? '')
  const [bursts, setBursts] = useState(0)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const save = () => {
    if (!editable) return
    const patch: ItemPatch = {}
    const trimmed = name.trim().replace(/\s+/g, ' ')
    if (trimmed && trimmed !== wish.name) patch.name = trimmed.slice(0, 80)
    if ((note.trim() || null) !== wish.note) patch.note = note.trim() || null
    const amount = price.trim() ? readAmount(price) : null
    const cur = amount === null ? null : currency
    if (amount !== wish.price || cur !== wish.currency) {
      patch.price = amount
      patch.currency = cur
    }
    const url = link.trim()
    const goodLink = /^https?:\/\/\S+$/i.test(url) ? url.slice(0, 500) : null
    if (goodLink !== wish.link && (goodLink || !url)) {
      patch.link = goodLink
      // A new link means the old picture is no longer right.
      if (wish.image_url) patch.image_url = null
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

  const love = loveOf(wish)
  const shop = wish.link ? shopName(wish.link) : null
  const view = claimView(wish, claim, me)
  const canClaim = !done && shelf !== 'mine' && view.kind === 'none'

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet rise wish-sheet" role="dialog" aria-modal="true" aria-label={wish.name} onClick={(e) => e.stopPropagation()}>
        <div className="wish-sheet__top">
          <Picture wish={wish} size={84} />
          {secret && (
            <span className="wish-sheet__secret">
              <LockIcon /> Secret idea. Only you can see it.
            </span>
          )}
        </div>

        {editable ? (
          <>
            <label className="field">
              Wish
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
            </label>

            <div className="field wish-sheet__price">
              <label htmlFor="wish-price">Price</label>
              <div className="wish-sheet__price-row">
                <input
                  id="wish-price"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  inputMode="decimal"
                  placeholder="Like 1200"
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

            <label className="field">
              Link
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="Paste the shop's page" inputMode="url" maxLength={500} />
            </label>

            <label className="field">
              Note
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Like: size M, the blue one" maxLength={200} />
            </label>

            {!done && (
              <fieldset className="field">
                <legend>How much</legend>
                <div className="wish-chips">
                  {LOVES.map((l) => (
                    <Choice key={l.love} on={love === l.love} onClick={() => onLove(l.love)}>
                      <Hearts love={l.love} size={11} /> {l.name}
                    </Choice>
                  ))}
                </div>
                {position.of > 1 && (
                  <div className="wish-sheet__move">
                    <button type="button" className="button button--soft" disabled={position.at <= 0} onClick={() => onMove(position.at - 1)}>
                      Move up
                    </button>
                    <button
                      type="button"
                      className="button button--soft"
                      disabled={position.at >= position.of - 1}
                      onClick={() => onMove(position.at + 1)}
                    >
                      Move down
                    </button>
                  </div>
                )}
              </fieldset>
            )}
          </>
        ) : (
          <div className="wish-sheet__read">
            <h2 className="wish-sheet__name">{wish.name}</h2>
            <p className="wish-sheet__love">
              <Hearts love={love} size={14} /> {LOVES.find((l) => l.love === love)?.name}
            </p>
            {wish.note && <p>{wish.note}</p>}
          </div>
        )}

        {wish.link && (
          <a className="button button--soft wish-sheet__shop" href={wish.link} target="_blank" rel="noopener noreferrer">
            <LinkIcon /> Open {shop ?? 'the shop'}
          </a>
        )}

        {/* Surprises */}
        {canClaim && (
          <div className="wish-sheet__claim">
            <button type="button" className="button squish" onClick={then(() => onClaim({ kind: 'claim', item_id: wish.id }))}>
              I'll get this
            </button>
            <small>{shelf === 'theirs' ? `${partner?.display_name ?? 'They'} won't see that you are.` : "We'll both see you're getting it."}</small>
          </div>
        )}
        {view.kind === 'mine' && (
          <div className="wish-sheet__claim">
            <ol className="wish-steps" aria-label="Your surprise">
              {CLAIM_STEPS.map((s, i) => (
                <li
                  key={s.state}
                  className={`wish-steps__step${CLAIM_STEPS.findIndex((x) => x.state === view.claim.state) >= i ? ' wish-steps__step--done' : ''}`}
                >
                  {s.name}
                </li>
              ))}
            </ol>
            {nextStep(view.claim.state) && (
              <span className="wish-sheet__burst">
                <button
                  type="button"
                  className="button squish"
                  onClick={() => {
                    const step = nextStep(view.claim.state)
                    if (!step) return
                    setBursts((n) => n + 1)
                    if (step.state === 'given') then(() => onClaim({ kind: 'give', item_id: wish.id }))()
                    else onClaim({ kind: 'state', item_id: wish.id, state: 'bought' })
                  }}
                >
                  {nextStep(view.claim.state)?.label}
                </button>
                {bursts > 0 && <TickBurst key={bursts} />}
              </span>
            )}
            {view.claim.state !== 'given' && occasions.length > 0 && (
              <fieldset className="wish-sheet__for">
                <legend>For</legend>
                <div className="wish-chips">
                  {occasions.map((o) => (
                    <Choice
                      key={o.id}
                      on={view.claim.occasion_id === o.id}
                      onClick={() =>
                        onClaim({ kind: 'occasion', item_id: wish.id, occasion_id: view.claim.occasion_id === o.id ? null : o.id })
                      }
                    >
                      {o.name}
                    </Choice>
                  ))}
                </div>
              </fieldset>
            )}
            {view.claim.state !== 'given' && (
              <button type="button" className="button button--quiet" onClick={then(() => onClaim({ kind: 'drop', item_id: wish.id }))}>
                Changed my mind
              </button>
            )}
          </div>
        )}
        {view.kind === 'theirs' && view.claim.state !== 'given' && (
          <p className="wish-sheet__note">
            <BirdAvatar bird={byId.get(view.claim.claimed_by)?.avatar ?? 'sparrow'} size={22} decorative />{' '}
            {byId.get(view.claim.claimed_by)?.display_name ?? 'Someone'} is getting this.
          </p>
        )}
        {view.kind === 'gift' && (
          <p className="wish-sheet__note">
            A gift from {byId.get(view.claim.claimed_by)?.display_name ?? 'the nest'}. {claimStepName('given')}{' '}
            {view.claim.given_at && new Date(view.claim.given_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}.
          </p>
        )}
        {shelf === 'mine' && !done && <p className="wish-sheet__hint">Thinking of buying it yourself? Ask the nest first.</p>}

        <div className="sheet__actions">
          {editable && view.kind !== 'gift' && (
            <button type="button" className="button button--quiet sheet__remove" onClick={then(onRemove)}>
              Remove
            </button>
          )}
          {editable && shelf !== 'theirs' && !done && view.kind !== 'mine' && (
            <button type="button" className="button button--soft squish" onClick={then(onGotIt)}>
              Got it
            </button>
          )}
          {editable && done && view.kind === 'none' && (
            <button type="button" className="button button--soft squish" onClick={then(onStillWant)}>
              Still want it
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
