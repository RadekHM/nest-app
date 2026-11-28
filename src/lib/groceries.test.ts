import { describe, expect, test } from 'vitest'
import { describeAmount, guessSection, nameKey, parseEntry, SECTIONS, type Section } from './groceries'

describe('reading what was typed', () => {
  test.each([
    ['milk', { name: 'Milk', quantity: 1, unit: null }],
    ['  oat   milk ', { name: 'Oat milk', quantity: 1, unit: null }],
    ['2 milk', { name: 'Milk', quantity: 2, unit: null }],
    ['2x milk', { name: 'Milk', quantity: 2, unit: null }],
    ['2 x milk', { name: 'Milk', quantity: 2, unit: null }],
    ['milk x2', { name: 'Milk', quantity: 2, unit: null }],
    ['milk ×3', { name: 'Milk', quantity: 3, unit: null }],
    ['eggs 2x', { name: 'Eggs', quantity: 2, unit: null }],
    ['500 g mince', { name: 'Mince', quantity: 1, unit: '500 g' }],
    ['500g mince', { name: 'Mince', quantity: 1, unit: '500 g' }],
    ['1,5 l water', { name: 'Water', quantity: 1, unit: '1.5 l' }],
    ['2 kg of potatoes', { name: 'Potatoes', quantity: 1, unit: '2 kg' }],
    ['7up', { name: '7up', quantity: 1, unit: null }],
    ['250 bananas', { name: 'Bananas', quantity: 99, unit: null }],
  ])('"%s"', (typed, expected) => {
    expect(parseEntry(typed)).toEqual(expected)
  })

  test('nothing but a number is not an item', () => {
    expect(parseEntry('  ')).toBeNull()
    expect(parseEntry('3 ')).toEqual({ name: '3', quantity: 1, unit: null })
  })

  test('shows the amount the short way', () => {
    expect(describeAmount({ quantity: 1, unit: null })).toBeNull()
    expect(describeAmount({ quantity: 3, unit: null })).toBe('× 3')
    expect(describeAmount({ quantity: 1, unit: '500 g' })).toBe('500 g')
  })

  test('matches names the way the database does', () => {
    expect(nameKey('  Oat   Milk ')).toBe('oat milk')
  })
})

describe('guessing the shop section', () => {
  test.each<[string, Section]>([
    ['Bananas', 'fruit_veg'],
    ['Cherry tomatoes', 'fruit_veg'],
    ['Sourdough bread', 'bread'],
    ['Chicken thighs', 'meat_fish'],
    ['Salmon', 'meat_fish'],
    ['Oat milk', 'dairy'],
    ['Eggs', 'dairy'],
    ['Ice cream', 'frozen'],
    ['Frozen peas', 'frozen'],
    ['Pizza', 'frozen'],
    ['Apple juice', 'drinks'],
    ['Spaghetti', 'dry_goods'],
    ['Chicken stock', 'dry_goods'],
    ['Toilet paper', 'household'],
    ['Dishwasher tablets', 'household'],
    ['Berries', 'fruit_veg'],
    ['Something odd', 'other'],
  ])('%s → %s', (name, section) => {
    expect(guessSection(name)).toBe(section)
  })

  test('where we put it last time wins over the word list', () => {
    const memory = new Map<string, Section>([['halloumi', 'dairy'], ['ice cream', 'dairy']])
    expect(guessSection('Halloumi', memory)).toBe('dairy')
    expect(guessSection(' ICE  cream', memory)).toBe('dairy')
  })

  test('the sections are the ones the database allows, in shop order', () => {
    expect(SECTIONS.map((s) => s.key)).toEqual([
      'fruit_veg',
      'bread',
      'meat_fish',
      'dairy',
      'dry_goods',
      'frozen',
      'drinks',
      'household',
      'other',
    ])
  })
})
