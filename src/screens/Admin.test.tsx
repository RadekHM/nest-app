import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import App from '../App'
import { DIDEM, fakeApi } from '../test/fakeApi'

const openAdmin = async (api: ReturnType<typeof fakeApi>['api']) => {
  window.location.hash = '#/admin'
  render(<App api={api} />)
  await screen.findByRole('heading', { name: 'Run the nest' })
}

const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } })

describe('run the nest', () => {
  test('the admin finds it in Us', async () => {
    render(<App api={fakeApi({ loggedIn: true }).api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Us' }))
    fireEvent.click(await screen.findByRole('button', { name: /Run the nest/ }))
    expect(await screen.findByRole('heading', { name: 'Run the nest' })).toBeInTheDocument()
  })

  test('members never see it', async () => {
    render(<App api={fakeApi({ loggedIn: true, me: { ...DIDEM } }).api} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Us' }))
    await screen.findByRole('radiogroup', { name: 'Your bird' })
    expect(screen.queryByRole('button', { name: /Run the nest/ })).not.toBeInTheDocument()
  })

  test('renaming the nest shows the new name in Us', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    type("Your nest's name", 'Treetop')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Nest name saved')).toBeInTheDocument()
    expect(api.renameHousehold).toHaveBeenCalledWith('hh', 'Treetop')

    fireEvent.click(screen.getByRole('button', { name: 'Back to Us' }))
    expect(await screen.findByRole('heading', { name: 'Treetop' })).toBeInTheDocument()
  })

  test('switching a module on shows it on Home for everyone', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    const toggle = screen.getByRole('switch', { name: 'Groceries' })
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(api.setModule).toHaveBeenCalledWith('hh', 'groceries', true)

    fireEvent.click(screen.getByRole('button', { name: 'Home' }))
    expect(await screen.findByRole('button', { name: 'Groceries' })).toBeInTheDocument()
  })

  test('add someone: the username follows their name', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    fireEvent.click(screen.getByRole('button', { name: 'Add someone' }))
    type('Their name', 'Mormor')
    expect(screen.getByLabelText('Username')).toHaveValue('mormor')
    type('Password', 'short')
    expect(screen.getByRole('button', { name: 'Add to the nest' })).toBeDisabled()
    type('Password', 'long enough')
    fireEvent.click(screen.getByRole('button', { name: 'Add to the nest' }))

    expect(await screen.findByText('Mormor can log in now as "mormor"')).toBeInTheDocument()
    expect(api.admin).toHaveBeenCalledWith({
      action: 'create_user',
      username: 'mormor',
      display_name: 'Mormor',
      password: 'long enough',
    })
    expect(await screen.findByRole('button', { name: /Mormor/ })).toBeInTheDocument()
  })

  test('a taken username is caught before sending', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    fireEvent.click(screen.getByRole('button', { name: 'Add someone' }))
    type('Their name', 'Didem')
    expect(screen.getByRole('alert')).toHaveTextContent('That username is taken.')
  })

  test('rename someone and give them a new password', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    fireEvent.click(screen.getByRole('button', { name: /Didem/ }))
    type('Name for Didem', 'Didi')
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Name saved')).toBeInTheDocument()
    expect(api.admin).toHaveBeenCalledWith({ action: 'rename_user', user_id: 'u-didem', display_name: 'Didi' })

    type('New password for Didi', 'new secret 1')
    fireEvent.click(screen.getByRole('button', { name: 'Set' }))
    expect(await screen.findByText(/New password set/)).toBeInTheDocument()
    expect(api.admin).toHaveBeenCalledWith({ action: 'set_password', user_id: 'u-didem', password: 'new secret 1' })
  })

  test('switching someone off takes two taps, and can be undone', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    fireEvent.click(screen.getByRole('button', { name: /Didem/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Switch Didem off' }))
    expect(api.admin).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: /Tap again/ }))
    expect(await screen.findByText('Switched off')).toBeInTheDocument()
    expect(api.admin).toHaveBeenCalledWith({ action: 'set_disabled', user_id: 'u-didem', disabled: true })

    fireEvent.click(screen.getByRole('button', { name: 'Switch Didem back on' }))
    expect(await screen.findByText('Didem can log in again')).toBeInTheDocument()
  })

  test('you cannot switch yourself off', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    fireEvent.click(screen.getByRole('button', { name: /Radek \(you\)/ }))
    expect(screen.queryByRole('button', { name: /Switch Radek off/ })).not.toBeInTheDocument()
  })

  test('devices: log one out, but not the phone in your hand', async () => {
    const { api } = fakeApi({ loggedIn: true })
    await openAdmin(api)
    const section = screen.getByRole('region', { name: 'Logged-in devices' })
    expect(await within(section).findByText("Didem's phone")).toBeInTheDocument()
    expect(within(section).getByText('This phone')).toBeInTheDocument()
    const buttons = within(section).getAllByRole('button', { name: 'Log out' })
    expect(buttons).toHaveLength(1) // only Didem's, not this phone

    fireEvent.click(buttons[0])
    fireEvent.click(within(section).getByRole('button', { name: 'Sure?' }))
    expect(api.endSession).toHaveBeenCalledWith('session-2')
    await act(async () => {})
    expect(await within(section).findByText('not logged in')).toBeInTheDocument()
  })
})
