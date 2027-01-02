import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import App from '../App'
import { fakeApi, PUSH_KEY } from '../test/fakeApi'

const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/this-phone'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/142.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.2 Mobile/15E148 Safari/604.1'

/** A browser that can do push, with a made-up push service behind it. */
function browserPush({ permission = 'default', answer = 'granted', userAgent = ANDROID } = {}) {
  let sub: { endpoint: string; toJSON: () => unknown; unsubscribe: () => Promise<boolean> } | null = null
  const pushManager = {
    getSubscription: vi.fn(async () => sub),
    subscribe: vi.fn(async (opts: { applicationServerKey: Uint8Array }) => {
      expect(opts.applicationServerKey).toHaveLength(65)
      sub = {
        endpoint: ENDPOINT,
        toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'phone-key', auth: 'phone-secret' } }),
        unsubscribe: vi.fn(async () => {
          sub = null
          return true
        }),
      }
      return sub
    }),
  }
  const notification = {
    permission,
    requestPermission: vi.fn(async () => {
      notification.permission = answer
      return answer
    }),
  }
  vi.stubGlobal('Notification', notification)
  vi.stubGlobal('PushManager', function PushManager() {})
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve({ pushManager }), addEventListener: vi.fn(), removeEventListener: vi.fn() },
  })
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent })
  return { pushManager, notification }
}

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(navigator, 'userAgent')
})

const openUs = async (api: ReturnType<typeof fakeApi>['api']) => {
  render(<App api={api} />)
  fireEvent.click(await screen.findByRole('button', { name: 'Us' }))
  await screen.findByRole('heading', { name: 'Notifications' })
}

describe('notifications in Us', () => {
  test('turn them on for this phone, then send a test', async () => {
    const { notification } = browserPush()
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    expect(notification.requestPermission).not.toHaveBeenCalled() // never asked by itself

    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    expect(await screen.findByText('Notifications are on for this device')).toBeInTheDocument()
    expect(notification.requestPermission).toHaveBeenCalledOnce()
    expect(api.savePushSubscription).toHaveBeenCalledWith(
      { endpoint: ENDPOINT, p256dh: 'phone-key', auth: 'phone-secret' },
      ANDROID,
    )
    expect(screen.getByRole('switch', { name: 'Notifications on this device' })).toHaveAttribute('aria-checked', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Send me a test' }))
    expect(await screen.findByText('Sent. It should arrive in a few seconds.')).toBeInTheDocument()
    expect(api.sendTestPush).toHaveBeenCalledWith(ENDPOINT)
  })

  test('turn them off again', async () => {
    const { pushManager } = browserPush()
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    fireEvent.click(await screen.findByRole('switch', { name: 'Notifications on this device' }))
    expect(await screen.findByText('Notifications are off for this device')).toBeInTheDocument()
    expect(api.removePushSubscription).toHaveBeenCalledWith(ENDPOINT)
    expect(await pushManager.getSubscription()).toBeNull()
    expect(screen.getByRole('button', { name: 'Turn on' })).toBeInTheDocument()
  })

  test('saying no shows how to allow them later', async () => {
    browserPush({ answer: 'denied' })
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    expect(await screen.findByText(/Notifications are blocked for Nest on this device/)).toBeInTheDocument()
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })

  test('says so when the server has no push key yet', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true, pushKey: null })
    await openUs(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    expect(await screen.findByText(/aren't set up on the server yet/)).toBeInTheDocument()
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })

  test('on an iPhone in Safari, explains the Home Screen first', async () => {
    browserPush({ userAgent: IPHONE })
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    expect(screen.getByText(/only work when Nest is on your Home Screen/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Turn on' })).not.toBeInTheDocument()
  })

  test('each module has its own switch', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true, enabled: ['groceries', 'todos'], prefs: { todos: 'off' } })
    await openUs(api)
    const groceries = await screen.findByRole('switch', { name: 'Notifications from Groceries' })
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Notifications from To-dos' })).toHaveAttribute('aria-checked', 'false'),
    )
    expect(groceries).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(groceries)
    expect(groceries).toHaveAttribute('aria-checked', 'false')
    expect(api.setNotificationPref).toHaveBeenCalledWith('groceries', 'off')
    expect(await screen.findByText('No more notifications from Groceries')).toBeInTheDocument()
  })

  test('a module folds open to turn each kind on or off', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true, enabled: ['todos'], prefs: { 'todos.finished': 'off' } })
    await openUs(api)
    await waitFor(() => expect(screen.getByText('4 of 5 on')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: 'Choose what To-dos tells you' }))

    const forYou = screen.getByRole('radiogroup', { name: 'A job for you' })
    expect(within(forYou).getByRole('radio', { name: 'On' })).toHaveAttribute('aria-checked', 'true')
    const done = screen.getByRole('radiogroup', { name: 'A job you added is done' })
    expect(within(done).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')
    expect(screen.queryByRole('radio', { name: 'Evening' })).not.toBeInTheDocument()

    fireEvent.click(within(forYou).getByRole('radio', { name: 'Off' }))
    expect(within(forYou).getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true')
    expect(api.setNotificationPref).toHaveBeenCalledWith('todos.assigned', 'off')
  })

  test('you pick your own hours', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true, enabled: ['todos'], hours: { starts: 8, ends: 22 } })
    await openUs(api)
    const from = await screen.findByRole('combobox', { name: 'From' })
    await waitFor(() => expect(from).toHaveValue('8'))
    expect(screen.getByText(/from 08:00 to 22:00/)).toBeInTheDocument()

    fireEvent.change(screen.getByRole('combobox', { name: 'To' }), { target: { value: '0' } })
    expect(api.setNotificationHours).toHaveBeenCalledWith({ starts: 8, ends: 0 })
    expect(screen.getByText(/from 08:00 to midnight/)).toBeInTheDocument()

    fireEvent.change(from, { target: { value: '0' } })
    expect(screen.getByText('Nest can notify you at any time of day.')).toBeInTheDocument()
  })

  test('a switched-off module hides its choices', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true, enabled: ['todos'], prefs: { todos: 'off' } })
    await openUs(api)
    await waitFor(() =>
      expect(screen.getByRole('switch', { name: 'Notifications from To-dos' })).toHaveAttribute('aria-checked', 'false'),
    )
    expect(screen.queryByRole('button', { name: 'Choose what To-dos tells you' })).not.toBeInTheDocument()
  })

  test('Nest tells the queue it is open, so it does not push what you can see', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    await waitFor(() => expect(api.nestIsOpen).toHaveBeenCalled())
  })

  test('the push key reaches the browser as 65 bytes', async () => {
    const { pushManager } = browserPush()
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    await screen.findByText('Notifications are on for this device')
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }))
    expect(PUSH_KEY).toHaveLength(87)
  })

  test('logging out stops this phone getting your notifications', async () => {
    browserPush()
    const { api } = fakeApi({ loggedIn: true })
    await openUs(api)
    fireEvent.click(await screen.findByRole('button', { name: 'Turn on' }))
    await screen.findByText('Notifications are on for this device')
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /Log out/ }))
    })
    await waitFor(() => expect(api.removePushSubscription).toHaveBeenCalledWith(ENDPOINT))
  })

  test('opening Nest re-saves a phone you turned on before', async () => {
    browserPush({ permission: 'granted' })
    const { api } = fakeApi({ loggedIn: true })
    window.localStorage.setItem('nest.push.owner', 'u-radek')
    render(<App api={api} />)
    await waitFor(() => expect(api.savePushSubscription).toHaveBeenCalled())
    expect(api.pushKey).toHaveBeenCalled() // the browser had no subscription, so it subscribed again
  })

  test("...but not someone else's", async () => {
    browserPush({ permission: 'granted' })
    const { api } = fakeApi({ loggedIn: true })
    window.localStorage.setItem('nest.push.owner', 'u-didem')
    render(<App api={api} />)
    await screen.findByRole('button', { name: 'Us' })
    await new Promise((r) => setTimeout(r, 20))
    expect(api.savePushSubscription).not.toHaveBeenCalled()
  })
})
