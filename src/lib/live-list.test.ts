import { describe, expect, test } from 'vitest'
import { itemRow, LIST_ID } from '../test/fakeApi'
import { applyOp, flush, SendError, upsertRow, visible, type ListOp } from './live-list'

const NOW = '2026-11-28T18:00:00.000Z'
const ME = 'u-radek'

describe('changes show straight away', () => {
  test('a new item joins the list as ours', () => {
    const [item] = applyOp([], { kind: 'add', item: { id: 'a', list_id: LIST_ID, name: 'Milk', quantity: 2, unit: null, note: null, section: 'dairy' } }, ME, NOW)
    expect(item).toMatchObject({ name: 'Milk', got: 0, added_by: ME, done_at: null, created_at: NOW })
  })

  test('adding the same item twice keeps one', () => {
    const add: ListOp = { kind: 'add', item: { id: 'a', list_id: LIST_ID, name: 'Milk', quantity: 1, unit: null, note: null, section: 'dairy' } }
    expect(applyOp(applyOp([], add, ME), add, ME)).toHaveLength(1)
  })

  test('the last tick puts it in the basket, an untick takes it out', () => {
    const milk = itemRow('Milk', { quantity: 2 })
    const one = applyOp([milk], { kind: 'change', id: milk.id, patch: { got: 1 } }, ME, NOW)
    expect(one[0]).toMatchObject({ got: 1, done_at: null })
    const two = applyOp(one, { kind: 'change', id: milk.id, patch: { got: 2 } }, ME, NOW)
    expect(two[0]).toMatchObject({ got: 2, done_at: NOW, done_by: ME })
    const back = applyOp(two, { kind: 'change', id: milk.id, patch: { got: 1 } }, ME, NOW)
    expect(back[0]).toMatchObject({ done_at: null, done_by: null })
  })

  test('done shopping keeps what is still missing', () => {
    const rows = [itemRow('Milk', { quantity: 3, got: 2 }), itemRow('Bread', { got: 1 }), itemRow('Salt')]
    const after = applyOp(rows, { kind: 'finish', list_id: LIST_ID }, ME)
    expect(after.map((i) => [i.name, i.quantity, i.got])).toEqual([
      ['Milk', 1, 0],
      ['Salt', 1, 0],
    ])
  })

  test('waiting changes are shown on top of what the server sent', () => {
    const server = [itemRow('Milk')]
    const pending: ListOp[] = [
      { kind: 'change', id: 'item-milk', patch: { got: 1 } },
      { kind: 'add', item: { id: 'b', list_id: LIST_ID, name: 'Eggs', quantity: 1, unit: null, note: null, section: 'dairy' } },
    ]
    expect(visible(server, pending, ME).map((i) => [i.name, i.got])).toEqual([
      ['Milk', 1],
      ['Eggs', 0],
    ])
  })

  test('a live update replaces the row it is about', () => {
    const rows = upsertRow([itemRow('Milk'), itemRow('Eggs')], itemRow('Milk', { got: 1 }))
    expect(rows.map((r) => [r.name, r.got])).toEqual([
      ['Milk', 1],
      ['Eggs', 0],
    ])
  })
})

describe('sending the outbox', () => {
  const ops: ListOp[] = [
    { kind: 'remove', id: '1' },
    { kind: 'remove', id: '2' },
    { kind: 'remove', id: '3' },
  ]

  test('sends everything in order', async () => {
    const sent: string[] = []
    const result = await flush(ops, async (op) => void sent.push((op as { id: string }).id))
    expect(sent).toEqual(['1', '2', '3'])
    expect(result).toEqual({ waiting: [], refused: [] })
  })

  test('stops at the first change that has no signal, and keeps the rest', async () => {
    const result = await flush(ops, async (op) => {
      if ((op as { id: string }).id === '2') throw new SendError('Failed to fetch', true)
    })
    expect(result.waiting).toEqual(ops.slice(1))
  })

  test('drops a change the server refuses and carries on', async () => {
    const result = await flush(ops, async (op) => {
      if ((op as { id: string }).id === '2') throw new SendError('not allowed', false)
    })
    expect(result).toEqual({ waiting: [], refused: [ops[1]] })
  })

  test('treats an unexpected error as no signal, to be safe', async () => {
    const result = await flush(ops, async () => {
      throw new Error('boom')
    })
    expect(result.waiting).toEqual(ops)
  })
})
