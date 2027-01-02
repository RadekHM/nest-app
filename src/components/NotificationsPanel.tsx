import { useEffect, useState } from 'react'
import { enabledModules } from '../lib/modules'
import { useReady } from '../lib/nest-context'
import {
  currentSubscription,
  deviceOf,
  pushOwner,
  pushPermission,
  pushSupport,
  setPushOwner,
  subscribe,
  unblockHelp,
  DEFAULT_NOTIFY_HOURS,
  type NotifyHours,
  type NotifyLevel,
} from '../lib/push'
import { useToast } from '../lib/toast-context'
import type { NotificationKind } from '../modules/registry'
import './NotificationsPanel.css'

type DeviceState = 'checking' | 'off' | 'on'

const CHOICE_NAMES: Record<NotifyLevel, string> = { on: 'On', off: 'Off' }
const CHOICES: NotifyLevel[] = ['on', 'off']

/** What a kind is set to: your choice, or on. */
function kindLevel(kind: NotificationKind, prefs: Record<string, NotifyLevel>): NotifyLevel {
  return prefs[kind.kind] === 'off' ? 'off' : 'on'
}

const HOURS = Array.from({ length: 24 }, (_, h) => h)
const hourName = (h: number) => `${String(h).padStart(2, '0')}:00`

/** "From 10:00 to midnight", in words for the line under the pickers. */
function hoursText({ starts, ends }: NotifyHours): string {
  if (starts === ends) return 'Nest can notify you at any time of day.'
  const end = ends === 0 ? 'midnight' : hourName(ends)
  return `Nest notifies you from ${hourName(starts)} to ${end}. Outside that it stays quiet, then sends one push with what you missed when your time starts.`
}

/**
 * Us → Notifications: turn them on for this device, send a test, and choose
 * which modules may tap you on the shoulder. Nest never asks on its own: the
 * browser's question only appears after a tap here.
 */
export function NotificationsPanel() {
  const { data, api } = useReady()
  const toast = useToast()
  const support = pushSupport()
  const [permission, setPermission] = useState(() => (support === 'ok' ? pushPermission() : 'default'))
  const [device, setDevice] = useState<DeviceState>(support === 'ok' ? 'checking' : 'off')
  const [busy, setBusy] = useState(false)
  const [prefs, setPrefs] = useState<Record<string, NotifyLevel>>({})
  const [openModule, setOpenModule] = useState<string | null>(null)
  const [hours, setHours] = useState<NotifyHours>(DEFAULT_NOTIFY_HOURS)
  const modules = enabledModules(data.modules)
  const meId = data.me.id

  useEffect(() => {
    if (support !== 'ok') return
    let live = true
    currentSubscription()
      .then((sub) => live && setDevice(sub && pushOwner() === meId ? 'on' : 'off'))
      .catch(() => live && setDevice('off'))
    return () => {
      live = false
    }
  }, [support, meId])

  useEffect(() => {
    let live = true
    api
      .notificationPrefs()
      .then((p) => live && setPrefs(p))
      .catch(() => undefined)
    api
      .notificationHours()
      .then((h) => live && setHours(h))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [api])

  const turnOn = async () => {
    setBusy(true)
    try {
      // Ask first, straight from the tap: iPhone only allows the question then.
      const answer = await Notification.requestPermission()
      setPermission(answer)
      if (answer !== 'granted') return
      const key = await api.pushKey()
      if (!key) {
        toast("Notifications aren't set up on the server yet. Try again later.")
        return
      }
      const found = deviceOf(await subscribe(key))
      if (!found) throw new Error('no subscription')
      await api.savePushSubscription(found, navigator.userAgent)
      setPushOwner(meId)
      setDevice('on')
      toast('Notifications are on for this device')
    } catch {
      toast("That didn't work. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  const turnOff = async () => {
    setBusy(true)
    try {
      const sub = await currentSubscription()
      if (sub) {
        await api.removePushSubscription(sub.endpoint)
        await sub.unsubscribe().catch(() => undefined)
      }
      setPushOwner(null)
      setDevice('off')
      toast('Notifications are off for this device')
    } catch {
      toast("That didn't work. Try again in a moment.")
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    setBusy(true)
    try {
      const sub = await currentSubscription()
      const problem = sub ? await api.sendTestPush(sub.endpoint) : "This device isn't set up yet."
      toast(problem ?? 'Sent. It should arrive in a few seconds.')
    } finally {
      setBusy(false)
    }
  }

  const chooseKind = (kind: NotificationKind, level: NotifyLevel) => {
    const before = prefs
    setPrefs({ ...prefs, [kind.kind]: level })
    api.setNotificationPref(kind.kind, level).catch(() => {
      setPrefs(before)
      toast("That didn't save. Try again in a moment.")
    })
  }

  const chooseHours = (next: NotifyHours) => {
    const before = hours
    setHours(next)
    api.setNotificationHours(next).catch(() => {
      setHours(before)
      toast("That didn't save. Try again in a moment.")
    })
  }

  const flipModule = (key: string, name: string) => {
    const next: NotifyLevel = prefs[key] === 'off' ? 'on' : 'off'
    const before = prefs
    setPrefs({ ...prefs, [key]: next })
    api.setNotificationPref(key, next).then(
      () => toast(next === 'on' ? `${name} can notify you` : `No more notifications from ${name}`),
      () => {
        setPrefs(before)
        toast("That didn't save. Try again in a moment.")
      },
    )
  }

  return (
    <section className="panel" aria-labelledby="us-notifications">
      <h2 className="panel__label" id="us-notifications">
        Notifications
      </h2>
      <p className="notify-lead">Nest tells you right away, and puts several things of one kind into one push.</p>

      {support === 'needs-install' && (
        <p className="notify-note">
          On iPhone, notifications only work when Nest is on your Home Screen. Tap the Share button, then{' '}
          <b>Add to Home Screen</b>, and open Nest from there.
        </p>
      )}
      {support === 'unsupported' && <p className="notify-note">This browser can't show notifications from Nest.</p>}

      {support === 'ok' && permission === 'denied' && device !== 'on' && (
        <p className="notify-note">Notifications are blocked for Nest on this device. {unblockHelp()}</p>
      )}

      {support === 'ok' && permission !== 'denied' && (
        <div className="notify-row">
          <span className="notify-row__text">
            <strong>This device</strong>
            <span>{device === 'on' ? 'Gets notifications' : 'No notifications'}</span>
          </span>
          {device === 'on' ? (
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked="true"
              aria-label="Notifications on this device"
              disabled={busy}
              onClick={turnOff}
            />
          ) : (
            <button type="button" className="button squish notify-on" disabled={busy || device === 'checking'} onClick={turnOn}>
              Turn on
            </button>
          )}
        </div>
      )}

      {device === 'on' && (
        <button type="button" className="button button--quiet squish" disabled={busy} onClick={test}>
          Send me a test
        </button>
      )}

      <h3 className="notify-sub">Your hours</h3>
      <div className="notify-hours">
        <label className="field">
          From
          <select value={hours.starts} onChange={(e) => chooseHours({ ...hours, starts: Number(e.target.value) })}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {hourName(h)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          To
          <select value={hours.ends} onChange={(e) => chooseHours({ ...hours, ends: Number(e.target.value) })}>
            {HOURS.map((h) => (
              <option key={h} value={h}>
                {h === 0 ? 'Midnight' : hourName(h)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="notify-hours__note">{hoursText(hours)}</p>

      {modules.length > 0 && (
        <>
          <h3 className="notify-sub">From each module</h3>
          <ul className="notify-list">
            {modules.map((m) => {
              const kinds = m.notifications ?? []
              const moduleOn = prefs[m.key] !== 'off'
              const open = openModule === m.key && moduleOn
              const on = kinds.filter((k) => kindLevel(k, prefs) !== 'off').length
              return (
                <li key={m.key} className="notify-module">
                  <div className="notify-row">
                    <span className="notify-row__icon" style={{ background: m.tint, color: m.ink }} aria-hidden="true">
                      {m.icon}
                    </span>
                    <span className="notify-row__text">
                      <strong>{m.name}</strong>
                      <span>
                        {!kinds.length
                          ? 'Nothing to tell you yet'
                          : !moduleOn
                            ? 'Off'
                            : on === kinds.length
                              ? 'All on'
                              : `${on} of ${kinds.length} on`}
                      </span>
                    </span>
                    {kinds.length > 0 && moduleOn && (
                      <button
                        type="button"
                        className="notify-choose squish"
                        aria-expanded={open}
                        aria-controls={`notify-${m.key}`}
                        aria-label={`Choose what ${m.name} tells you`}
                        onClick={() => setOpenModule(open ? null : m.key)}
                      >
                        {open ? 'Done' : 'Choose'}
                      </button>
                    )}
                    <button
                      type="button"
                      role="switch"
                      className="switch"
                      aria-checked={moduleOn}
                      aria-label={`Notifications from ${m.name}`}
                      onClick={() => flipModule(m.key, m.name)}
                    />
                  </div>
                  {open && (
                    <ul id={`notify-${m.key}`} className="notify-kinds">
                      {kinds.map((k) => (
                        <li key={k.kind}>
                          <span>{k.label}</span>
                          <div className="notify-kinds__choices" role="radiogroup" aria-label={k.label}>
                            {CHOICES.map((c) => (
                              <button
                                key={c}
                                type="button"
                                role="radio"
                                aria-checked={kindLevel(k, prefs) === c}
                                className="squish"
                                onClick={() => chooseKind(k, c)}
                              >
                                {CHOICE_NAMES[c]}
                              </button>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              )
            })}
          </ul>
        </>
      )}
    </section>
  )
}
