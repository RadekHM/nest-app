import { describe, expect, test } from 'vitest'
import { itemRow, LIST_ID } from '../test/fakeApi'
import { applyOp, applySent, fitting, upsertRow, visible, type ListOp } from './live-list'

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

test('long names and notes are cut by whole characters', () => {
  expect(fitting({ name: `${'🐣'.repeat(90)}`, note: 'n'.repeat(300) })).toEqual({ name: '🐣'.repeat(80), note: 'n'.repeat(200) })
  expect(fitting({ name: ' Milk ', note: null })).toEqual({ name: 'Milk', note: null })
  expect(fitting({})).toEqual({})
})

describe('news that arrives late', () => {
  const at = (time: string, got: number) => itemRow('Milk', { quantity: 3, got, updated_at: `2026-11-28T18:00:${time}+00:00` })

  test('an older live update never undoes a newer one', () => {
    const rows = upsertRow([at('05.2', 3)], at('04.9', 1))
    expect(rows[0].got).toBe(3)
    expect(upsertRow(rows, at('06', 0))[0].got).toBe(0)
  })

  test('a sent change gets the time from the server, not from this phone', () => {
    const op: ListOp = { kind: 'change', id: 'item-milk', patch: { got: 2 } }
    const rows = applySent([at('01', 1)], op, ME, '2026-11-28T18:00:03Z')
    expect(rows[0]).toMatchObject({ got: 2, updated_at: '2026-11-28T18:00:03Z' })
    expect(applySent([at('01', 1)], op, ME)[0].updated_at).toBe(at('01', 1).updated_at)
  })

  test('a sent change steps aside when the live update was quicker', () => {
    const op: ListOp = { kind: 'change', id: 'item-milk', patch: { got: 2 } }
    const rows = [at('09', 3)]
    expect(applySent(rows, op, ME, '2026-11-28T18:00:03Z')).toBe(rows)
  })
})
