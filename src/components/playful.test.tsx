import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { ToastProvider } from '../lib/toast'
import { useToast } from '../lib/toast-context'
import { HatchingChick } from './HatchingChick'
import { TickBurst } from './TickBurst'

afterEach(() => {
  vi.useRealTimers()
})

function Thrower({ onUndo }: { onUndo: () => void }) {
  const toast = useToast()
  return (
    <>
      <button type="button" onClick={() => toast('Basket cleared', { action: { label: 'Undo', onClick: onUndo } })}>
        clear
      </button>
      <button type="button" onClick={() => toast('Saved')}>
        save
      </button>
    </>
  )
}

describe('toasts', () => {
  test('a plain toast goes away by itself', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Thrower onUndo={() => {}} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'save' }))
    expect(screen.getByRole('status')).toHaveTextContent('Saved')
    act(() => vi.advanceTimersByTime(2500))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('Undo runs once and closes the toast', () => {
    const undo = vi.fn()
    render(
      <ToastProvider>
        <Thrower onUndo={undo} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'clear' }))
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(undo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  test('a toast with Undo stays long enough to reach it', () => {
    vi.useFakeTimers()
    render(
      <ToastProvider>
        <Thrower onUndo={() => {}} />
      </ToastProvider>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'clear' }))
    act(() => vi.advanceTimersByTime(4000))
    expect(screen.getByRole('button', { name: 'Undo' })).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1100))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('the hatching chick', () => {
  test('says all done, then finishes by itself', () => {
    vi.useFakeTimers()
    const done = vi.fn()
    render(<HatchingChick onDone={done} />)
    expect(screen.getByRole('status')).toHaveTextContent('All done!')
    act(() => vi.advanceTimersByTime(1900))
    expect(done).toHaveBeenCalled()
  })

  test('a tap skips it', () => {
    const done = vi.fn()
    render(<HatchingChick onDone={done} />)
    fireEvent.click(screen.getByRole('status'))
    expect(done).toHaveBeenCalled()
  })
})

test('the tick burst is decoration only', () => {
  const { container } = render(<TickBurst />)
  expect(container.firstElementChild).toHaveAttribute('aria-hidden', 'true')
  expect(container.querySelectorAll('i')).toHaveLength(8)
})
