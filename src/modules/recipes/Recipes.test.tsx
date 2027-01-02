import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'
import App from '../../App'
import type { Book, Recipe } from '../../lib/recipe-book'
import { DIDEM, fakeApi, itemRow, RADEK, recipeRow } from '../../test/fakeApi'

import { pendingImports, type ImportedRecipe, type ImportResult } from '../../lib/recipe-import'
import { scales } from './nav'

// How far a recipe was scaled, and imports to check, are kept while the app is open.
afterEach(() => {
  scales.clear()
  pendingImports.clear()
})

// Photos are shrunk with a canvas, which the test browser doesn't have.
vi.mock('../../lib/photo', () => ({ shrinkPhoto: vi.fn(async () => new Blob(['jpeg'], { type: 'image/jpeg' })) }))

const LASAGNE = recipeRow('Lasagne', {
  yield_amount: 1,
  ingredients: [
    { heading: 'Sauce' },
    { name: 'minced beef', amount: 125, unit: 'g' },
    { name: 'onion', amount: 0.5, note: 'finely chopped' },
    { name: 'salt' },
  ],
  steps: ['Brown the mince.', 'Bake for 25 min.'],
  tags: ['Dinner'],
  minutes: 60,
})

const PANCAKES = recipeRow('Pancakes', {
  yield_amount: 12,
  yield_unit: 'pieces',
  ingredients: [
    { name: 'egg', amount: 3 },
    { name: 'milk', amount: 5, unit: 'dl' },
  ],
  tags: ['Breakfast'],
  created_at: '2026-11-28T11:00:00Z',
})

function open(hash = '#/m/recipes', book: Partial<Book> = { recipes: [LASAGNE, PANCAKES] }, extra: Partial<Parameters<typeof fakeApi>[0]> = {}) {
  window.location.hash = hash
  const fake = fakeApi({ loggedIn: true, enabled: ['recipes'], book, ...extra })
  render(<App api={fake.api} />)
  return fake
}

const go = (hash: string) => act(() => {
  window.location.hash = hash
  window.dispatchEvent(new HashChangeEvent('hashchange'))
})

const field = (name: string) => screen.getByLabelText(name, { exact: false }) as HTMLInputElement | HTMLTextAreaElement
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })

describe('the recipe book', () => {
  test('shows every recipe, newest first, with what it makes', async () => {
    open()
    const grid = await screen.findByRole('list', { name: 'Recipes' })
    const cards = within(grid).getAllByRole('link')
    expect(cards.map((c) => c.textContent)).toEqual([
      expect.stringContaining('Pancakes'),
      expect.stringContaining('Lasagne'),
    ])
    expect(cards[1]).toHaveTextContent('Serves 1 · 60 min')
    expect(cards[0]).toHaveTextContent('Makes 12 pieces')
    expect(screen.getByText('2 recipes')).toBeInTheDocument()
  })

  test('search looks in names and ingredients', async () => {
    open()
    await screen.findByRole('list', { name: 'Recipes' })
    fireEvent.change(screen.getByLabelText('Search recipes'), { target: { value: 'milk' } })
    expect(within(screen.getByRole('list', { name: 'Recipes' })).getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /Pancakes/ })).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText('Search recipes'), { target: { value: 'soup' } })
    expect(screen.getByText(/Nothing matches “soup”/)).toBeInTheDocument()
  })

  test('tags filter the book', async () => {
    open()
    await screen.findByRole('list', { name: 'Recipes' })
    fireEvent.click(screen.getByRole('button', { name: 'Dinner' }))
    expect(within(screen.getByRole('list', { name: 'Recipes' })).getAllByRole('link')).toHaveLength(1)
    expect(screen.getByRole('link', { name: /Lasagne/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Dinner' }))
    expect(within(screen.getByRole('list', { name: 'Recipes' })).getAllByRole('link')).toHaveLength(2)
  })

  test('an empty book invites the first recipe', async () => {
    open('#/m/recipes', {})
    expect(await screen.findByText('Your first recipe goes here')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Write a recipe' }))
    expect(await screen.findByRole('heading', { name: 'New recipe' })).toBeInTheDocument()
  })

  test('a recipe added on the other phone shows up live', async () => {
    const fake = open()
    await screen.findByRole('list', { name: 'Recipes' })
    act(() => fake.book.live?.onRecipe(recipeRow('Soup', { created_at: '2026-11-28T12:00:00Z' })))
    expect(screen.getByRole('link', { name: /Soup/ })).toBeInTheDocument()
    expect(screen.getByText('3 recipes')).toBeInTheDocument()
  })

  test('Everything counts the recipes', async () => {
    window.location.hash = '#/all'
    const fake = fakeApi({ loggedIn: true, enabled: ['recipes'], book: { recipes: [LASAGNE, PANCAKES] } })
    render(<App api={fake.api} />)
    const row = await screen.findByRole('button', { name: /^Recipes/ })
    await waitFor(() => expect(row).toHaveTextContent('2 recipes'))
  })
})

describe('one recipe', () => {
  test('shows its ingredients in groups, its steps, and who wrote it', async () => {
    open(`#/m/recipes/${LASAGNE.id}`)
    expect(await screen.findByRole('heading', { name: 'Lasagne' })).toBeInTheDocument()
    expect(screen.getByText('by Didem')).toBeInTheDocument()
    const ingredients = screen.getByRole('region', { name: 'Ingredients' })
    expect(within(ingredients).getByText('Sauce')).toBeInTheDocument()
    expect(within(ingredients).getByText('125 g')).toBeInTheDocument()
    expect(within(ingredients).getByText(', finely chopped')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Method' })).getAllByRole('listitem')).toHaveLength(2)
  })

  test('cooking for more people scales every amount', async () => {
    open(`#/m/recipes/${LASAGNE.id}`)
    const ingredients = await screen.findByRole('region', { name: 'Ingredients' })
    expect(within(ingredients).getByText('Serves 1')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Make more' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make more' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make more' }))
    expect(within(ingredients).getByText('Serves 4')).toBeInTheDocument()
    expect(within(ingredients).getByText('500 g')).toBeInTheDocument()
    expect(within(ingredients).getByText('2')).toBeInTheDocument()
  })

  test('a batch recipe doubles and halves', async () => {
    open(`#/m/recipes/${PANCAKES.id}`)
    const ingredients = await screen.findByRole('region', { name: 'Ingredients' })
    fireEvent.click(screen.getByRole('button', { name: 'Make more' }))
    fireEvent.click(screen.getByRole('button', { name: 'Make more' }))
    expect(within(ingredients).getByText(/Makes 24 pieces/)).toBeInTheDocument()
    expect(within(ingredients).getByText('10 dl')).toBeInTheDocument()
  })

  test('hearts: one each, and two make a tiny nest', async () => {
    const fake = open(`#/m/recipes/${LASAGNE.id}`, { recipes: [LASAGNE], hearts: [{ recipe_id: LASAGNE.id, profile_id: DIDEM.id }] })
    fireEvent.click(await screen.findByRole('button', { name: /Love this/ }))
    expect(screen.getByRole('button', { name: /Loved/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('img', { name: 'You both love this' })).toBeInTheDocument()
    await waitFor(() => expect(fake.book.data.hearts).toContainEqual({ recipe_id: LASAGNE.id, profile_id: RADEK.id }))

    fireEvent.click(screen.getByRole('button', { name: /Loved/ }))
    await waitFor(() => expect(fake.book.data.hearts).toEqual([{ recipe_id: LASAGNE.id, profile_id: DIDEM.id }]))
  })

  test('the photo comes from the private bucket', async () => {
    open(`#/m/recipes/${LASAGNE.id}`, { recipes: [{ ...LASAGNE, photo_path: 'hh/lasagne-1.jpg' }] })
    await screen.findByRole('heading', { name: 'Lasagne' })
    await waitFor(() => expect(document.querySelector('.recipe__photo img')).toHaveAttribute('src', 'https://photos.test/hh/lasagne-1.jpg'))
  })
})

describe('writing a recipe', () => {
  test('saves by itself, reading each line the way it was typed', async () => {
    const fake = open('#/m/recipes')
    fireEvent.click(await screen.findByRole('button', { name: '+ New' }))
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }))
    await screen.findByRole('heading', { name: 'New recipe' })
    type('Name', 'Mercimek soup')
    type('Ingredients', 'For the soup:\n200 g red lentils\n1 onion, chopped\n1 tbsp tomato paste\nSalt')
    type('Method', '1. Fry the onion.\n2. Add the rest and simmer for 25 min.')
    type('Tags', 'dinner, quick')

    await waitFor(() => expect(fake.book.sent.map((op) => op.kind)).toContain('create'), { timeout: 2000 })
    const created = fake.book.data.recipes.find((r) => r.title === 'Mercimek soup') as Recipe
    expect(created.ingredients).toEqual([
      { heading: 'For the soup' },
      { name: 'red lentils', amount: 200, unit: 'g' },
      { name: 'onion', amount: 1, note: 'chopped' },
      { name: 'tomato paste', amount: 1, unit: 'tbsp' },
      { name: 'Salt' },
    ])
    expect(created.steps).toEqual(['Fry the onion.', 'Add the rest and simmer for 25 min.'])
    expect(created.tags).toEqual(['Dinner', 'Quick'])
    expect(created.yield_amount).toBe(1)

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('heading', { name: 'Mercimek soup' })).toBeInTheDocument()
  })

  test('changes to an existing recipe send only what changed', async () => {
    const fake = open(`#/m/recipes/${LASAGNE.id}/edit`)
    await screen.findByRole('heading', { name: 'Edit recipe' })
    expect(field('Ingredients')).toHaveValue('Sauce:\n125 g minced beef\n½ onion, finely chopped\nsalt')
    type('Minutes', '45')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(fake.book.sent).toEqual([{ kind: 'update', id: LASAGNE.id, patch: { minutes: 45 } }]))
    expect(await screen.findByText('45 min')).toBeInTheDocument()
  })

  test('nothing is saved until the recipe has a name', async () => {
    const fake = open('#/m/recipes')
    fireEvent.click(await screen.findByRole('button', { name: '+ New' }))
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }))
    await screen.findByRole('heading', { name: 'New recipe' })
    type('Ingredients', '2 eggs')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    await screen.findByRole('list', { name: 'Recipes' })
    expect(fake.book.sent).toEqual([])
  })

  test('pasting a whole recipe fills in the boxes', async () => {
    open('#/m/recipes')
    fireEvent.click(await screen.findByRole('button', { name: '+ New' }))
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }))
    fireEvent.click(await screen.findByRole('button', { name: 'Paste a whole recipe' }))
    fireEvent.change(screen.getByLabelText('Paste it here'), {
      target: { value: 'Pancakes\nIngredients:\n3 eggs\n5 dl milk\nMethod:\nWhisk it all together.\nFry in butter.' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Fill in the boxes' }))
    expect(field('Name')).toHaveValue('Pancakes')
    expect(field('Ingredients')).toHaveValue('3 eggs\n5 dl milk')
    expect(field('Method')).toHaveValue('Whisk it all together.\nFry in butter.')
  })

  test('a photo is shrunk, uploaded to our folder and saved on the recipe', async () => {
    const fake = open(`#/m/recipes/${LASAGNE.id}/edit`)
    await screen.findByRole('heading', { name: 'Edit recipe' })
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    fireEvent.change(screen.getByLabelText('Choose a photo'), { target: { files: [new File(['big'], 'IMG_0001.HEIC', { type: 'image/heic' })] } })
    await waitFor(() => expect(fake.book.photos.size).toBe(1))
    const [path] = [...fake.book.photos.keys()]
    expect(path).toMatch(new RegExp(`^hh/${LASAGNE.id}-[a-z0-9]+\\.jpg$`))
    await waitFor(() => expect(fake.book.sent).toEqual([{ kind: 'update', id: LASAGNE.id, patch: { photo_path: path } }]), { timeout: 2000 })
  })

  test('deleting can be undone', async () => {
    const fake = open(`#/m/recipes/${LASAGNE.id}/edit`)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete recipe' }))
    const grid = await screen.findByRole('list', { name: 'Recipes' })
    expect(within(grid).queryByRole('link', { name: /Lasagne/ })).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Lasagne deleted')
    await waitFor(() => expect(fake.book.data.recipes.find((r) => r.id === LASAGNE.id)?.archived_at).not.toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    expect(await within(grid).findByRole('link', { name: /Lasagne/ })).toBeInTheDocument()
    await waitFor(() => expect(fake.book.data.recipes.find((r) => r.id === LASAGNE.id)?.archived_at).toBeNull())
  })

  test('works without signal, and sends it all when the signal is back', async () => {
    const fake = open('#/m/recipes')
    await screen.findByRole('list', { name: 'Recipes' })
    fake.book.offline = true
    fireEvent.click(screen.getByRole('button', { name: '+ New' }))
    fireEvent.click(screen.getByRole('button', { name: /^Write it/ }))
    await screen.findByRole('heading', { name: 'New recipe' })
    type('Name', 'Offline cake')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('heading', { name: 'Offline cake' })).toBeInTheDocument()
    expect(fake.book.data.recipes.some((r) => r.title === 'Offline cake')).toBe(false)

    fake.book.offline = false
    act(() => {
      window.dispatchEvent(new Event('online'))
    })
    await waitFor(() => expect(fake.book.data.recipes.some((r) => r.title === 'Offline cake')).toBe(true))
    go('#/m/recipes')
    expect(await screen.findByRole('link', { name: /Offline cake/ })).toBeInTheDocument()
  })
})

describe('add to Groceries', () => {
  function openWithList() {
    window.location.hash = `#/m/recipes/${LASAGNE.id}`
    const fake = fakeApi({
      loggedIn: true,
      enabled: ['groceries', 'recipes'],
      book: { recipes: [LASAGNE] },
      items: [itemRow('Onion', { quantity: 1, section: 'fruit_veg' })],
    })
    fake.list.memory = [
      { name_key: 'salt', name: 'Salt', section: 'dry_goods', times_added: 0, last_added_at: '2026-11-20T10:00:00Z', usually_at_home: true },
    ]
    render(<App api={fake.api} />)
    return fake
  }

  test('everything starts ticked except what we usually have, and goes on the list scaled', async () => {
    const fake = openWithList()
    fireEvent.click(await screen.findByRole('button', { name: 'Make more' }))
    fireEvent.click(screen.getByRole('button', { name: 'Add to Groceries' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add to Groceries' })
    await within(sheet).findByText('usually at home')
    expect(within(sheet).getByRole('button', { name: 'Skip Salt' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(sheet).getByRole('button', { name: /Buy Minced beef/ })).toHaveTextContent('250 g')
    expect(within(sheet).getByRole('button', { name: /Buy Onion/ })).toHaveTextContent('on the list')

    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 2 to Groceries' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Added 2 to Groceries')
    await waitFor(() =>
      expect(fake.list.items.map(({ name, quantity, unit, note, section }) => ({ name, quantity, unit, note, section }))).toEqual([
        { name: 'Onion', quantity: 2, unit: null, note: 'for Lasagne', section: 'fruit_veg' },
        { name: 'Minced beef', quantity: 1, unit: '250 g', note: 'for Lasagne', section: 'meat_fish' },
      ]),
    )
    expect(fake.list.skipped).toEqual(['Salt'])
  })

  test('tapping something off skips it, and Undo takes it all back', async () => {
    const fake = openWithList()
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Groceries' }))
    const sheet = await screen.findByRole('dialog', { name: 'Add to Groceries' })
    await within(sheet).findByText('usually at home')
    fireEvent.click(within(sheet).getByRole('button', { name: /Buy Onion/ }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Add 1 to Groceries' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.list.items.map((i) => [i.name, i.quantity])).toEqual([['Onion', 1]]))
  })
})

describe('cooking', () => {
  test('one step at a time, with a timer where the step has minutes', async () => {
    open(`#/m/recipes/${LASAGNE.id}`)
    fireEvent.click(await screen.findByRole('button', { name: 'Start cooking' }))
    expect(await screen.findByText('Get ready')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /minced beef/ }))
    expect(screen.getByRole('button', { name: /minced beef/ })).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument()
    expect(screen.getByText('Brown the mince.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /timer/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start a 25 min timer' }))
    const timers = screen.getByRole('list', { name: 'Timers' })
    expect(within(timers).getByText(/2[45]:\d\d/)).toBeInTheDocument()
    fireEvent.click(within(timers).getByRole('button', { name: 'Stop Step 2 timer' }))
    expect(screen.queryByRole('list', { name: 'Timers' })).toBeNull()
  })

  test('cooking picks up where it was after the phone closed the app', async () => {
    open(`#/m/recipes/${LASAGNE.id}`)
    await screen.findByRole('button', { name: 'Start cooking' })
    fireEvent.click(screen.getByRole('button', { name: /more/i }))
    fireEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
    await screen.findByText('Get ready')
    expect(screen.getByText('250 g')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /minced beef/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    cleanup()
    scales.clear()

    open(`#/m/recipes/${LASAGNE.id}/cook`)
    expect(await screen.findByText('Step 1 of 2')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Previous step' }))
    expect(screen.getByText('250 g')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /minced beef/ })).toHaveAttribute('aria-pressed', 'true')
  })

  test('scrolling a step does not turn the page, a sideways swipe does', async () => {
    open(`#/m/recipes/${LASAGNE.id}/cook`)
    await screen.findByText('Get ready')
    const card = screen.getByRole('main')
    const swipe = (to: { clientX: number; clientY: number }) => {
      fireEvent.touchStart(card, { touches: [{ clientX: 300, clientY: 300 }] })
      fireEvent.touchEnd(card, { changedTouches: [to] })
    }
    swipe({ clientX: 220, clientY: 80 })
    expect(screen.getByText('Get ready')).toBeInTheDocument()
    swipe({ clientX: 180, clientY: 290 })
    expect(screen.getByText('Step 1 of 2')).toBeInTheDocument()
  })

  test('a timer that ends while you are on another screen says so until you tap it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      open(`#/m/recipes/${LASAGNE.id}/cook`)
      await screen.findByText('Get ready')
      fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
      fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
      fireEvent.click(screen.getByRole('button', { name: 'Start a 25 min timer' }))
      go('#/home')
      await act(() => vi.advanceTimersByTimeAsync(26 * 60_000))
      expect(screen.getByRole('alert')).toHaveTextContent("Time's up! Lasagne, step 2")
      fireEvent.click(screen.getByRole('button', { name: 'Got it' }))
      expect(screen.queryByRole('alert')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  test('done cooking remembers it was made today, and can be undone', async () => {
    const fake = open(`#/m/recipes/${LASAGNE.id}/cook`)
    await screen.findByText('Get ready')
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Done cooking' }))
    expect(screen.getByText('Bon appétit!')).toBeInTheDocument()
    expect(await screen.findByText(/Made once, last/, {}, { timeout: 3000 })).toBeInTheDocument()
    await waitFor(() => expect(fake.book.data.cooked).toHaveLength(1))

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(fake.book.data.cooked).toHaveLength(0))
  })
})

describe('surprise me', () => {
  test('cracks an egg and opens a recipe', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Surprise me' }))
    const chick = screen.getByText(/How about (Lasagne|Pancakes)\?/)
    fireEvent.click(chick)
    expect(await screen.findByRole('button', { name: 'Start cooking' })).toBeInTheDocument()
  })
})

describe('importing recipes', () => {
  const imported = (title: string, extra: Partial<ImportedRecipe> = {}): ImportedRecipe => ({
    title,
    yield_amount: null,
    yield_unit: null,
    minutes: null,
    ingredients: ['290 g Granny Smith apple juice', '65 g glucose'],
    steps: ['Mix everything.'],
    notes: '',
    tags: [],
    unsure: [],
    source: null,
    ...extra,
  })

  const choosePhoto = () => {
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    fireEvent.change(screen.getByLabelText('Choose photos'), {
      target: { files: [new File(['page'], 'page.jpg', { type: 'image/jpeg' })] },
    })
  }

  test('from a link: the recipe opens filled in, to check before it is kept', async () => {
    const link = 'https://www.example.com/mercimek'
    const fake = open('#/m/recipes', undefined, {
      importAnswer: {
        ok: true,
        recipes: [
          imported('Red Lentil Soup', {
            source: link,
            notes: 'Original (Turkish):\nMercimek çorbası',
            ingredients: ['1 cup red lentils', '1 onion'],
          }),
        ],
      },
    })
    fireEvent.click(await screen.findByRole('button', { name: '+ New' }))
    fireEvent.click(screen.getByRole('button', { name: /^From a link/ }))
    await screen.findByRole('heading', { name: 'From a link' })
    type('Recipe link', 'www.example.com/mercimek')
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }))

    await screen.findByRole('heading', { name: 'Check the recipe' })
    expect(fake.api.importRecipe).toHaveBeenCalledWith({ action: 'link', url: link })
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('Read from the link')
    expect(note).toHaveTextContent('translated from Turkish; the original is at the end of Notes')
    expect(field('Name')).toHaveValue('Red Lentil Soup')
    expect(field('Ingredients')).toHaveValue('1 cup red lentils\n1 onion')
    expect(field("Where it's from")).toHaveValue(link)

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('heading', { name: 'Red Lentil Soup' })).toBeInTheDocument()
    await waitFor(() => expect(fake.book.data.recipes.find((r) => r.title === 'Red Lentil Soup')?.source).toBe(link))
  })

  test('from a photo with two recipes: pick them, then check one after the other', async () => {
    const fake = open('#/m/recipes/import/photo', undefined, {
      importAnswer: {
        ok: true,
        recipes: [imported('Apple Foam', { unsure: ['65 g glucose'] }), imported('Focaccia', { ingredients: ['Dough:', '1900 g flour'] })],
      },
    })
    await screen.findByRole('heading', { name: 'From a photo' })
    expect(screen.getByRole('button', { name: 'Read it' })).toBeDisabled()
    choosePhoto()
    expect(screen.getByRole('img', { name: 'Page 1' })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }))

    await screen.findByRole('heading', { name: 'We found 2 recipes' })
    const [sent] = vi.mocked(fake.api.importRecipe).mock.calls[0]
    expect(sent).toMatchObject({ action: 'photo', photos: [expect.any(String)] })
    expect(screen.getByText('1 ingredient, 1 step')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check 2 recipes' }))

    await screen.findByRole('heading', { name: 'Check the recipe' })
    expect(screen.getByRole('note')).toHaveTextContent('Read from your photo, recipe 1 of 2')
    expect(within(screen.getByRole('note')).getByRole('listitem')).toHaveTextContent('65 g glucose')
    expect(field('Name')).toHaveValue('Apple Foam')
    fireEvent.click(screen.getByRole('button', { name: 'Next recipe' }))

    await waitFor(() => expect(field('Name')).toHaveValue('Focaccia'))
    expect(screen.getByRole('note')).toHaveTextContent('recipe 2 of 2')
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(await screen.findByRole('heading', { name: 'Focaccia' })).toBeInTheDocument()
    await waitFor(() => expect(fake.book.data.recipes.map((r) => r.title)).toEqual(expect.arrayContaining(['Apple Foam', 'Focaccia'])))
  })

  test('one left unchecked waits on the recipe list', async () => {
    open('#/m/recipes/import/photo', undefined, {
      importAnswer: { ok: true, recipes: [imported('Apple Foam'), imported('Focaccia')] },
    })
    await screen.findByRole('heading', { name: 'From a photo' })
    choosePhoto()
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Check 2 recipes' }))
    await screen.findByRole('heading', { name: 'Check the recipe' })
    fireEvent.click(screen.getByRole('button', { name: '‹ Recipes' }))

    expect(await screen.findByText('An imported recipe is waiting to be checked')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Check Focaccia' }))
    await waitFor(() => expect(field('Name')).toHaveValue('Focaccia'))
  })

  test('leaving while it reads does not pull you back; it says when it is ready', async () => {
    const fake = open('#/m/recipes/import/link')
    let answer!: (r: ImportResult) => void
    vi.mocked(fake.api.importRecipe).mockReturnValue(new Promise((resolve) => (answer = resolve)))
    await screen.findByRole('heading', { name: 'From a link' })
    type('Recipe link', 'https://www.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }))
    fireEvent.click(screen.getByRole('button', { name: '‹ Recipes' }))
    await screen.findByText('2 recipes')
    await act(async () => answer({ ok: true, recipes: [imported('Red Lentil Soup')] }))

    expect(screen.getByText('2 recipes')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Red Lentil Soup is ready to check')
    fireEvent.click(screen.getByRole('button', { name: 'Check' }))
    await waitFor(() => expect(field('Name')).toHaveValue('Red Lentil Soup'))
  })

  test('says plainly when it can’t', async () => {
    open('#/m/recipes/import/photo', undefined, { importReady: false })
    expect(await screen.findByText(/Reading photos is still being worked on/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Take or choose a photo/ })).toBeDisabled()
    cleanup()

    open('#/m/recipes/import/link', undefined, { importAnswer: { ok: false, reason: 'limit' } })
    await screen.findByRole('heading', { name: 'From a link' })
    type('Recipe link', 'https://www.example.com/x')
    fireEvent.click(screen.getByRole('button', { name: 'Read it' }))
    expect(await screen.findByRole('alert')).toHaveTextContent("That's today's 40 imports used up")
    expect(screen.getByRole('heading', { name: 'From a link' })).toBeInTheDocument()
  })

  test('an empty book offers it too', async () => {
    open('#/m/recipes', { recipes: [] })
    fireEvent.click(await screen.findByRole('button', { name: 'From a photo or a link' }))
    fireEvent.click(within(screen.getByRole('dialog', { name: 'New recipe' })).getByRole('button', { name: /^From a photo/ }))
    expect(await screen.findByRole('heading', { name: 'From a photo' })).toBeInTheDocument()
  })
})
