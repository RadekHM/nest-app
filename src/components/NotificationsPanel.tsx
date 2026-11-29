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
  type NotifyLevel,
} from '../lib/push'
import { useToast } from '../lib/toast-context'
import './NotificationsPanel.css'

type DeviceState = 'checking' | 'off' | 'on'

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
      <p className="notify-lead">Nest bundles updates together and stays quiet at night, so it never buzzes much.</p>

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

      {modules.length > 0 && (
        <>
          <h3 className="notify-sub">From each module</h3>
          <ul className="notify-list">
            {modules.map((m) => (
              <li key={m.key} className="notify-row">
                <span className="notify-row__icon" style={{ background: m.tint, color: m.ink }} aria-hidden="true">
                  {m.icon}
                </span>
                <span className="notify-row__text">
                  <strong>{m.name}</strong>
                  <span>{m.notifications?.map((n) => n.label).join(', ') || 'Nothing to tell you yet'}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  className="switch"
                  aria-checked={prefs[m.key] !== 'off'}
                  aria-label={`Notifications from ${m.name}`}
                  onClick={() => flipModule(m.key, m.name)}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}
