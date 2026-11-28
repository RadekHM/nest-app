import { useEffect, useState, type ReactNode } from 'react'
import { BirdAvatar } from '../../components/birds'
import type { Profile } from '../../lib/api'
import type { ItemPatch, ListItem, RepeatUnit } from '../../lib/live-list'
import { addDays, dayLabel, nextWeek, repeatLabel, weekendOf, type Day } from '../../lib/todos'

interface RepeatChoice {
  label: string
  every: number | null
  unit: RepeatUnit | null
}

const REPEATS: RepeatChoice[] = [
  { label: 'Never', every: null, unit: null },
  { label: 'Every day', every: 1, unit: 'day' },
  { label: 'Every week', every: 1, unit: 'week' },
  { label: 'Every 2 weeks', every: 2, unit: 'week' },
  { label: 'Every month', every: 1, unit: 'month' },
]

/**
 * Tap a job to change it: its name, a note, the day, how often it comes
 * back, and who it's for. Changes save when the sheet closes.
 */
export function JobSheet({
  job,
  today,
  people,
  me,
  onSave,
  onRemove,
  onClose,
}: {
  job: ListItem
  today: Day
  people: Profile[]
  me: string
  onSave: (patch: ItemPatch) => void
  onRemove: () => void
  onClose: () => void
}) {
  const [name, setName] = useState(job.name)
  const [note, setNote] = useState(job.note ?? '')
  const [due, setDue] = useState<Day | null>(job.due_on)
  const [repeat, setRepeat] = useState<{ every: number | null; unit: RepeatUnit | null }>({
    every: job.repeat_every,
    unit: job.repeat_unit,
  })
  const [who, setWho] = useState<string | null>(job.assigned_to)
  const [turns, setTurns] = useState(job.take_turns)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const repeats = repeat.every !== null && repeat.unit !== null
  const canTakeTurns = repeats && people.length > 1

  const close = () => {
    const patch: ItemPatch = {}
    const trimmed = name.trim().replace(/\s+/g, ' ')
    if (trimmed && trimmed !== job.name) patch.name = trimmed
    if ((note.trim() || null) !== job.note) patch.note = note.trim() || null
    // A repeat needs a day to count from.
    const day = repeats && !due ? today : due
    if (day !== job.due_on) patch.due_on = day
    if (repeat.every !== job.repeat_every || repeat.unit !== job.repeat_unit) {
      patch.repeat_every = repeat.every
      patch.repeat_unit = repeat.unit
    }
    const takeTurns = canTakeTurns && turns
    if (takeTurns !== job.take_turns) patch.take_turns = takeTurns
    // Taking turns starts with someone: me, unless I picked who.
    const person = takeTurns && !who ? me : who
    if (person !== job.assigned_to) patch.assigned_to = person
    if (Object.keys(patch).length) onSave(patch)
    onClose()
  }

  const days: { label: string; day: Day | null }[] = [
    { label: 'Today', day: today },
    { label: 'Tomorrow', day: addDays(today, 1) },
    { label: 'Weekend', day: weekendOf(today) },
    { label: 'Next week', day: nextWeek(today) },
    { label: 'Someday', day: null },
  ]
  const known = days.some((d) => d.day === due)
  const knownRepeat = REPEATS.some((r) => r.every === repeat.every && r.unit === repeat.unit)

  return (
    <div className="sheet-backdrop" onClick={close}>
      <div className="sheet rise" role="dialog" aria-modal="true" aria-label={`Edit ${job.name}`} onClick={(e) => e.stopPropagation()}>
        <label className="field">
          Job
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
        </label>

        <label className="field">
          Note
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Like: the key is under the pot" maxLength={200} />
        </label>

        <fieldset className="field sheet__sections">
          <legend>When</legend>
          <div className="todo-chips">
            {days.map((d) => (
              <Choice key={d.label} on={d.day === due} onClick={() => setDue(d.day)}>
                {d.label}
              </Choice>
            ))}
            {!known && due && <Choice on>{dayLabel(due, today)}</Choice>}
            <label className="todo-chip todo-chip--pick squish">
              Pick a day
              <input
                type="date"
                aria-label="Pick a day"
                value={due ?? ''}
                onChange={(e) => e.target.value && setDue(e.target.value)}
              />
            </label>
          </div>
        </fieldset>

        <fieldset className="field sheet__sections">
          <legend>Comes back</legend>
          <div className="todo-chips">
            {REPEATS.map((r) => (
              <Choice
                key={r.label}
                on={r.every === repeat.every && r.unit === repeat.unit}
                onClick={() => setRepeat({ every: r.every, unit: r.unit })}
              >
                {r.label}
              </Choice>
            ))}
            {!knownRepeat && repeat.every && repeat.unit && <Choice on>{repeatLabel(repeat.every, repeat.unit)}</Choice>}
          </div>
        </fieldset>

        <fieldset className="field sheet__sections">
          <legend>Who</legend>
          <div className="todo-chips">
            <Choice on={who === null} onClick={() => setWho(null)}>
              Either of us
            </Choice>
            {people.map((p) => (
              <Choice key={p.id} on={who === p.id} onClick={() => setWho(p.id)}>
                <BirdAvatar bird={p.avatar} size={22} decorative /> {p.display_name}
              </Choice>
            ))}
          </div>
        </fieldset>

        {canTakeTurns && (
          <div className="field todo-turns">
            <span>
              Take turns
              <small>It goes to the other one of us each time it's done.</small>
            </span>
            <button type="button" role="switch" className="switch" aria-checked={turns} aria-label="Take turns" onClick={() => setTurns((t) => !t)} />
          </div>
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

function Choice({ on, onClick, children }: { on: boolean; onClick?: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`todo-chip squish${on ? ' todo-chip--on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}
