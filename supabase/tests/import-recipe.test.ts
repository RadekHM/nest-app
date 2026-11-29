// @vitest-environment node
//
// The import-recipe Edge Function's readers: recipe data on web pages, the
// checks on Claude's answer, and the photos the app sends.
import { describe, expect, test } from 'vitest'
import {
  cleanRecipes,
  isEnglish,
  isoMinutes,
  pageText,
  photosFrom,
  RECIPES_SCHEMA,
  recipesFromPage,
  stepsOf,
  yieldOf,
} from '../functions/import-recipe/parse.ts'

const PAGE = 'https://www.example.com/recipes/focaccia'

const page = (data: unknown, lang = 'en') =>
  `<html lang="${lang}"><head><title>Recipe</title><script type="application/ld+json">${JSON.stringify(data)}</script></head><body></body></html>`

const FOCACCIA = {
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Focaccia &amp; rosemary',
  recipeYield: ['4', '4 trays'],
  prepTime: 'PT30M',
  cookTime: 'PT10M',
  recipeCategory: 'bread',
  recipeCuisine: ['Italian'],
  recipeIngredient: ['1900 g pizza flour', '  1880 g icy   water ', '<b>65 g</b> salt'],
  recipeInstructions: [
    { '@type': 'HowToSection', name: 'Dough', itemListElement: [{ '@type': 'HowToStep', text: 'Mix the flour and water.' }] },
    { '@type': 'HowToStep', text: 'Bake at 300 °C for 10 minutes.' },
  ],
}

describe('recipe data on a web page', () => {
  test('a schema.org Recipe becomes a recipe, free and exact', () => {
    const [r] = recipesFromPage(page(FOCACCIA), PAGE)
    expect(r).toEqual({
      title: 'Focaccia & rosemary',
      yield_amount: 4,
      yield_unit: 'servings',
      minutes: 40,
      ingredients: ['1900 g pizza flour', '1880 g icy water', '65 g salt'],
      steps: ['Mix the flour and water.', 'Bake at 300 °C for 10 minutes.'],
      notes: '',
      tags: ['Bread', 'Italian'],
      unsure: [],
      source: PAGE,
    })
  })

  test('inside a @graph, with the method as one block of HTML', () => {
    const html = page({
      '@graph': [
        { '@type': 'WebPage' },
        {
          '@type': ['Recipe'],
          name: 'Mercimek çorbası',
          recipeYield: '6 kişilik',
          totalTime: 'PT1H5M',
          recipeIngredient: ['1 su bardağı kırmızı mercimek', '1 adet soğan'],
          recipeInstructions: '<ol><li>Soğanı kavurun.</li><li>Mercimeği ekleyin.</li></ol>',
        },
      ],
    }, 'tr')
    const recipes = recipesFromPage(html, PAGE)
    expect(recipes).toHaveLength(1)
    expect(recipes[0]).toMatchObject({ yield_amount: 6, yield_unit: 'servings', minutes: 65, steps: ['Soğanı kavurun.', 'Mercimeği ekleyin.'] })
    expect(isEnglish(html, recipes)).toBe(false)
  })

  test('a page without recipe data, or a recipe without ingredients, gives nothing', () => {
    expect(recipesFromPage('<html><body>Just a blog post</body></html>', PAGE)).toEqual([])
    expect(recipesFromPage(page({ '@type': 'Recipe', name: 'Water' }), PAGE)).toEqual([])
  })

  test('English is told by the page, or else by its letters', () => {
    const plainPage = (name: string) => `<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', name, recipeIngredient: ['1 egg'] })}</script>`
    const check = (html: string) => isEnglish(html, recipesFromPage(html, PAGE))
    expect(check(page(FOCACCIA, 'en-GB'))).toBe(true)
    expect(check(page({ ...FOCACCIA, inLanguage: 'tr-TR' }))).toBe(false)
    expect(check(plainPage('Pancakes'))).toBe(true)
    expect(check(plainPage('Karnıyarık'))).toBe(false)
  })
})

describe('the small readers', () => {
  test.each([
    ['PT1H30M', 90],
    ['PT45M', 45],
    ['P0DT2H', 120],
    ['PT20M30S', 20],
    ['PT0M', null],
    ['45 minutes', null],
    [null, null],
  ])('%s is %s minutes', (iso, minutes) => {
    expect(isoMinutes(iso)).toBe(minutes)
  })

  test.each([
    ['4 servings', 4, 'servings'],
    [6, 6, 'servings'],
    ['12 cookies', 12, 'pieces'],
    ['10 adet', 10, 'pieces'],
    ['1,5', 1.5, 'servings'],
    ['some', null, null],
  ])('yield %s', (value, amount, unit) => {
    expect(yieldOf(value)).toEqual({ yield_amount: amount, yield_unit: unit })
  })

  test('steps from plain strings, one per line', () => {
    expect(stepsOf('Chill the flour.\n\nMix it.')).toEqual(['Chill the flour.', 'Mix it.'])
    expect(stepsOf(['Fold twice.', { name: 'Bake.' }])).toEqual(['Fold twice.', 'Bake.'])
  })

  test('a page’s readable text, without scripts or styles', () => {
    const text = pageText('<style>p{}</style><h1>Börek</h1><p>2 eggs<br>Salt</p><script>track()</script><!-- ad -->')
    expect(text).toBe('Börek\n2 eggs\nSalt')
  })
})

describe('Claude’s answer', () => {
  const answer = (recipe: Record<string, unknown>) => ({
    recipes: [
      {
        title: 'Apple Foam',
        yield_amount: 2,
        yield_unit: 'pieces',
        minutes: null,
        ingredients: ['290 g Granny Smith apple juice', '90 g glucose'],
        steps: [],
        notes: 'Amounts for 3 per apple: 391 g apple juice.',
        tags: ['dessert'],
        unsure: ['90 g glucose'],
        original_language: '',
        original: '',
        ...recipe,
      },
    ],
  })

  test('is kept as it is when it is tidy', () => {
    expect(cleanRecipes(answer({}), null)).toEqual([
      {
        title: 'Apple Foam',
        yield_amount: 2,
        yield_unit: 'pieces',
        minutes: null,
        ingredients: ['290 g Granny Smith apple juice', '90 g glucose'],
        steps: [],
        notes: 'Amounts for 3 per apple: 391 g apple juice.',
        tags: ['Dessert'],
        unsure: ['90 g glucose'],
        source: null,
      },
    ])
  })

  test('a translated recipe keeps the Turkish original at the end of its notes', () => {
    const [r] = cleanRecipes(answer({ notes: '', original_language: 'Turkish', original: 'Elma köpüğü\n290 g elma suyu' }), PAGE)
    expect(r.notes).toBe('Original (Turkish):\nElma köpüğü\n290 g elma suyu')
    expect(r.source).toBe(PAGE)
    const [withNotes] = cleanRecipes(answer({ original_language: 'Turkish', original: 'Elma köpüğü' }), null)
    expect(withNotes.notes).toBe('Amounts for 3 per apple: 391 g apple juice.\n\nOriginal (Turkish):\nElma köpüğü')
  })

  test('anything out of bounds is dropped rather than trusted', () => {
    const [r] = cleanRecipes(
      answer({ yield_unit: 'buckets', minutes: -5, tags: ['a', 'b', 'c', 'd'], ingredients: ['', 'x'.repeat(500)] }),
      null,
    )
    expect(r).toMatchObject({ yield_amount: null, yield_unit: null, minutes: null, tags: ['A', 'B', 'C'] })
    expect(r.ingredients).toEqual(['x'.repeat(300)])
    expect(cleanRecipes({ recipes: [{ title: '', ingredients: [] }] }, null)).toEqual([])
    expect(cleanRecipes('nonsense', null)).toEqual([])
  })

  test('the answer shape names every field as required, as the API asks', () => {
    const item = RECIPES_SCHEMA.properties.recipes.items
    expect([...item.required].sort()).toEqual(Object.keys(item.properties).sort())
  })
})

describe('photos from the app', () => {
  const jpeg = `/9j/${'A'.repeat(200)}`

  test('one to four JPEGs are accepted', () => {
    expect(photosFrom([jpeg])).toEqual([jpeg])
    expect(photosFrom([jpeg, jpeg, jpeg, jpeg])).toHaveLength(4)
  })

  test('anything else is refused', () => {
    expect(photosFrom([])).toBeNull()
    expect(photosFrom([jpeg, jpeg, jpeg, jpeg, jpeg])).toBeNull()
    expect(photosFrom(['iVBORw0KGgo' + 'A'.repeat(200)])).toBeNull()
    expect(photosFrom([`${jpeg}<script>`])).toBeNull()
    expect(photosFrom('not a list')).toBeNull()
  })
})
