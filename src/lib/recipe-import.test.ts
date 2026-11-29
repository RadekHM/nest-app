import { afterEach, describe, expect, test } from 'vitest'
import { importedToFields, pendingImports, photoToBase64, queueImports, translatedFrom, type ImportedRecipe } from './recipe-import'
import { shoppingLines } from './recipes'

afterEach(() => pendingImports.clear())

const FOCACCIA: ImportedRecipe = {
  title: '  Focaccia ',
  yield_amount: 4,
  yield_unit: 'pieces',
  minutes: null,
  ingredients: ['Dough:', '1880 g icy water', '1900 g pizza flour (260 W)', 'Then add:', '65 g salt', '180 g extra virgin olive oil'],
  steps: ['Chill the flour.', 'Bake at 300 °C for 10 minutes.'],
  notes: 'Oven settings 3 / 3 / 4.',
  tags: ['bread'],
  unsure: [],
  source: null,
}

describe('an imported recipe', () => {
  test('is read by the same rules as one typed in', () => {
    expect(importedToFields(FOCACCIA)).toEqual({
      title: 'Focaccia',
      yield_amount: 4,
      yield_unit: 'pieces',
      minutes: null,
      ingredients: [
        { heading: 'Dough' },
        { name: 'icy water', amount: 1880, unit: 'g' },
        { name: 'pizza flour', amount: 1900, unit: 'g', note: '260 W' },
        { heading: 'Then add' },
        { name: 'salt', amount: 65, unit: 'g' },
        { name: 'extra virgin olive oil', amount: 180, unit: 'g' },
      ],
      steps: ['Chill the flour.', 'Bake at 300 °C for 10 minutes.'],
      notes: 'Oven settings 3 / 3 / 4.',
      tags: ['Bread'],
      photo_path: null,
      source: null,
    })
  })

  test('with no yield, it serves 1 like a new recipe', () => {
    expect(importedToFields({ ...FOCACCIA, yield_amount: null, yield_unit: null, minutes: 9999 })).toMatchObject({
      yield_amount: 1,
      yield_unit: 'servings',
      minutes: null,
    })
  })

  test('a translation is spotted from its notes', () => {
    expect(translatedFrom('Original (Turkish):\nMercimek çorbası')).toBe('Turkish')
    expect(translatedFrom('Serve warm.\n\nOriginal (Turkish):\nÇorba')).toBe('Turkish')
    expect(translatedFrom('Serve warm.')).toBeNull()
    expect(translatedFrom(null)).toBeNull()
  })

  test('several wait in line, each pointing to the next', () => {
    let n = 0
    const first = queueImports([FOCACCIA, { ...FOCACCIA, title: 'Apple foam', unsure: ['90 g glucose'] }], 'photo', () => `id-${++n}`)
    expect(first).toBe('id-1')
    expect(pendingImports.get('id-1')).toMatchObject({ index: 1, count: 2, next: 'id-2', from: 'photo' })
    expect(pendingImports.get('id-2')).toMatchObject({ index: 2, count: 2, next: null, unsure: ['90 g glucose'] })
    expect(queueImports([], 'link')).toBeNull()
  })

  test('cups from a recipe site go on the shopping list in metric', () => {
    expect(shoppingLines([{ name: 'milk', amount: 2, unit: 'cups' }], 1)[0].unit).toBe('4.8 dl')
  })
})

test('a photo is sent as base64', async () => {
  const photo = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' })
  expect(await photoToBase64(photo)).toBe('/9j/4A==')
})
