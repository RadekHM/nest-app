import { describe, expect, test } from 'vitest'
import { guessSection } from './groceries'
import { fitWithin } from './photo'
import {
  describeYield,
  formatAmount,
  formatIngredient,
  formatNumber,
  ingredientsToText,
  matchesSearch,
  minutesIn,
  parseIngredientLine,
  parseIngredients,
  parseSteps,
  planListChanges,
  readMeasured,
  scaleFactor,
  shoppingLines,
  splitPastedRecipe,
  type IngredientLine,
  type Memory,
  type OnList,
} from './recipes'

describe('reading an ingredient line', () => {
  test.each([
    ['500 g flour', { name: 'flour', amount: 500, unit: 'g' }],
    ['500g sugar', { name: 'sugar', amount: 500, unit: 'g' }],
    ['2 onions, finely chopped', { name: 'onions', amount: 2, note: 'finely chopped' }],
    ['1,5 dl cream', { name: 'cream', amount: 1.5, unit: 'dl' }],
    ['1.5 dl milk', { name: 'milk', amount: 1.5, unit: 'dl' }],
    ['½ tsp salt', { name: 'salt', amount: 0.5, unit: 'tsp' }],
    ['1½ tbsp olive oil', { name: 'olive oil', amount: 1.5, unit: 'tbsp' }],
    ['1 1/2 tbsp butter', { name: 'butter', amount: 1.5, unit: 'tbsp' }],
    ['1/4 tsp. nutmeg', { name: 'nutmeg', amount: 0.25, unit: 'tsp' }],
    ['3 cloves garlic', { name: 'garlic', amount: 3, unit: 'cloves' }],
    ['2 cans of chopped tomatoes', { name: 'chopped tomatoes', amount: 2, unit: 'cans' }],
    ['1 1/2 cups milk', { name: 'milk', amount: 1.5, unit: 'cups' }],
    ['8 oz cheddar', { name: 'cheddar', amount: 8, unit: 'oz' }],
    ['2-3 cloves garlic', { name: 'garlic', amount: 3, unit: 'cloves', note: '2–3' }],
    ['1 kg potatoes (floury)', { name: 'potatoes', amount: 1, unit: 'kg', note: 'floury' }],
    ['2 large eggs', { name: 'large eggs', amount: 2 }],
    ['Salt', { name: 'Salt' }],
    ['salt to taste', { name: 'salt', note: 'to taste' }],
    ['pepper, etter smak', { name: 'pepper', note: 'etter smak' }],
    ['- 200 g sugar', { name: 'sugar', amount: 200, unit: 'g' }],
    ['• 1 lime, zest and juice', { name: 'lime', amount: 1, note: 'zest and juice' }],
  ])('"%s"', (line, expected) => {
    expect(parseIngredientLine(line)).toEqual(expected)
  })

  test('a line ending in a colon starts a group', () => {
    expect(parseIngredientLine('For the dough:')).toEqual({ heading: 'For the dough' })
  })

  test('empty lines are skipped, and an amount with no name keeps what was typed', () => {
    expect(parseIngredientLine('   ')).toBeNull()
    expect(parseIngredientLine('2 tbsp')).toEqual({ name: '2 tbsp' })
  })

  test('a whole box of lines, in order', () => {
    expect(parseIngredients('For the dough:\n500 g flour\n\n1 egg\nFor the filling:\n200 g spinach')).toEqual([
      { heading: 'For the dough' },
      { name: 'flour', amount: 500, unit: 'g' },
      { name: 'egg', amount: 1 },
      { heading: 'For the filling' },
      { name: 'spinach', amount: 200, unit: 'g' },
    ])
  })
})

describe('showing amounts', () => {
  test.each([
    [0.5, '½'],
    [1.25, '1¼'],
    [2 / 3, '⅔'],
    [1.4, '1.4'],
    [3, '3'],
    [12.6, '13'],
  ])('%s reads as "%s"', (n, shown) => {
    expect(formatNumber(n)).toBe(shown)
  })

  test('scaling a recipe for one up to four', () => {
    expect(formatAmount({ name: 'flour', amount: 125, unit: 'g' }, 4)).toBe('500 g')
    expect(formatAmount({ name: 'salt', amount: 0.5, unit: 'tsp' }, 3)).toBe('1½ tsp')
    expect(formatAmount({ name: 'egg', amount: 1 }, 3)).toBe('3')
    expect(formatAmount({ name: 'salt' }, 3)).toBeNull()
  })

  test('grams and millilitres round to something you can weigh', () => {
    expect(formatAmount({ name: 'flour', amount: 123, unit: 'g' }, 3)).toBe('370 g')
    expect(formatAmount({ name: 'yeast', amount: 3.3, unit: 'g' }, 3)).toBe('9.9 g')
  })

  test('a line reads back the way it was written', () => {
    expect(formatIngredient({ name: 'onions', amount: 2, note: 'finely chopped' })).toBe('2 onions, finely chopped')
    const lines: IngredientLine[] = [
      { heading: 'For the dough' },
      { name: 'flour', amount: 500, unit: 'g', note: 'sifted' },
      { name: 'Salt' },
    ]
    const text = ingredientsToText(lines)
    expect(text).toBe('For the dough:\n500 g flour, sifted\nSalt')
    expect(parseIngredients(text)).toEqual(lines)
  })

  test('opening a recipe to edit it never changes the amounts', () => {
    const lines: IngredientLine[] = [
      { name: 'flour', amount: 227, unit: 'g' },
      { name: 'water', amount: 12.5, unit: 'dl' },
      { name: 'butter', amount: 1 / 3, unit: 'cup' },
      { name: 'yeast', amount: 3.25, unit: 'g' },
      { name: 'saffron', amount: 0.125, unit: 'g' },
    ]
    expect(ingredientsToText(lines)).toBe('227 g flour\n12½ dl water\n⅓ cup butter\n3¼ g yeast\n⅛ g saffron')
    expect(parseIngredients(ingredientsToText(lines))).toEqual(lines)
  })

  test('a line that was not touched keeps what it had, even if it would read differently', () => {
    const before: IngredientLine[] = [{ name: 'stock', amount: 1.3333, unit: 'l' }, { name: 'Salt' }]
    expect(parseIngredients(`${ingredientsToText(before)}\n2 eggs`, before)).toEqual([...before, { name: 'eggs', amount: 2 }])
  })

  test('what a recipe makes', () => {
    expect(describeYield(1, 'servings')).toBe('Serves 1')
    expect(describeYield(4, 'servings')).toBe('Serves 4')
    expect(describeYield(1.2, 'kg')).toBe('Makes 1.2 kg')
    expect(describeYield(12, 'pieces')).toBe('Makes 12 pieces')
    expect(describeYield(1, 'pieces')).toBe('Makes 1 piece')
    expect(scaleFactor(1, 4)).toBe(4)
    expect(scaleFactor(1.2, 0.6)).toBe(0.5)
  })
})

describe('steps', () => {
  test('one step per line, with numbers dropped', () => {
    expect(parseSteps('1. Heat the oven.\n\n2) Mix it.\nStep 3: Bake.\nStep 4 Serve.')).toEqual([
      'Heat the oven.',
      'Mix it.',
      'Bake.',
      'Serve.',
    ])
  })

  test('an amount at the start of a step is not a step number', () => {
    expect(parseSteps('1.5 l water goes in\n2. Stir.')).toEqual(['1.5 l water goes in', 'Stir.'])
  })

  test.each([
    ['Rest for 1½ hours', 90],
    ['Simmer 2-3 hours', 180],
    ['Chill ½ hour', 30],
    ['Bake for 25 min.', 25],
    ['Simmer 20-25 minutes', 25],
    ['Roast for 40 minutes', 40],
    ['Leave to rise for 1 hour', 60],
    ['Braise 1.5 hours', 90],
    ['Leave to rise for 1 hour and 30 min', 90],
    ['Season and serve.', null],
  ])('a timer for "%s"', (step, minutes) => {
    expect(minutesIn(step)).toBe(minutes)
  })
})

describe('pasting a whole recipe', () => {
  test('with headers', () => {
    const pasted = `Pancakes

Ingredients:
3 eggs
5 dl milk
2,5 dl flour
½ tsp salt

Method:
1. Whisk the eggs and milk.
2. Stir in the flour and salt.
3. Fry in butter.`
    expect(splitPastedRecipe(pasted)).toEqual({
      title: 'Pancakes',
      ingredients: [
        { name: 'eggs', amount: 3 },
        { name: 'milk', amount: 5, unit: 'dl' },
        { name: 'flour', amount: 2.5, unit: 'dl' },
        { name: 'salt', amount: 0.5, unit: 'tsp' },
      ],
      steps: ['Whisk the eggs and milk.', 'Stir in the flour and salt.', 'Fry in butter.'],
    })
  })

  test('without headers: ingredients come first, then steps', () => {
    const pasted = `Quick tomato soup
1 onion
2 cans chopped tomatoes
Salt
Fry the onion until soft, then add the tomatoes and simmer for 15 minutes.
Blend and season.`
    const r = splitPastedRecipe(pasted)
    expect(r.title).toBe('Quick tomato soup')
    expect(r.ingredients).toEqual([
      { name: 'onion', amount: 1 },
      { name: 'chopped tomatoes', amount: 2, unit: 'cans' },
      { name: 'Salt' },
    ])
    expect(r.steps).toHaveLength(2)
  })
})

describe('into the shopping list', () => {
  const memory = new Map<string, Memory>([
    ['salt', { section: 'dry_goods', usually_at_home: true }],
    ['spinach', { section: 'frozen', usually_at_home: false }],
  ])

  test('amounts become things you pick up in a shop', () => {
    const lines = shoppingLines(
      [
        { heading: 'Sauce' },
        { name: 'onions', amount: 0.5 },
        { name: 'chopped tomatoes', amount: 1, unit: 'can' },
        { name: 'minced beef', amount: 125, unit: 'g' },
        { name: 'milk', amount: 1.5, unit: 'dl' },
        { name: 'salt', amount: 0.5, unit: 'tsp' },
        { name: 'garlic', amount: 2, unit: 'cloves' },
      ],
      4,
      memory,
    )
    expect(lines.map(({ name, quantity, unit, plain }) => ({ name, quantity, unit, plain }))).toEqual([
      { name: 'Onions', quantity: 2, unit: null, plain: false },
      { name: 'Chopped tomatoes', quantity: 4, unit: null, plain: false },
      { name: 'Minced beef', quantity: 1, unit: '500 g', plain: false },
      { name: 'Milk', quantity: 1, unit: '6 dl', plain: false },
      { name: 'Salt', quantity: 1, unit: null, plain: true },
      { name: 'Garlic', quantity: 1, unit: null, plain: true },
    ])
  })

  test('sections come from memory first, then the word list; salt starts as "at home"', () => {
    const lines = shoppingLines([{ name: 'spinach', amount: 100, unit: 'g' }, { name: 'salt' }, { name: 'milk' }], 1, memory)
    expect(lines.map((l) => [l.name, l.section, l.atHome])).toEqual([
      ['Spinach', 'frozen', false],
      ['Salt', 'dry_goods', true],
      ['Milk', 'dairy', false],
    ])
  })

  test('the same food twice in a recipe is added up', () => {
    const lines = shoppingLines(
      [
        { heading: 'Dough' },
        { name: 'butter', amount: 150, unit: 'g' },
        { name: 'egg', amount: 1 },
        { heading: 'Filling' },
        { name: 'Butter', amount: 100, unit: 'g' },
        { name: 'egg', amount: 2 },
        { name: 'butter', amount: 1, unit: 'tbsp' },
      ],
      1,
    )
    expect(lines.map(({ name, quantity, unit }) => ({ name, quantity, unit }))).toEqual([
      { name: 'Butter', quantity: 1, unit: '250 g' },
      { name: 'Egg', quantity: 3, unit: null },
    ])
  })

  test('big amounts read in kilos and litres', () => {
    const [flour, milk] = shoppingLines(
      [
        { name: 'flour', amount: 750, unit: 'g' },
        { name: 'milk', amount: 4, unit: 'dl' },
      ],
      2,
    )
    expect(flour.unit).toBe('1.5 kg')
    expect(milk.unit).toBe('8 dl')
    expect(shoppingLines([{ name: 'stock', amount: 6, unit: 'dl' }], 2)[0].unit).toBe('1.2 l')
  })
})

describe('adding to what is already on the list', () => {
  const onList: OnList[] = [
    { id: 'onions', name: 'Onions', quantity: 1, got: 0, unit: null, note: null },
    { id: 'mince', name: 'Minced beef', quantity: 1, got: 0, unit: '400 g', note: 'for Tacos' },
    { id: 'milk', name: 'Milk', quantity: 1, got: 0, unit: null, note: null },
    { id: 'salt', name: 'Salt', quantity: 1, got: 0, unit: null, note: null },
    { id: 'wine', name: 'Red wine', quantity: 1, got: 0, unit: '75 cl', note: null },
    { id: 'eggs', name: 'Egg', quantity: 6, got: 6, unit: null, note: null },
  ]
  const lines = shoppingLines(
    [
      { name: 'onions', amount: 2 },
      { name: 'minced beef', amount: 250, unit: 'g' },
      { name: 'milk', amount: 3, unit: 'dl' },
      { name: 'salt', amount: 1, unit: 'tsp' },
      { name: 'red wine', amount: 2 },
      { name: 'egg', amount: 2 },
      { name: 'carrots', amount: 2 },
    ],
    1,
  )

  test('tops up, leaves alone, or adds', () => {
    expect(planListChanges(lines, onList, 'Lasagne')).toEqual([
      { kind: 'top_up', id: 'onions', quantity: 3, unit: null, note: 'for Lasagne' },
      { kind: 'top_up', id: 'mince', quantity: 1, unit: '650 g', note: 'for Tacos, for Lasagne' },
      { kind: 'top_up', id: 'milk', quantity: 1, unit: '3 dl', note: 'for Lasagne' },
      { kind: 'already', id: 'salt' },
      { kind: 'already', id: 'wine' },
      // Eggs already found in the shop are in the basket, so new ones are added.
      { kind: 'add', line: lines[5], note: 'for Lasagne' },
      { kind: 'add', line: lines[6], note: 'for Lasagne' },
    ])
  })

  test('reads amounts written in the grocery list', () => {
    expect(readMeasured('500 g')).toEqual({ kind: 'mass', base: 500 })
    expect(readMeasured('1.5 kg')).toEqual({ kind: 'mass', base: 1500 })
    expect(readMeasured('2 dl')).toEqual({ kind: 'volume', base: 200 })
    expect(readMeasured('2 cans')).toBeNull()
    expect(readMeasured(null)).toBeNull()
  })
})

describe('food words for shop sections', () => {
  test.each([
    ['Black pepper', 'dry_goods'],
    ['Coconut milk', 'dry_goods'],
    ['Buttermilk', 'dairy'],
    ['Cornbread', 'bread'],
  ])('%s goes in %s', (name, section) => {
    expect(guessSection(name)).toBe(section)
  })
})

describe('finding recipes', () => {
  const lasagne = {
    title: 'Lasagne',
    tags: ['Dinner'],
    ingredients: [{ heading: 'Sauce' }, { name: 'Chickpeas', amount: 200, unit: 'g' }] as IngredientLine[],
  }

  test('by title, tag or ingredient, ignoring case and accents', () => {
    expect(matchesSearch(lasagne, 'lasagne')).toBe(true)
    expect(matchesSearch(lasagne, 'dinner')).toBe(true)
    expect(matchesSearch(lasagne, 'chickpeas')).toBe(true)
    expect(matchesSearch(lasagne, 'lasagne chickpeas')).toBe(true)
    expect(matchesSearch(lasagne, 'lasagne soup')).toBe(false)
    expect(matchesSearch(lasagne, '')).toBe(true)
    expect(matchesSearch({ ...lasagne, title: 'Crème brûlée' }, 'creme brulee')).toBe(true)
  })
})

describe('shrinking photos', () => {
  test('keeps the shape with the longest side at 1600', () => {
    expect(fitWithin(4032, 3024)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 })
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 })
  })
})
