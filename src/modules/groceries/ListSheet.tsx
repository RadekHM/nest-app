import { useEffect, useState, type FormEvent } from 'react'

/** Name a new list, or rename or remove one of our own lists. */
export function ListSheet({
  title,
  initial = '',
  onSave,
  onRemove,
  onClose,
}: {
  title: string
  initial?: string
  /** Resolves to true when it saved, so the sheet can close. */
  onSave: (name: string) => Promise<boolean>
  onRemove?: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const [busy, setBusy] = useState(false)
  const trimmed = name.trim().replace(/\s+/g, ' ')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!trimmed || busy) return
    setBusy(true)
    const ok = await onSave(trimmed)
    setBusy(false)
    if (ok) onClose()
  }

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <form className="sheet rise" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onSubmit={submit}>
        <h2 className="sheet__title">{title}</h2>
        <label className="field">
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Like: IKEA, Pharmacy, Party" maxLength={40} autoFocus />
        </label>
        <div className="sheet__actions">
          {onRemove ? (
            <button
              type="button"
              className="button button--quiet sheet__remove"
              onClick={() => {
                onRemove()
                onClose()
              }}
            >
              Remove list
            </button>
          ) : (
            <button type="button" className="button button--quiet" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="submit" className="button squish" disabled={!trimmed || busy}>
            {onRemove ? 'Save' : 'Create'}
          </button>
        </div>
      </form>
    </div>
  )
}
