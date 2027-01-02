import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import App from '../../App'
import type { ListItem } from '../../lib/live-list'
import { addDays, dayOf } from '../../lib/todos'
import { fakeApi, itemRow } from '../../test/fakeApi'

const today = dayOf()
const day = (n: number) => addDays(today, n)
const job = (name: string, extra: Partial<ListItem> = {}) => itemRow(name, extra)

function open(items: ListItem[] = [job('Fix the tap', { due_on: today }), job('Paint the shed')], hash = '#/m/todos') {
  window.location.hash = hash
  const fake = fakeApi({ loggedIn: true, enabled: ['todos'], items })
  render(<App api={fake.api} />)
  return fake
}

const addBox = () => screen.getByLabelText('Add a job')
const type = (value: string) => fireEvent.change(addBox(), { target: { value } })
const submit = () => fireEvent.submit(addBox().closest('form') as HTMLFormElement)
const group = (name: string) => screen.getByRole('region', { name })

describe('the To-dos list', () => {
  test('sorts jobs into days, late first and Someday last', async () => {
    open([
      job('Paint the shed'),
      job('Fix the tap', { due_on: today }),
      job('Return the parcel', { due_on: day(-2) }),
      job('Book flights', { due_on: day(30) }),
    ])
    await screen.findByText('1 for today · 1 running late')
    const groups = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'))
    expect(groups).toEqual(['Running late', 'Today', 'Later', 'Someday'])
    expect(within(group('Running late')).getByRole('button', { name: 'Edit Return the parcel' })).toBeInTheDocument()
  })

  test('typing a day puts the job under that day', async () => {
    const { list } = open()
    await screen.findByText('1 for today')
    type('Call the dentist tomorrow')
    expect(within(screen.getByRole('group', { name: 'When' })).getByRole('button', { name: 'Tomorrow' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    submit()
    expect(within(group('Tomorrow')).getByRole('button', { name: 'Edit Call the dentist' })).toBeInTheDocument()
    expect(addBox()).toHaveValue('')
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Call the dentist')).toMatchObject({ due_on: day(1), quantity: 1, assigned_to: null }),
    )
  })

  test('tapping the chosen day again clears it, and its words stay in the name', async () => {
    open()
    await screen.findByText('1 for today')
    type('Clean the car tomorrow')
    fireEvent.click(within(screen.getByRole('group', { name: 'When' })).getByRole('button', { name: 'Tomorrow' }))
    submit()
    expect(within(group('Someday')).getByRole('button', { name: 'Edit Clean the car tomorrow' })).toBeInTheDocument()
  })

  test('when and who can be picked straight away, without typing them', async () => {
    const { list } = open()
    await screen.findByText('1 for today')
    type('Water the plants')
    fireEvent.click(within(screen.getByRole('group', { name: 'When' })).getByRole('button', { name: 'Today' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Didem' }))
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Water the plants')).toMatchObject({ due_on: today, assigned_to: 'u-didem' }),
    )
  })

  test('any other day comes from the date picker', async () => {
    const { list } = open()
    await screen.findByText('1 for today')
    type('Renew the passport')
    fireEvent.change(screen.getByLabelText('Pick a day'), { target: { value: day(10) } })
    expect(screen.getByLabelText(/^Due .*Pick another day$/)).toBeInTheDocument()
    submit()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Renew the passport')?.due_on).toBe(day(10)))
  })

  test('the box starts with no day and either of us', async () => {
    open()
    await screen.findByText('1 for today')
    type('Paint the fence')
    expect(within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Either of us' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const when = within(screen.getByRole('group', { name: 'When' }))
    expect(when.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'false')
    expect(when.getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'false')
  })

  test('@name makes it for one of us, and a repeat comes along', async () => {
    const { list } = open()
    await screen.findByText('1 for today')
    type('Bins every 2 weeks @didem')
    expect(within(screen.getByRole('group', { name: 'Who' })).getByRole('button', { name: 'Didem' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Every 2 weeks. Tap to remove' })).toBeInTheDocument()
    submit()
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Bins')).toMatchObject({
        assigned_to: 'u-didem',
        repeat_every: 2,
        repeat_unit: 'week',
        due_on: today,
      }),
    )
  })

  test('ticking a job puts it in Done this week, and Undo brings it back', async () => {
    const { list } = open([job('Fix the tap', { due_on: day(3) }), job('Paint the shed')])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Paint the shed' }))
    expect(await screen.findByText('Paint the shed: done')).toBeInTheDocument()
    expect(await screen.findByText('Done this week (1)')).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Paint the shed')?.got).toBe(1))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Paint the shed')?.got).toBe(0))
    expect(screen.queryByText('Done this week (1)')).not.toBeInTheDocument()
  })

  test('a done job can be un-ticked from the fold', async () => {
    const { list } = open([job('Paint the shed', { got: 1, done_at: new Date().toISOString(), done_by: 'u-didem' }), job('Mow')])
    fireEvent.click(await screen.findByRole('button', { name: /Done this week/ }))
    expect(screen.getByText('Done by Didem')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Not done: Paint the shed' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Paint the shed')?.got).toBe(0))
  })

  test('a repeating chore moves on to its next day and to the other person', async () => {
    const { list } = open([
      job('Bins', { due_on: today, assigned_to: 'u-radek', repeat_every: 1, repeat_unit: 'week', take_turns: true }),
      job('Mow', { due_on: day(1) }),
    ])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Bins' }))
    expect(await screen.findByText(/^See you .*\. Didem's turn next\.$/)).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Bins')).toMatchObject({ due_on: day(7), assigned_to: 'u-didem', got: 0 }))
    expect(screen.queryByText(/Done this week/)).not.toBeInTheDocument()
  })

  test('ticking the last job for today sends the bird with a worm', async () => {
    open([job('Fix the tap', { due_on: today }), job('Paint the shed')])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Fix the tap' }))
    expect(await screen.findByText('All done for today!')).toBeInTheDocument()
    expect(screen.getByText('All done for today')).toBeInTheDocument()
  })

  test('ticking the last two right after each other sends it too', async () => {
    open([job('Fix the tap', { due_on: today }), job('Water the plants', { due_on: day(-1) })])
    fireEvent.click(await screen.findByRole('button', { name: 'Tick Fix the tap' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tick Water the plants' }))
    expect(await screen.findByText('All done for today!')).toBeInTheDocument()
  })

  test('a very long job is cut to what fits, so it still saves', async () => {
    const { list } = open()
    await screen.findByText('1 for today')
    type(`Write ${'x'.repeat(100)}`)
    submit()
    await waitFor(() => expect(list.items.find((i) => i.name.startsWith('Write'))?.name).toHaveLength(80))
  })

  test('“Just mine” hides jobs that are only for the other person', async () => {
    open([job('Fix the tap', { assigned_to: 'u-radek' }), job('Plan the party', { assigned_to: 'u-didem' }), job('Paint the shed')])
    await screen.findByRole('button', { name: 'Edit Plan the party' })
    fireEvent.click(screen.getByRole('button', { name: 'Just mine' }))
    expect(screen.queryByRole('button', { name: 'Edit Plan the party' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Fix the tap' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Edit Paint the shed' })).toBeInTheDocument()
  })

  test('an empty list shows the bird napping in its hammock', async () => {
    open([])
    expect(await screen.findByText('Nothing to do')).toBeInTheDocument()
  })
})

describe('changing a job', () => {
  test('the sheet sets the day, the repeat, who, and taking turns', async () => {
    const { list } = open([job('Hoover')])
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Hoover' }))
    const sheet = screen.getByRole('dialog', { name: 'Edit Hoover' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Tomorrow' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Every week' }))
    fireEvent.click(within(sheet).getByRole('switch', { name: 'Take turns' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Done' }))
    await waitFor(() =>
      expect(list.items.find((i) => i.name === 'Hoover')).toMatchObject({
        due_on: day(1),
        repeat_every: 1,
        repeat_unit: 'week',
        take_turns: true,
        // Taking turns starts with whoever set it up.
        assigned_to: 'u-radek',
      }),
    )
    expect(within(group('Tomorrow')).getByText(/Every week, taking turns/)).toBeInTheDocument()
  })

  test('a job can be handed to the other person, or removed with undo', async () => {
    const { list } = open([job('Hoover'), job('Mow')])
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Hoover' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Didem' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Hoover')?.assigned_to).toBe('u-didem'))

    fireEvent.click(screen.getByRole('button', { name: 'Edit Mow' }))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove' }))
    expect(await screen.findByText('Mow removed')).toBeInTheDocument()
    await waitFor(() => expect(list.items.find((i) => i.name === 'Mow')).toBeUndefined())
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(list.items.find((i) => i.name === 'Mow')).toBeDefined())
  })
})

describe('Everything and the room', () => {
  test('says how many are for today and how many are late', async () => {
    open([job('Fix the tap', { due_on: today }), job('Return the parcel', { due_on: day(-1) }), job('Paint the shed')], '#/all')
    expect(await screen.findByText('1 for today · 1 running late')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Home' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'To-dos' })).toHaveAccessibleDescription('1 late'))
  })
})
