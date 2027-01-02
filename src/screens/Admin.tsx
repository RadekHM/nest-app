import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { BirdAvatar } from '../components/birds'
import { ConfirmButton } from '../components/ConfirmButton'
import type { DeviceRow, Profile } from '../lib/api'
import { useReady } from '../lib/nest-context'
import type { Route } from '../lib/route'
import { lastSeen } from '../lib/time'
import { useToast } from '../lib/toast-context'
import { GamesAdmin } from '../modules/games/GamesAdmin'
import { MODULES } from '../modules/registry'
import { RoomAdmin } from '../room/RoomAdmin'
import { SaveText } from './Us'
import './Admin.css'

/** Running the household: modules, people and devices. Admin only. */
export function Admin({ go }: { go: (to: Route) => void }) {
  const { data } = useReady()

  if (data.me.role !== 'admin') {
    return (
      <main className="screen rise">
        <h1 className="screen__title">Admins only</h1>
        <p className="screen__lead">Only {data.members.find((m) => m.role === 'admin')?.display_name} can change these.</p>
      </main>
    )
  }

  return (
    <main className="screen rise">
      <div className="admin-head">
        <button type="button" className="admin-back squish" onClick={() => go({ name: 'us' })} aria-label="Back to Us">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <div>
          <h1 className="screen__title">Run the nest</h1>
          <p className="screen__lead">Only you see this page.</p>
        </div>
      </div>
      <HouseholdName />
      <Modules />
      {data.modules.some((m) => m.module_key === 'games') && <GamesAdmin />}
      <RoomAdmin />
      <People />
      <Devices />
    </main>
  )
}

function HouseholdName() {
  const { data, api, refresh } = useReady()
  const toast = useToast()
  return (
    <SaveText
      label="Your nest's name"
      initial={data.household.name}
      max={40}
      onSave={async (name) => {
        await api.renameHousehold(data.household.id, name)
        await refresh().catch(() => undefined)
        toast('Nest name saved')
      }}
    />
  )
}

function Modules() {
  const { data, setModule } = useReady()
  const toast = useToast()
  const on = (key: string) => data.modules.some((m) => m.module_key === key && m.enabled)

  const flip = (key: string, name: string) => {
    const next = !on(key)
    setModule(key, next).then(
      () => toast(next ? `${name} is on for everyone` : `${name} is off for now`),
      () => toast("That didn't save. Try again in a moment."),
    )
  }

  return (
    <section className="panel" aria-labelledby="admin-modules">
      <h2 className="panel__label" id="admin-modules">
        What's switched on
      </h2>
      <ul className="admin-list">
        {MODULES.filter((m) => data.modules.some((s) => s.module_key === m.key)).map((m) => (
          <li key={m.key} className="admin-row">
            <span className="admin-row__icon" style={{ background: m.tint, color: m.ink }}>
              {m.icon}
            </span>
            <span className="admin-row__text">
              <strong>{m.name}</strong>
              <span>{m.blurb}</span>
            </span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={on(m.key)}
              aria-label={m.name}
              onClick={() => flip(m.key, m.name)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

function People() {
  const { data, api, refresh } = useReady()
  const toast = useToast()
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  /** Runs an admin action, then reloads the household. Returns success. */
  const run = async (body: Parameters<typeof api.admin>[0], done: string): Promise<boolean> => {
    const error = await api.admin(body)
    if (error) {
      toast(friendly(error))
      return false
    }
    await refresh().catch(() => undefined)
    toast(done)
    return true
  }

  return (
    <section className="panel" aria-labelledby="admin-people">
      <h2 className="panel__label" id="admin-people">
        People
      </h2>
      <ul className="admin-list">
        {data.members.map((p) => (
          <li key={p.id} className="admin-person">
            <button
              type="button"
              className="admin-person__head"
              aria-expanded={open === p.id}
              onClick={() => setOpen(open === p.id ? null : p.id)}
            >
              <BirdAvatar bird={p.avatar} size={44} decorative className={p.disabled ? 'admin-faded' : undefined} />
              <span className="admin-row__text">
                <strong>
                  {p.display_name}
                  {p.id === data.me.id && ' (you)'}
                </strong>
                <span>@{p.username}</span>
              </span>
              {p.role === 'admin' && <span className="us-badge">Admin</span>}
              {p.disabled && <span className="admin-off">Switched off</span>}
              <Chevron open={open === p.id} />
            </button>
            {open === p.id && <PersonActions person={p} isMe={p.id === data.me.id} run={run} />}
          </li>
        ))}
      </ul>
      {adding ? (
        <AddPerson
          taken={data.members.map((m) => m.username)}
          onCancel={() => setAdding(false)}
          onAdd={async (username, display_name, password) => {
            const ok = await run(
              { action: 'create_user', username, display_name, password },
              `${display_name} can log in now as "${username}"`,
            )
            if (ok) setAdding(false)
            return ok
          }}
        />
      ) : (
        <button type="button" className="button squish" onClick={() => setAdding(true)}>
          Add someone
        </button>
      )}
    </section>
  )
}

function PersonActions({
  person,
  isMe,
  run,
}: {
  person: Profile
  isMe: boolean
  run: (body: Parameters<ReturnType<typeof useReady>['api']['admin']>[0], done: string) => Promise<boolean>
}) {
  const [name, setName] = useState(person.display_name)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const nameChanged = name.trim() && name.trim() !== person.display_name

  const act = async (fn: () => Promise<boolean>) => {
    setBusy(true)
    const ok = await fn()
    setBusy(false)
    return ok
  }

  const rename = (e: FormEvent) => {
    e.preventDefault()
    if (!nameChanged || busy) return
    void act(() => run({ action: 'rename_user', user_id: person.id, display_name: name.trim() }, 'Name saved'))
  }

  const newPassword = async (e: FormEvent) => {
    e.preventDefault()
    if (password.length < 8 || busy) return
    const ok = await act(() =>
      run(
        { action: 'set_password', user_id: person.id, password },
        `New password set. Tell ${person.display_name} in person.`,
      ),
    )
    if (ok) setPassword('')
  }

  return (
    <div className="admin-actions pop-in">
      {!isMe && (
        <form onSubmit={rename} className="field">
          <span>Name</span>
          <span className="us-inline">
            <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} aria-label={`Name for ${person.display_name}`} />
            {nameChanged && (
              <button className="button" type="submit" disabled={busy}>
                Save
              </button>
            )}
          </span>
        </form>
      )}
      <form onSubmit={newPassword} className="field">
        <span>New password</span>
        <span className="us-inline">
          <input
            type="text"
            autoComplete="off"
            value={password}
            placeholder="At least 8 characters"
            onChange={(e) => setPassword(e.target.value)}
            aria-label={`New password for ${person.display_name}`}
          />
          {password.length >= 8 && (
            <button className="button" type="submit" disabled={busy}>
              Set
            </button>
          )}
        </span>
      </form>
      {!isMe &&
        (person.disabled ? (
          <button
            type="button"
            className="button button--soft squish"
            disabled={busy}
            onClick={() =>
              void act(() =>
                run({ action: 'set_disabled', user_id: person.id, disabled: false }, `${person.display_name} can log in again`),
              )
            }
          >
            Switch {person.display_name} back on
          </button>
        ) : (
          <ConfirmButton
            disabled={busy}
            confirm={`Tap again: log ${person.display_name} out and block logins`}
            onConfirm={() =>
              void act(() =>
                run(
                  { action: 'set_disabled', user_id: person.id, disabled: true },
                  `${person.display_name} is switched off`,
                ),
              )
            }
          >
            Switch {person.display_name} off
          </ConfirmButton>
        ))}
    </div>
  )
}

function AddPerson({
  taken,
  onAdd,
  onCancel,
}: {
  taken: string[]
  onAdd: (username: string, displayName: string, password: string) => Promise<boolean>
  onCancel: () => void
}) {
  const [displayName, setDisplayName] = useState('')
  const [username, setUsername] = useState('')
  const [touched, setTouched] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)

  // Suggest a username from the name until it's edited by hand.
  const suggested = displayName.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 24)
  const user = touched ? username : suggested
  const problem = !/^[a-z0-9_]{2,24}$/.test(user)
    ? user
      ? 'Usernames use 2 to 24 lowercase letters, numbers or _.'
      : null
    : taken.includes(user)
      ? 'That username is taken.'
      : null
  const ready = displayName.trim() && user && !problem && password.length >= 8

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    await onAdd(user, displayName.trim(), password)
    setBusy(false)
  }

  return (
    <form className="admin-add pop-in" onSubmit={submit}>
      <label className="field">
        <span>Their name</span>
        <input value={displayName} maxLength={40} onChange={(e) => setDisplayName(e.target.value)} autoFocus />
      </label>
      <label className="field">
        <span>Username</span>
        <input
          value={user}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={24}
          onChange={(e) => {
            setTouched(true)
            setUsername(e.target.value.toLowerCase())
          }}
        />
      </label>
      <label className="field">
        <span>Password</span>
        <input
          type="text"
          autoComplete="off"
          value={password}
          placeholder="At least 8 characters"
          onChange={(e) => setPassword(e.target.value)}
        />
      </label>
      {problem && (
        <p className="us-oops" role="alert">
          {problem}
        </p>
      )}
      <p className="admin-note">They log in with the username and password. They can change the password later in Us.</p>
      <div className="us-actions">
        <button type="button" className="button button--quiet" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button squish" disabled={!ready || busy}>
          {busy ? 'Adding…' : 'Add to the nest'}
        </button>
      </div>
    </form>
  )
}

function Devices() {
  const { data, api } = useReady()
  const toast = useToast()
  const [devices, setDevices] = useState<DeviceRow[] | null>(null)
  const [failed, setFailed] = useState(false)

  const load = useCallback(() => {
    api.listDevices().then(
      (rows) => {
        setDevices(rows)
        setFailed(false)
      },
      () => setFailed(true),
    )
  }, [api])

  useEffect(load, [load])

  const logOut = (row: DeviceRow) =>
    api.endSession(row.session_id).then(
      () => {
        toast(`${row.name ?? 'That device'} is logged out`)
        load()
      },
      () => toast("That didn't work. Try again in a moment."),
    )

  const logOutEverywhere = (p: Profile) =>
    api.endUserSessions(p.id).then(
      () => {
        toast(`${p.display_name} is logged out everywhere`)
        load()
      },
      () => toast("That didn't work. Try again in a moment."),
    )

  return (
    <section className="panel" aria-labelledby="admin-devices">
      <h2 className="panel__label" id="admin-devices">
        Logged-in devices
      </h2>
      {failed && <p className="us-oops">Couldn't load the devices. Check the connection.</p>}
      {devices === null && !failed && <p className="screen__lead">Looking…</p>}
      {devices &&
        data.members.map((p) => {
          const mine = devices.filter((d) => d.user_id === p.id)
          return (
            <div key={p.id} className="admin-devices">
              <div className="admin-devices__who">
                <BirdAvatar bird={p.avatar} size={28} decorative />
                <strong>{p.display_name}</strong>
                <span className="admin-devices__count">
                  {mine.length === 0 ? 'not logged in' : mine.length === 1 ? '1 device' : `${mine.length} devices`}
                </span>
              </div>
              <ul className="admin-list">
                {mine.map((d) => (
                  <li key={d.session_id} className="admin-device">
                    <span className="admin-row__text">
                      <strong>{d.name ?? 'Unnamed device'}</strong>
                      <span>{d.is_current ? 'This phone' : `Last used ${lastSeen(d.last_seen_at)}`}</span>
                    </span>
                    {!d.is_current && (
                      <ConfirmButton className="button button--quiet" confirm="Sure?" onConfirm={() => void logOut(d)}>
                        Log out
                      </ConfirmButton>
                    )}
                  </li>
                ))}
              </ul>
              {p.id !== data.me.id && mine.length > 1 && (
                <ConfirmButton
                  className="button button--soft"
                  confirm="Tap again to confirm"
                  onConfirm={() => void logOutEverywhere(p)}
                >
                  Log {p.display_name} out everywhere
                </ConfirmButton>
              )}
            </div>
          )
        })}
    </section>
  )
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className="admin-chevron"
      style={{ transform: open ? 'rotate(90deg)' : undefined }}
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m9 18 6-6-6-6" />
    </svg>
  )
}

/** Supabase's messages, in plainer words. */
function friendly(error: string): string {
  if (/already (been )?registered/i.test(error)) return 'That username is taken.'
  if (/password/i.test(error) && /weak|short|least/i.test(error)) return 'That password is too weak. Try a longer one.'
  if (/only the admin/i.test(error)) return 'Only the admin can do that.'
  return `That didn't work: ${error}`
}
