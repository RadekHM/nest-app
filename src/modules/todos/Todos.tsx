import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { BirdAvatar } from '../../components/birds'
import { TickBurst } from '../../components/TickBurst'
import type { Profile } from '../../lib/api'
import type { ListItem } from '../../lib/live-list'
import { useReady } from '../../lib/nest-context'
import { readLocal, writeLocal } from '../../lib/storage'
import { useToast } from '../../lib/toast-context'
import {
  addDays,
  dayLabel,
  dayOf,
  groupJobs,
  isMine,
  jobFields,
  readJob,
  repeatLabel,
  seeYou,
  tickChange,
  todayBlurb,
  todayCounts,
  type Day,
  type Found,
  type GroupKey,
} from '../../lib/todos'
import { useListId } from '../../lib/useListId'
import { useLiveList } from '../../lib/useLiveList'
import { JobSheet } from './JobSheet'
import './Todos.css'

const MINE_KEY = 'nest.todos.mine'

export function Todos() {
  const { id, failed } = useListId('todos')
  if (id) return <TodoList listId={id} />
  return (
    <main className="screen rise">
      <h1 className="screen__title">To-dos</h1>
      <p className="screen__lead">{failed ? "We couldn't open the list. Check the connection and try again." : 'Opening the list…'}</p>
    </main>
  )
}

/** Today's date, kept fresh if the app stays open past midnight. */
function useToday(): Day {
  const [today, setToday] = useState(() => dayOf())
  useEffect(() => {
    const check = () => setToday(dayOf())
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

function TodoList({ listId }: { listId: string }) {
  const { data } = useReady()
  const toast = useToast()
  const list = useLiveList(listId, () => toast("Someone changed that at the same time. Here's the latest."))
  const today = useToday()
  const me = data.me.id
  const people = useMemo(() => data.members.filter((m) => !m.disabled), [data.members])
  const byId = useMemo(() => new Map(data.members.map((m) => [m.id, m])), [data.members])

  const [mine, setMine] = useState(() => readLocal(MINE_KEY) === '1')
  const [editing, setEditing] = useState<string | null>(null)
  const [showDone, setShowDone] = useState(false)
  const [celebrate, setCelebrate] = useState(false)

  const shown = mine ? list.items.filter((j) => isMine(j, me)) : list.items
  const groups = groupJobs(shown, today)
  const open = groups.filter((g) => g.key !== 'done')
  const done = groups.find((g) => g.key === 'done')
  const dueNow = groups.filter((g) => g.key === 'late' || g.key === 'today').reduce((n, g) => n + g.jobs.length, 0)

  // The worm bird comes when a tick of mine was the last job for today. Looked
  // at after the list has changed, so the last two ticked in one go count too,
  // and before the next tick can come in (hence the layout effect).
  const ticked = useRef(false)
  useLayoutEffect(() => {
    if (ticked.current && dueNow === 0) setCelebrate(true)
    ticked.current = false
  }, [list.items, dueNow])

  const flipMine = (on: boolean) => {
    setMine(on)
    writeLocal(MINE_KEY, on ? '1' : null)
  }

  const tick = (job: ListItem, group: GroupKey) => {
    const { change, undo, repeats } = tickChange(job, today, people, me)
    list.change(job.id, change)
    const undoIt = { action: { label: 'Undo', onClick: () => list.change(job.id, undo) } }
    if (repeats && change.due_on) {
      const next = change.assigned_to && change.assigned_to !== job.assigned_to ? byId.get(change.assigned_to) : undefined
      const turn = next ? ` ${next.id === me ? 'Your' : `${next.display_name}'s`} turn next.` : ''
      toast(`${seeYou(change.due_on, today)}.${turn}`, undoIt)
    } else {
      toast(`${job.name}: done`, undoIt)
    }
    ticked.current = group === 'today' || group === 'late'
  }

  const untick = (job: ListItem) => list.change(job.id, { got: 0 })

  const remove = (job: ListItem) => {
    list.remove(job.id)
    toast(`${job.name} removed`, { action: { label: 'Undo', onClick: () => list.restore([job]) } })
  }

  const editingJob = list.items.find((j) => j.id === editing) ?? null
  const nothingAtAll = list.loaded && open.length === 0 && !done

  return (
    <main className="screen todos">
      <header className="todos__head">
        <h1 className="screen__title">To-dos</h1>
        <p className="screen__lead">{list.loaded ? todayBlurb(todayCounts(shown, today)) : 'Fetching the list…'}</p>
      </header>

      <AddJob
        today={today}
        people={people}
        onAdd={(fields) => list.add({ quantity: 1, unit: null, note: null, section: 'other', ...fields })}
      />

      {people.length > 1 && (
        <div className="todo-chips" role="group" aria-label="Show">
          <button type="button" className={`todo-chip squish${!mine ? ' todo-chip--on' : ''}`} aria-pressed={!mine} onClick={() => flipMine(false)}>
            Everything
          </button>
          <button type="button" className={`todo-chip squish${mine ? ' todo-chip--on' : ''}`} aria-pressed={mine} onClick={() => flipMine(true)}>
            <BirdAvatar bird={data.me.avatar} size={22} decorative /> Just mine
          </button>
        </div>
      )}

      {list.waiting > 0 && (
        <p className="todos__offline" role="status">
          Saved on this phone. It'll send when there's signal.
        </p>
      )}

      {nothingAtAll ? (
        <Hammock />
      ) : (
        <>
          {open.map((group) => (
            <section key={group.key} className={`todos__group todos__group--${group.key}`} aria-label={group.title}>
              <h2 className="panel__label">{group.title}</h2>
              <ul className="todos__rows">
                {group.jobs.map((job) => (
                  <JobRow
                    key={job.id}
                    job={job}
                    group={group.key}
                    today={today}
                    byId={byId}
                    me={me}
                    onTick={() => tick(job, group.key)}
                    onEdit={() => setEditing(job.id)}
                  />
                ))}
              </ul>
            </section>
          ))}
          {done && (
            <section className="todos__group todos__group--done" aria-label={done.title}>
              <button type="button" className="todos__fold" aria-expanded={showDone} onClick={() => setShowDone((s) => !s)}>
                <span className="panel__label">
                  {done.title} ({done.jobs.length})
                </span>
                <span className={`todos__fold-arrow${showDone ? ' todos__fold-arrow--open' : ''}`} aria-hidden="true">
                  ›
                </span>
              </button>
              {showDone && (
                <ul className="todos__rows">
                  {done.jobs.map((job) => (
                    <JobRow
                      key={job.id}
                      job={job}
                      group="done"
                      today={today}
                      byId={byId}
                      me={me}
                      onTick={() => untick(job)}
                      onEdit={() => setEditing(job.id)}
                    />
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}

      {editingJob && (
        <JobSheet
          job={editingJob}
          today={today}
          people={people}
          me={me}
          onSave={(patch) => list.change(editingJob.id, patch)}
          onRemove={() => remove(editingJob)}
          onClose={() => setEditing(null)}
        />
      )}
      {celebrate && <WormBird onDone={() => setCelebrate(false)} />}
    </main>
  )
}

// ---------------------------------------------------------------------------
// The add box
// ---------------------------------------------------------------------------

function AddJob({
  today,
  people,
  onAdd,
}: {
  today: Day
  people: Profile[]
  onAdd: (fields: ReturnType<typeof jobFields> & { name: string }) => void
}) {
  const [text, setText] = useState('')
  const [ignore, setIgnore] = useState<Found[]>([])
  // A day or person tapped below the box wins over one read from the words.
  // undefined = not tapped; null = tapped off (no day, or either of us).
  const [pickedDay, setPickedDay] = useState<Day | null | undefined>(undefined)
  const [pickedWho, setPickedWho] = useState<string | null | undefined>(undefined)
  const input = useRef<HTMLInputElement>(null)

  const read = text.trim() ? readJob(text, today, people, ignore) : null
  const due = pickedDay !== undefined ? pickedDay : (read?.due_on ?? null)
  const who = pickedWho !== undefined ? pickedWho : (read?.assigned_to ?? null)

  const reset = () => {
    setText('')
    setIgnore([])
    setPickedDay(undefined)
    setPickedWho(undefined)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!read) return
    onAdd({ name: read.name, ...jobFields(read), due_on: due, assigned_to: who })
    reset()
    input.current?.focus()
  }

  // Tapping the chosen day again clears it. A day read from the words goes
  // back into the name instead of being lost.
  const chooseDay = (day: Day | null) => {
    if (day !== null && day === due) day = null
    if (day === null && read?.words.due && pickedDay === undefined) setIgnore((list) => [...list, 'due'])
    setPickedDay(day)
  }

  const chooseWho = (id: string | null) => {
    if (id === null && read?.words.who && pickedWho === undefined) setIgnore((list) => [...list, 'who'])
    setPickedWho(id)
  }

  const tomorrow = addDays(today, 1)
  const otherDay = due !== null && due !== today && due !== tomorrow

  return (
    <form className="todos__add" onSubmit={submit}>
      <div className="todos__add-box">
        <label className="visually-hidden" htmlFor="todo-add">
          Add a job
        </label>
        <input
          id="todo-add"
          ref={input}
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            if (!e.target.value.trim()) reset()
          }}
          placeholder="Add a job, like Fix the tap"
          autoComplete="off"
          enterKeyHint="done"
          maxLength={120}
        />
        <button type="submit" className="todos__add-button squish" aria-label="Add" disabled={!read}>
          <PlusIcon />
        </button>
      </div>

      {read && (
        <div className="todos__choose pop-in">
          <div className="todos__choose-row" role="group" aria-label="When">
            <Pick on={due === today} onClick={() => chooseDay(today)}>
              Today
            </Pick>
            <Pick on={due === tomorrow} onClick={() => chooseDay(tomorrow)}>
              Tomorrow
            </Pick>
            <label className={`todo-pick todo-pick--date squish${otherDay ? ' todo-pick--on' : ''}`}>
              <CalendarIcon />
              {otherDay && due ? dayLabel(due, today) : <span className="visually-hidden">Pick a day</span>}
              <input
                type="date"
                aria-label={otherDay && due ? `Due ${dayLabel(due, today)}. Pick another day` : 'Pick a day'}
                min={today}
                value={due ?? ''}
                onChange={(e) => (e.target.value ? setPickedDay(e.target.value) : chooseDay(null))}
              />
            </label>
          </div>

          {people.length > 1 && (
            <div className="todos__choose-row" role="group" aria-label="Who">
              <Pick on={who === null} label="Either of us" onClick={() => chooseWho(null)}>
                <span className="todo-row__pair" aria-hidden="true">
                  {people.slice(0, 2).map((p) => (
                    <BirdAvatar key={p.id} bird={p.avatar} size={22} decorative />
                  ))}
                </span>
                Either
              </Pick>
              {people.map((p) => (
                <Pick key={p.id} on={who === p.id} label={p.display_name} onClick={() => chooseWho(p.id)}>
                  <BirdAvatar bird={p.avatar} size={22} decorative />
                  {p.display_name}
                </Pick>
              ))}
            </div>
          )}

          {read.repeat && (
            <div className="todos__choose-row">
              <Piece label={repeatLabel(read.repeat.every, read.repeat.unit)} onDrop={() => setIgnore((list) => [...list, 'repeat'])}>
                <RepeatIcon /> {repeatLabel(read.repeat.every, read.repeat.unit)}
              </Piece>
            </div>
          )}
        </div>
      )}
    </form>
  )
}

function Pick({ on, label, onClick, children }: { on: boolean; label?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={`todo-pick squish${on ? ' todo-pick--on' : ''}`} aria-pressed={on} aria-label={label} onClick={onClick}>
      {children}
    </button>
  )
}

function Piece({ label, onDrop, children }: { label: string; onDrop: () => void; children: ReactNode }) {
  return (
    <button type="button" className="todo-chip todo-chip--read squish pop-in" aria-label={`${label}. Tap to remove`} onClick={onDrop}>
      {children}
      <span className="todo-chip__x" aria-hidden="true">
        ×
      </span>
    </button>
  )
}

// ---------------------------------------------------------------------------
// A job on the list
// ---------------------------------------------------------------------------

function JobRow({
  job,
  group,
  today,
  byId,
  me,
  onTick,
  onEdit,
}: {
  job: ListItem
  group: GroupKey
  today: Day
  byId: Map<string, Profile>
  me: string
  onTick: () => void
  onEdit: () => void
}) {
  const [bursts, setBursts] = useState(0)
  const [closing, setClosing] = useState(false)
  const isDone = group === 'done'
  const repeats = job.repeat_every !== null && job.repeat_unit !== null

  const press = () => {
    if (isDone) return onTick()
    setBursts((n) => n + 1)
    // Let the burst play before the job moves away.
    setClosing(true)
    window.setTimeout(() => {
      onTick()
      setClosing(false)
    }, 320)
  }

  const showDay = job.due_on && group !== 'today' && group !== 'tomorrow' && group !== 'done'
  const who = job.assigned_to ? byId.get(job.assigned_to) : undefined
  const doneBy = job.done_by ? byId.get(job.done_by) : undefined
  const checked = isDone || closing

  return (
    <li className={`todo-row${group === 'late' ? ' todo-row--late' : ''}${checked ? ' todo-row--done' : ''}`}>
      <button
        type="button"
        className="todo-row__tick"
        aria-label={isDone ? `Not done: ${job.name}` : `Tick ${job.name}`}
        aria-pressed={checked}
        onClick={press}
        disabled={closing}
      >
        <span className="todo-row__circle">{checked && <CheckIcon />}</span>
        {bursts > 0 && <TickBurst key={bursts} />}
      </button>
      <button type="button" className="todo-row__body" aria-label={`Edit ${job.name}`} onClick={onEdit}>
        <span className="todo-row__name">{job.name}</span>
        {(showDay || repeats || job.note || (isDone && doneBy)) && (
          <span className="todo-row__meta">
            {showDay && job.due_on && <span>{dayLabel(job.due_on, today)}</span>}
            {repeats && job.repeat_every && job.repeat_unit && (
              <span className="todo-row__repeat">
                <RepeatIcon /> {repeatLabel(job.repeat_every, job.repeat_unit)}
                {job.take_turns && ', taking turns'}
              </span>
            )}
            {isDone && doneBy && <span>Done by {doneBy.id === me ? 'you' : doneBy.display_name}</span>}
            {job.note && <span className="todo-row__note">{job.note}</span>}
          </span>
        )}
      </button>
      <Who who={isDone ? doneBy : who} either={!isDone && !who} byId={byId} />
    </li>
  )
}

/** One bird for whoever it's for, or both of ours for either of us. */
function Who({ who, either, byId }: { who: Profile | undefined; either: boolean; byId: Map<string, Profile> }) {
  if (who) return <BirdAvatar key={who.id} bird={who.avatar} size={28} className="todo-row__who hop" decorative />
  if (!either) return null
  const both = [...byId.values()].filter((p) => !p.disabled).slice(0, 2)
  if (both.length < 2) return null
  return (
    <span className="todo-row__pair" aria-hidden="true">
      {both.map((p) => (
        <BirdAvatar key={p.id} bird={p.avatar} size={22} decorative />
      ))}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Playful bits
// ---------------------------------------------------------------------------

const WORM_MS = 2400

/** Everything for today is ticked: a bird flies across with a worm. */
function WormBird({ onDone }: { onDone: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onDone, WORM_MS)
    return () => window.clearTimeout(timer)
  }, [onDone])
  return (
    <div className="worm-bird" role="status" onClick={onDone}>
      <svg className="worm-bird__art" width="96" height="72" viewBox="0 0 96 72" aria-hidden="true">
        <g className="worm-bird__wing">
          <path d="M40 30c-6-14-2-24 8-26 2 10 0 18-8 26Z" fill="#C99561" />
        </g>
        <path d="M18 38 L6 32 L10 42 Z" fill="#8A5A2B" />
        <ellipse cx="38" cy="40" rx="22" ry="15" fill="#A97142" />
        <ellipse cx="34" cy="44" rx="11" ry="7" fill="#C99561" />
        <circle cx="58" cy="30" r="11" fill="#A97142" />
        <circle cx="61" cy="28" r="2.2" fill="#23302A" />
        <path d="M68 30 L80 33 L68 36 Z" fill="#E8A23B" />
        <path d="M78 33c4 2 6 8 3 12s-1 9 3 11" fill="none" stroke="#E58FA0" strokeWidth="4" strokeLinecap="round" />
      </svg>
      <span className="worm-bird__words pop-in">All done for today!</span>
    </div>
  )
}

/** Nothing on the list at all: a bird naps in a hammock. */
function Hammock() {
  return (
    <div className="todos__empty rise">
      <svg width="150" height="90" viewBox="0 0 150 90" aria-hidden="true">
        <path d="M14 10c3 30 2 60-2 76M136 10c-3 30-2 60 2 76" stroke="#8A5A2B" strokeWidth="5" strokeLinecap="round" fill="none" />
        <path d="M14 26c-6-6-4-14 4-16M136 26c6-6 4-14-4-16" stroke="#8FB996" strokeWidth="4" strokeLinecap="round" fill="none" />
        <g className="todos__hammock">
          <path d="M16 30c20 34 98 34 118 0" fill="none" stroke="#C9A46A" strokeWidth="3" />
          <path d="M18 32c22 30 92 30 114 0c-18 22-96 22-114 0Z" fill="#F6E8BD" stroke="#C9A46A" strokeWidth="2.5" />
          <ellipse cx="72" cy="44" rx="18" ry="11" fill="#A97142" />
          <circle cx="90" cy="38" r="8" fill="#A97142" />
          <path d="M86 37c1.5 1.2 3.5 1.2 5 0" stroke="#23302A" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          <path d="M97 38 L104 40 L97 42 Z" fill="#E8A23B" />
        </g>
        <text className="todos__zzz" x="104" y="24" fill="#56645B" fontSize="13" fontWeight="800">
          z z
        </text>
      </svg>
      <strong>Nothing to do</strong>
      <span>Put your feet up. Add a job above when one comes up.</span>
    </div>
  )
}

function PlusIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7.5" />
    </svg>
  )
}

function CalendarIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
      <rect x="4" y="5" width="16" height="15" rx="4" />
      <path d="M4 10h16M9 3v4M15 3v4" />
    </svg>
  )
}

function RepeatIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12a7 7 0 0 1 12-5l2 2M20 12a7 7 0 0 1-12 5l-2-2" />
      <path d="M18 4v5h-5M6 20v-5h5" />
    </svg>
  )
}
