import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, test, vi } from 'vitest'
import { SendError } from './live-list'
import { useSynced, type Store } from './useSynced'

/** A promise that's answered by hand. */
function held<T>() {
  let answer!: (value: T) => void
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { promise, answer }
}

/** A "server" that keeps a list of words; each change adds one. */
function store(over: Partial<Store<string[], string>> = {}, outbox: string[] = []) {
  const phone = { rows: [] as string[], outbox }
  const made: Store<string[], string> = {
    saved: () => phone.rows,
    save: (rows) => void (phone.rows = rows),
    savedOutbox: () => phone.outbox,
    saveOutbox: (ops) => void (phone.outbox = ops),
    fetch: vi.fn(async () => ['server']),
    send: vi.fn(async () => {}),
    apply: (rows, op) => (rows.includes(op) ? rows : [...rows, op]),
    ...over,
  }
  return { made, phone }
}

const comeBack = (event = 'visibilitychange') => act(async () => void document.dispatchEvent(new Event(event)))

describe('sending the outbox', () => {
  test('sends everything in order', async () => {
    const { made, phone } = store({}, ['1', '2', '3'])
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    await waitFor(() => expect(result.current.pending).toEqual([]))
    expect(vi.mocked(made.send).mock.calls.map(([op]) => op)).toEqual(['1', '2', '3'])
    expect(phone.outbox).toEqual([])
    expect(result.current.server).toEqual(expect.arrayContaining(['server', '1', '2', '3']))
  })

  test('stops at the first change that has no signal, and keeps the rest', async () => {
    const send = vi.fn(async (op: string) => {
      if (op === '2') throw new SendError('Failed to fetch', true)
    })
    const { made, phone } = store({ send }, ['1', '2', '3'])
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    expect(result.current.pending).toEqual(['2', '3'])
    expect(phone.outbox).toEqual(['2', '3'])
  })

  test('drops a change the server refuses, says so, and carries on', async () => {
    const send = vi.fn(async (op: string) => {
      if (op === '2') throw new SendError('not allowed', false)
    })
    const refused = vi.fn()
    const { made } = store({ send }, ['1', '2', '3'])
    const { result } = renderHook(() => useSynced(made, refused))
    await act(() => result.current.catchUp())
    expect(result.current.pending).toEqual([])
    expect(refused).toHaveBeenCalledExactlyOnceWith(['2'])
  })

  test('treats an unexpected error as no signal, to be safe', async () => {
    const send = vi.fn(async () => {
      throw new Error('boom')
    })
    const { made } = store({ send }, ['1', '2', '3'])
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    expect(result.current.pending).toEqual(['1', '2', '3'])
  })

  test('takes each change off the phone as soon as it is sent', async () => {
    // So closing the app halfway never sends the first ones again.
    const second = held<void>()
    const send = vi.fn((op: string) => (op === '2' ? second.promise : Promise.resolve()))
    const { made, phone } = store({ send }, ['1', '2'])
    const { result } = renderHook(() => useSynced(made))
    act(() => void result.current.catchUp())
    await waitFor(() => expect(send).toHaveBeenCalledWith('2'))
    expect(phone.outbox).toEqual(['2'])
    await act(async () => second.answer())
    expect(phone.outbox).toEqual([])
  })

  test('can send again after having nothing to send', async () => {
    const { made } = store()
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    await act(async () => result.current.queue('1'))
    await act(async () => result.current.queue('2'))
    expect(made.send).toHaveBeenCalledTimes(2)
  })
})

describe('fetching', () => {
  test('a slow answer keeps what was sent and what came in meanwhile', async () => {
    const answer = held<string[]>()
    const { made, phone } = store({ fetch: () => answer.promise })
    const { result } = renderHook(() => useSynced(made))
    act(() => void result.current.catchUp())
    await act(async () => result.current.queue('mine'))
    act(() => result.current.keep((rows) => [...rows, 'theirs']))
    await act(async () => answer.answer(['old']))
    expect(result.current.server).toEqual(['old', 'mine', 'theirs'])
    expect(phone.rows).toEqual(['old', 'mine', 'theirs'])
  })

  test('an answer that a newer one has overtaken is dropped', async () => {
    const answers = [held<string[]>(), held<string[]>()]
    const queue = [...answers]
    const { made } = store({ fetch: () => queue.shift()!.promise })
    const { result } = renderHook(() => useSynced(made))
    act(() => void result.current.catchUp())
    act(() => void result.current.catchUp())
    await act(async () => answers[1].answer(['new']))
    await act(async () => answers[0].answer(['old']))
    expect(result.current.server).toEqual(['new'])
  })

  test('fetches again when the app comes back', async () => {
    const { made } = store()
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    vi.mocked(made.fetch).mockResolvedValue(['server', 'while away'])
    await comeBack()
    await waitFor(() => expect(result.current.server).toEqual(['server', 'while away']))
  })

  test('without signal it keeps what the phone has', async () => {
    const { made, phone } = store({ fetch: vi.fn().mockRejectedValue(new Error('offline')) })
    phone.rows = ['saved']
    const { result } = renderHook(() => useSynced(made))
    await act(() => result.current.catchUp())
    expect(result.current.server).toEqual(['saved'])
    expect(result.current.fetched).toBe(false)
  })
})
