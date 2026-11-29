import { useEffect, useState } from 'react'
import { SECTIONS, type Section } from '../../lib/groceries'
import type { ItemPatch, ListItem } from '../../lib/live-list'

/** Tap an item to fix its name or amount, add a note, or move it to another section. */
export function ItemSheet({
  item,
  showSections = true,
  onSave,
  onRemove,
  onClose,
}: {
  item: ListItem
  /** Our own lists have no shop sections. */
  showSections?: boolean
  onSave: (patch: ItemPatch) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(item.name)
  const [quantity, setQuantity] = useState(item.quantity)
  const [note, setNote] = useState(item.note ?? '')
  const [section, setSection] = useState<Section>(item.section)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Changes save when the sheet closes, so there's no Save button to miss.
  const close = () => {
    const patch: ItemPatch = {}
    const trimmed = name.trim().replace(/\s+/g, ' ')
    if (trimmed && trimmed !== item.name) patch.name = trimmed
    if (quantity !== item.quantity) patch.quantity = quantity
    if ((note.trim() || null) !== item.note) patch.note = note.trim() || null
    if (section !== item.section) patch.section = section
    if (Object.keys(patch).length) onSave(patch)
    onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet rise" role="dialog" aria-modal="true" aria-label={`Edit ${item.name}`} onClick={(e) => e.stopPropagation()}>
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>

        <div className="field">
          How many
          <div className="stepper">
            <button type="button" className="stepper__button squish" aria-label="One fewer" disabled={quantity <= 1} onClick={() => setQuantity((q) => q - 1)}>
              −
            </button>
            <span className="stepper__value" aria-live="polite">
              {quantity}
              {item.unit && <small> × {item.unit}</small>}
            </span>
            <button type="button" className="stepper__button squish" aria-label="One more" disabled={quantity >= 99} onClick={() => setQuantity((q) => q + 1)}>
              +
            </button>
          </div>
        </div>

        <label className="field">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Like: the lactose-free one" maxLength={200} />
        </label>

        {showSections && (
          <fieldset className="field sheet__sections">
            <legend>Section</legend>
            <div className="groceries__chips">
              {SECTIONS.map((s) => (
                <button
                  key={s.key}
                  type="button"
                  className={`grocery-chip squish${s.key === section ? ' grocery-chip--on' : ''}`}
                  aria-pressed={s.key === section}
                  onClick={() => setSection(s.key)}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </fieldset>
        )}

        <div className="sheet__actions">
          <button
            type="button"
            className="button button--quiet sheet__remove"
            onClick={() => {
              onRemove()
              onClose()
            }}
          >
            Remove
          </button>
          <button type="button" className="button squish" onClick={close}>
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
