// The days gifts are for: a "Coming up" strip on the Wishes screen, and a
// sheet to add birthdays and the anniversary (Christmas Eve is there from
// the start). The days aren't secret, so both of us see and change them.
// Which surprise is for which day lives on the claim, which stays hidden.
import { useEffect, useState } from 'react'
import type { Occasion, OccasionDraft, OccasionKind, Profile, WishClaim } from '../../lib/api'
import {
  dayText,
  daysInMonth,
  daysUntil,
  giftsFor,
  giftsText,
  MONTHS,
  OCCASION_KINDS,
  suggestedName,
  upcoming,
  whenText,
} from '../../lib/wishes'
import { Choice } from './parts'

/** How many occasions the strip shows. The sheet has them all. */
const STRIP = 3

/** The next few days, soonest first, each with your own gifts for it. */
export function ComingUp({
  occasions,
  claims,
  me,
  today,
  onOpen,
}: {
  occasions: Occasion[]
  claims: Iterable<WishClaim>
  me: string
  today: Date
  /** An occasion to change, or null for the whole list. */
  onOpen: (occasion: Occasion | null) => void
}) {
  const next = upcoming(occasions, today).slice(0, STRIP)
  const mine = [...claims]
  return (
    <section className="coming-up" aria-label="Coming up">
      <div className="coming-up__head">
        <h2 className="panel__label">Coming up</h2>
        <button type="button" className="button button--quiet coming-up__all" onClick={() => onOpen(null)}>
          {occasions.length ? 'Our days' : 'Add a birthday'}
        </button>
      </div>
      {next.length > 0 && (
        <ul className="coming-up__list">
          {next.map((o) => {
            const days = daysUntil(o, today)
            const gifts = giftsText(giftsFor(o.id, mine, me))
            return (
              <li key={o.id}>
                <button
                  type="button"
                  className={`coming-up__day squish coming-up__day--${o.kind}${days <= 7 ? ' coming-up__day--close' : ''}`}
                  onClick={() => onOpen(o)}
                >
                  <OccasionIcon kind={o.kind} />
                  <span className="coming-up__name">{o.name}</span>
                  <span className="coming-up__when">{capital(whenText(o, today))}</span>
                  {gifts && <span className="coming-up__gifts">{gifts}</span>}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

type Editing = { occasion: Occasion | null } | null

/**
 * Our days: the list, and a form to add or change one. Opens on the list,
 * or straight on one occasion when `start` is given.
 */
export function OccasionsSheet({
  occasions,
  start,
  me,
  partner,
  today,
  onSave,
  onRemove,
  onClose,
}: {
  occasions: Occasion[]
  start: Occasion | null
  me: Profile
  partner: Profile | undefined
  today: Date
  onSave: (occasion: OccasionDraft & { id?: string }) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
  onClose: () => void
}) {
  // With nothing to list yet, go straight to adding one.
  const [editing, setEditing] = useState<Editing>(start || !occasions.length ? { occasion: start } : null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet rise occasion-sheet" role="dialog" aria-modal="true" aria-label="Our days" onClick={(e) => e.stopPropagation()}>
        {editing ? (
          <OccasionForm
            key={editing.occasion?.id ?? 'new'}
            occasion={editing.occasion}
            me={me}
            partner={partner}
            onSave={onSave}
            onRemove={onRemove}
            // Back to the list, or closed when the sheet opened on this one.
            onDone={() => (start ? onClose() : setEditing(null))}
          />
        ) : (
          <>
            <h2 className="occasion-sheet__title">Our days</h2>
            <p className="occasion-sheet__lead">Birthdays and the days we give gifts. Plan a surprise for one from its wish.</p>
            <ul className="occasion-list">
              {upcoming(occasions, today).map((o) => (
                <li key={o.id}>
                  <button type="button" className="occasion-list__row" aria-label={`Change ${o.name}`} onClick={() => setEditing({ occasion: o })}>
                    <OccasionIcon kind={o.kind} />
                    <span className="occasion-list__name">{o.name}</span>
                    <span className="occasion-list__when">
                      {/* "in 6 days" when it's close; far off, the date says it all. */}
                      {whenText(o, today).startsWith('on ') ? dayText(o) : `${dayText(o)} · ${whenText(o, today)}`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="sheet__actions">
              <button type="button" className="button button--soft squish" onClick={() => setEditing({ occasion: null })}>
                Add a day
              </button>
              <button type="button" className="button squish" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function OccasionForm({
  occasion,
  me,
  partner,
  onSave,
  onRemove,
  onDone,
}: {
  occasion: Occasion | null
  me: Profile
  partner: Profile | undefined
  onSave: (occasion: OccasionDraft & { id?: string }) => Promise<boolean>
  onRemove: (id: string) => Promise<boolean>
  onDone: () => void
}) {
  const people = partner ? [partner, me] : [me]
  const personOf = (id: string | null) => people.find((p) => p.id === id)

  const [kind, setKind] = useState<OccasionKind>(occasion?.kind ?? 'birthday')
  const [forPerson, setForPerson] = useState<string | null>(occasion ? occasion.for_person : people[0].id)
  const [name, setName] = useState(occasion?.name ?? suggestedName('birthday', people[0]))
  const [month, setMonth] = useState(occasion?.month ?? 1)
  const [day, setDay] = useState(occasion?.day ?? 1)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [sure, setSure] = useState(false)

  // Kinds to pick from. Christmas comes with the nest, so it's only shown on itself.
  const kinds = OCCASION_KINDS.filter((k) => k.kind !== 'christmas' || kind === 'christmas')

  /** Follows the kind and person with the name, unless someone typed their own. */
  const retitle = (nextKind: OccasionKind, nextPerson: string | null) => {
    const before = suggestedName(kind, personOf(forPerson))
    if (!name.trim() || name === before) setName(suggestedName(nextKind, personOf(nextPerson)))
  }

  const pickKind = (k: OccasionKind) => {
    // A birthday is someone's; the others are ours.
    const person = k === 'birthday' ? (forPerson ?? people[0].id) : null
    retitle(k, person)
    setKind(k)
    setForPerson(person)
  }

  const pickPerson = (id: string) => {
    retitle(kind, id)
    setForPerson(id)
  }

  const pickMonth = (m: number) => {
    setMonth(m)
    setDay((d) => Math.min(d, daysInMonth(m)))
  }

  const trimmed = name.trim().replace(/\s+/g, ' ').slice(0, 40)

  const save = async () => {
    if (!trimmed || busy) return
    setBusy(true)
    setFailed(false)
    const ok = await onSave({ ...(occasion ? { id: occasion.id } : {}), name: trimmed, kind, for_person: forPerson, month, day })
    setBusy(false)
    if (ok) onDone()
    else setFailed(true)
  }

  const remove = async () => {
    if (!occasion || busy) return
    if (!sure) {
      setSure(true)
      return
    }
    setBusy(true)
    const ok = await onRemove(occasion.id)
    setBusy(false)
    if (ok) onDone()
    else setFailed(true)
  }

  return (
    <form
      className="occasion-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
    >
      <h2 className="occasion-sheet__title">{occasion ? occasion.name : 'Add a day'}</h2>

      <fieldset className="field">
        <legend>What is it</legend>
        <div className="wish-chips">
          {kinds.map((k) => (
            <Choice key={k.kind} on={kind === k.kind} onClick={() => pickKind(k.kind)}>
              <OccasionIcon kind={k.kind} /> {k.name}
            </Choice>
          ))}
        </div>
      </fieldset>

      {kind === 'birthday' && (
        <fieldset className="field">
          <legend>Whose</legend>
          <div className="wish-chips">
            {people.map((p) => (
              <Choice key={p.id} on={forPerson === p.id} onClick={() => pickPerson(p.id)}>
                {p.id === me.id ? 'Mine' : p.display_name}
              </Choice>
            ))}
          </div>
        </fieldset>
      )}

      <label className="field">
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Like: Mum's visit" />
      </label>

      <div className="occasion-form__date">
        <label className="field">
          Day
          <select value={day} onChange={(e) => setDay(Number(e.target.value))}>
            {Array.from({ length: daysInMonth(month) }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </label>
        <label className="field occasion-form__month">
          Month
          <select value={month} onChange={(e) => pickMonth(Number(e.target.value))}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </label>
      </div>
      {month === 2 && day === 29 && <p className="field__hint">In other years it's on 28 February.</p>}

      {failed && (
        <p className="occasion-form__error" role="alert">
          That couldn't be saved. Check the connection and try again.
        </p>
      )}

      <div className="sheet__actions">
        {occasion && (
          <button type="button" className="button button--quiet sheet__remove" onClick={() => void remove()} disabled={busy}>
            {sure ? 'Tap again to remove' : 'Remove'}
          </button>
        )}
        <button type="button" className="button button--soft" onClick={onDone} disabled={busy}>
          Back
        </button>
        <button type="submit" className="button squish" disabled={!trimmed || busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  )
}

export function OccasionIcon({ kind }: { kind: OccasionKind }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2.2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: 'occasion-icon',
  }
  if (kind === 'birthday') {
    // A cake with a candle.
    return (
      <svg {...common}>
        <path d="M4 20h16v-7a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7ZM4 15c2 1.5 4 1.5 5.3 0 1.4 1.5 4 1.5 5.4 0 1.3 1.5 3.3 1.5 5.3 0M12 11V7" />
        <path d="M12 3.5c.9.9.9 2 0 2.6-.9-.6-.9-1.7 0-2.6Z" />
      </svg>
    )
  }
  if (kind === 'anniversary') {
    // Two rings.
    return (
      <svg {...common}>
        <circle cx="9" cy="14" r="5" />
        <circle cx="15" cy="14" r="5" />
        <path d="m10 5 2-2 2 2" />
      </svg>
    )
  }
  if (kind === 'christmas') {
    // A little tree with a star.
    return (
      <svg {...common}>
        <path d="M12 5 6 13h3l-4 6h14l-4-6h3l-6-8ZM12 19v2" />
        <path d="m12 1.5.7 1.5 1.6.2-1.2 1 .3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1 1.6-.2.7-1.5Z" />
      </svg>
    )
  }
  // A calendar page.
  return (
    <svg {...common}>
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  )
}
