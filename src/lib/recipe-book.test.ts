import { describe, expect, test } from 'vitest'
import { recipeRow } from '../test/fakeApi'
import { allTags, applyBookOp, bookOrder, cookingStats, diffRecipe, EMPTY_BOOK, NEW_RECIPE, parseTags, upsertRecipe } from './recipe-book'

describe('the recipe book on the phone', () => {
  test('a new recipe shows straight away, and making it twice does no harm', () => {
    const op = { kind: 'create', recipe: { ...NEW_RECIPE, id: 'r1', title: 'Soup' } } as const
    const once = applyBookOp(EMPTY_BOOK, op, 'u-didem', '2026-11-28T12:00:00Z')
    expect(applyBookOp(once, op, 'u-didem')).toBe(once)
    expect(once.recipes[0]).toMatchObject({ id: 'r1', title: 'Soup', created_by: 'u-didem', archived_at: null })
  })

  test('hearts are one each', () => {
    let book = applyBookOp(EMPTY_BOOK, { kind: 'heart', recipe_id: 'r1' }, 'u-didem')
    book = applyBookOp(book, { kind: 'heart', recipe_id: 'r1' }, 'u-didem')
    book = applyBookOp(book, { kind: 'heart', recipe_id: 'r1' }, 'u-radek')
    expect(book.hearts).toHaveLength(2)
    book = applyBookOp(book, { kind: 'unheart', recipe_id: 'r1' }, 'u-radek')
    expect(book.hearts).toEqual([{ recipe_id: 'r1', profile_id: 'u-didem' }])
  })

  test('an archived recipe from a live update leaves the book', () => {
    const soup = recipeRow('Soup')
    const book = { ...EMPTY_BOOK, recipes: [soup] }
    expect(upsertRecipe(book, { ...soup, archived_at: '2026-11-28T12:00:00Z' }).recipes).toEqual([])
    expect(upsertRecipe(book, { ...soup, title: 'Soup!' }).recipes[0].title).toBe('Soup!')
  })

  test('newest first, leaving out deleted ones and ones without a name yet', () => {
    const order = bookOrder([
      recipeRow('Old', { created_at: '2026-11-01T00:00:00Z' }),
      recipeRow('New', { created_at: '2026-11-20T00:00:00Z' }),
      recipeRow('Gone', { archived_at: '2026-11-21T00:00:00Z' }),
      recipeRow(' ', { id: 'blank' }),
    ])
    expect(order.map((r) => r.title)).toEqual(['New', 'Old'])
  })

  test('an autosave sends only what changed', () => {
    expect(diffRecipe(NEW_RECIPE, { ...NEW_RECIPE, title: 'Soup', ingredients: [{ name: 'salt' }] })).toEqual({
      title: 'Soup',
      ingredients: [{ name: 'salt' }],
    })
    expect(diffRecipe(NEW_RECIPE, { ...NEW_RECIPE })).toEqual({})
  })
})

describe('tags and cooking', () => {
  test('tags are tidied, capitalised and not repeated', () => {
    expect(parseTags(' dinner, Quick ,, DINNER, very  long tag name that goes on and on')).toEqual([
      'Dinner',
      'Quick',
      'Very long tag name that',
    ])
  })

  test('every tag in the book, most used first', () => {
    expect(allTags([recipeRow('A', { tags: ['Dinner', 'Quick'] }), recipeRow('B', { tags: ['dinner'] })])).toEqual(['Dinner', 'Quick'])
  })

  test('how often and how lately it was made', () => {
    const cooked = [
      { id: 'c1', recipe_id: 'r1', cooked_by: 'u-didem', cooked_at: '2026-11-20T18:00:00Z' },
      { id: 'c2', recipe_id: 'r1', cooked_by: 'u-radek', cooked_at: '2026-11-27T18:00:00Z' },
      { id: 'c3', recipe_id: 'r2', cooked_by: 'u-radek', cooked_at: '2026-11-28T18:00:00Z' },
    ]
    expect(cookingStats(cooked, 'r1')).toEqual({ times: 2, last: '2026-11-27T18:00:00Z' })
    expect(cookingStats(cooked, 'r3')).toEqual({ times: 0, last: null })
  })
})
