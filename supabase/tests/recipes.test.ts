// @vitest-environment node
//
// Checks the Recipes tables against the real migrations. The database is
// built the way the live one is: everything up to Groceries first, with us
// already in it, then the Recipes migration on top.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, describe, expect, test } from 'vitest'
import { actAs, migrate, migrateFrom } from './standin'

const RECIPES_MIGRATION = '20261128200000_recipes.sql'

const RADEK = '00000000-0000-0000-0000-00000000000a'
const DIDEM = '00000000-0000-0000-0000-00000000000b'
const STRANGER = '00000000-0000-0000-0000-00000000000c'

let db: PGlite
let as: ReturnType<typeof actAs>
let home: string
let elsewhere: string

const asRadek = <T>(fn: () => Promise<T>) => as(RADEK, null, fn)
const asDidem = <T>(fn: () => Promise<T>) => as(DIDEM, null, fn)
const asStranger = <T>(fn: () => Promise<T>) => as(STRANGER, null, fn)

interface Recipe {
  id: string
  household_id: string
  title: string
  yield_amount: string
  yield_unit: string
  ingredients: unknown[]
  steps: string[]
  tags: string[]
  created_by: string | null
  updated_by: string | null
  archived_at: string | null
}

const LASAGNE_INGREDIENTS = [
  { heading: 'For the sauce' },
  { name: 'Minced beef', amount: 125, unit: 'g' },
  { name: 'Onion', amount: 0.5, note: 'finely chopped' },
  { name: 'Salt' },
  { heading: 'For the top' },
  { name: 'Mozzarella', amount: 30, unit: 'g' },
]

async function addRecipe(who: typeof asDidem, fields: Record<string, unknown> = {}): Promise<Recipe> {
  const all = {
    title: 'Lasagne',
    ingredients: JSON.stringify(LASAGNE_INGREDIENTS),
    steps: '["Brown the mince.", "Bake 25 min."]',
    ...fields,
  }
  const cols = Object.keys(all)
  const { rows } = await who(() =>
    db.query<Recipe>(
      `insert into public.recipes (${cols.join(', ')}) values (${cols.map((_, i) => `$${i + 1}`).join(', ')}) returning *`,
      Object.values(all),
    ),
  )
  return rows[0]
}

const recipe = async (id: string) =>
  (await db.query<Recipe>(`select * from public.recipes where id = $1`, [id])).rows[0] as Recipe | undefined

beforeAll(async () => {
  db = new PGlite()
  as = actAs(db)
  await migrate(db, RECIPES_MIGRATION)
  await db.query(`insert into auth.users (id, email) values ($1, 'radek@nest.home')`, [RADEK])
  await db.query(`insert into auth.users (id, email) values ($1, 'didem@nest.home')`, [DIDEM])
  await db.query(`insert into auth.users (id, email) values ($1, 'stranger@example.com')`, [STRANGER])
  await db.query(`insert into public.households (name) values ('Elsewhere')`)
  await db.query(
    `update public.profiles set household_id = (select id from public.households where name = 'Elsewhere') where id = $1`,
    [STRANGER],
  )
  // Groceries is already switched on in the live app.
  await db.query(`update public.household_modules set enabled = true where module_key = 'groceries'`)
  await migrateFrom(db, RECIPES_MIGRATION)
  home = (await db.query<{ id: string }>(`select id from public.households where name = 'Nest'`)).rows[0].id
  elsewhere = (await db.query<{ id: string }>(`select id from public.households where name = 'Elsewhere'`)).rows[0].id
})

describe('the Recipes switch', () => {
  test('sits straight after Groceries, switched off, and leaves the other switches alone', async () => {
    const { rows } = await db.query<{ module_key: string; enabled: boolean }>(
      `select module_key, enabled from public.household_modules where household_id = $1 order by sort_order`,
      [home],
    )
    expect(rows).toEqual([
      { module_key: 'groceries', enabled: true },
      { module_key: 'recipes', enabled: false },
      { module_key: 'todos', enabled: false },
      { module_key: 'wishlists', enabled: false },
      { module_key: 'finances', enabled: false },
      { module_key: 'games', enabled: false },
    ])
  })

  test('every household gets one', async () => {
    const { rows } = await db.query(`select 1 from public.household_modules where module_key = 'recipes'`)
    expect(rows).toHaveLength(2)
  })
})

describe('recipes', () => {
  test('a new recipe is filled in with our household and who wrote it', async () => {
    const r = await addRecipe(asDidem)
    expect(r.household_id).toBe(home)
    expect(r.created_by).toBe(DIDEM)
    expect(r.updated_by).toBe(DIDEM)
    expect(r.yield_amount).toBe('1')
    expect(r.yield_unit).toBe('servings')
    expect(r.ingredients).toEqual(LASAGNE_INGREDIENTS)
  })

  test('the app cannot put a recipe in someone else’s household or name someone else as its writer', async () => {
    const r = await addRecipe(asDidem, { household_id: elsewhere, created_by: RADEK })
    expect(r.household_id).toBe(home)
    expect(r.created_by).toBe(DIDEM)
  })

  test('either of us can edit any recipe, and it remembers who changed it last', async () => {
    const r = await addRecipe(asDidem)
    await asRadek(() => db.query(`update public.recipes set title = 'Lasagne for two' where id = $1`, [r.id]))
    const after = await recipe(r.id)
    expect(after?.title).toBe('Lasagne for two')
    expect(after?.created_by).toBe(DIDEM)
    expect(after?.updated_by).toBe(RADEK)
  })

  test('who wrote it and which household it belongs to cannot be changed', async () => {
    const r = await addRecipe(asDidem)
    await expect(
      asRadek(() => db.query(`update public.recipes set created_by = $2 where id = $1`, [r.id, RADEK])),
    ).rejects.toThrow(/permission denied/)
    await expect(
      asRadek(() => db.query(`update public.recipes set household_id = $2 where id = $1`, [r.id, elsewhere])),
    ).rejects.toThrow(/permission denied/)
  })

  test('recipes are archived, not deleted, so Undo can bring them back', async () => {
    const r = await addRecipe(asDidem)
    await expect(asDidem(() => db.query(`delete from public.recipes where id = $1`, [r.id]))).rejects.toThrow(
      /permission denied/,
    )
    await asDidem(() => db.query(`update public.recipes set archived_at = now() where id = $1`, [r.id]))
    expect((await recipe(r.id))?.archived_at).not.toBeNull()
    await asDidem(() => db.query(`update public.recipes set archived_at = null where id = $1`, [r.id]))
    expect((await recipe(r.id))?.archived_at).toBeNull()
  })

  test('a stranger sees none of our recipes and cannot change them', async () => {
    const r = await addRecipe(asDidem)
    const seen = await asStranger(() => db.query(`select id from public.recipes where household_id = $1`, [home]))
    expect(seen.rows).toHaveLength(0)
    const changed = await asStranger(() => db.query(`update public.recipes set title = 'Mine now' where id = $1`, [r.id]))
    expect(changed.affectedRows).toBe(0)
    expect((await recipe(r.id))?.title).toBe('Lasagne')
  })

  test('a stranger’s own recipe lands in their household', async () => {
    const r = await addRecipe(asStranger, { title: 'Their soup' })
    expect(r.household_id).toBe(elsewhere)
    const ours = await asDidem(() => db.query(`select id from public.recipes where id = $1`, [r.id]))
    expect(ours.rows).toHaveLength(0)
  })

  test('"makes 1.2 kg" is a yield too', async () => {
    const r = await addRecipe(asDidem, { title: 'Bread dough', yield_amount: 1.2, yield_unit: 'kg' })
    expect(r.yield_amount).toBe('1.2')
    expect(r.yield_unit).toBe('kg')
    await expect(addRecipe(asDidem, { yield_unit: 'buckets' })).rejects.toThrow(/check/)
    await expect(addRecipe(asDidem, { yield_amount: 0 })).rejects.toThrow(/check/)
  })
})

describe('what a recipe may hold', () => {
  const bad = (ingredients: unknown) => addRecipe(asDidem, { ingredients: JSON.stringify(ingredients) })

  test('ingredients with groups, amounts, units and notes are fine, and so is an empty recipe', async () => {
    await expect(bad(LASAGNE_INGREDIENTS)).resolves.toBeDefined()
    await expect(addRecipe(asDidem, { ingredients: '[]', steps: '[]' })).resolves.toBeDefined()
  })

  test.each([
    ['not a list', { name: 'Salt' }],
    ['an ingredient without a name', [{ amount: 2 }]],
    ['an empty name', [{ name: '  ' }]],
    ['an amount written as text', [{ name: 'Flour', amount: 'lots' }]],
    ['a zero amount', [{ name: 'Flour', amount: 0 }]],
    ['a key the app doesn’t know', [{ name: 'Flour', colour: 'white' }]],
    ['a heading with other things in it', [{ heading: 'Dough', name: 'Flour' }]],
    ['a plain string', ['500 g flour']],
  ])('refuses %s', async (_, ingredients) => {
    await expect(bad(ingredients)).rejects.toThrow(/check/)
  })

  test('steps must be a list of non-empty text', async () => {
    await expect(addRecipe(asDidem, { steps: '["Mix.", ""]' })).rejects.toThrow(/check/)
    await expect(addRecipe(asDidem, { steps: '[1, 2]' })).rejects.toThrow(/check/)
    await expect(addRecipe(asDidem, { steps: '"Mix it all"' })).rejects.toThrow(/check/)
  })

  test('up to 12 short tags', async () => {
    await expect(addRecipe(asDidem, { tags: ['Dinner', 'Quick'] })).resolves.toBeDefined()
    await expect(addRecipe(asDidem, { tags: Array.from({ length: 13 }, (_, i) => `t${i}`) })).rejects.toThrow(/check/)
    await expect(addRecipe(asDidem, { tags: [''] })).rejects.toThrow(/check/)
  })
})

describe('hearts', () => {
  test('each of us hearts a recipe for ourselves', async () => {
    const r = await addRecipe(asDidem)
    await asDidem(() => db.query(`insert into public.recipe_hearts (recipe_id) values ($1)`, [r.id]))
    // Naming someone else is ignored: a heart is always your own.
    await asRadek(() => db.query(`insert into public.recipe_hearts (recipe_id, profile_id) values ($1, $2)`, [r.id, DIDEM]))
    const { rows } = await asDidem(() =>
      db.query<{ profile_id: string; household_id: string }>(
        `select profile_id, household_id from public.recipe_hearts where recipe_id = $1 order by profile_id`,
        [r.id],
      ),
    )
    expect(rows).toEqual([
      { profile_id: RADEK, household_id: home },
      { profile_id: DIDEM, household_id: home },
    ])
  })

  test('you can only take back your own heart', async () => {
    const r = await addRecipe(asDidem)
    await asDidem(() => db.query(`insert into public.recipe_hearts (recipe_id) values ($1)`, [r.id]))
    const byRadek = await asRadek(() => db.query(`delete from public.recipe_hearts where recipe_id = $1`, [r.id]))
    expect(byRadek.affectedRows).toBe(0)
    const byDidem = await asDidem(() => db.query(`delete from public.recipe_hearts where recipe_id = $1`, [r.id]))
    expect(byDidem.affectedRows).toBe(1)
  })

  test('a stranger cannot heart our recipes', async () => {
    const r = await addRecipe(asDidem)
    await expect(
      asStranger(() => db.query(`insert into public.recipe_hearts (recipe_id) values ($1)`, [r.id])),
    ).rejects.toThrow()
  })
})

describe('done cooking', () => {
  test('logs who cooked it, and only they can undo it', async () => {
    const r = await addRecipe(asDidem)
    const { rows } = await asDidem(() =>
      db.query<{ id: string; cooked_by: string; household_id: string }>(
        `insert into public.recipe_cooked (recipe_id, cooked_by) values ($1, $2) returning id, cooked_by, household_id`,
        [r.id, RADEK],
      ),
    )
    expect(rows[0].cooked_by).toBe(DIDEM)
    expect(rows[0].household_id).toBe(home)
    const byRadek = await asRadek(() => db.query(`delete from public.recipe_cooked where id = $1`, [rows[0].id]))
    expect(byRadek.affectedRows).toBe(0)
    const byDidem = await asDidem(() => db.query(`delete from public.recipe_cooked where id = $1`, [rows[0].id]))
    expect(byDidem.affectedRows).toBe(1)
  })

  test('a stranger cannot log cooking on our recipes', async () => {
    const r = await addRecipe(asDidem)
    await expect(
      asStranger(() => db.query(`insert into public.recipe_cooked (recipe_id) values ($1)`, [r.id])),
    ).rejects.toThrow()
  })
})

describe('usually at home', () => {
  const memory = async (key: string, hh = home) =>
    (
      await db.query<{ name: string; section: string; times_added: number; times_skipped: number; usually_at_home: boolean }>(
        `select name, section, times_added, times_skipped, usually_at_home from public.grocery_memory where household_id = $1 and name_key = $2`,
        [hh, key],
      )
    ).rows[0]

  const skip = (who: typeof asDidem, items: unknown[]) =>
    who(() => db.query(`select public.remember_skipped($1)`, [JSON.stringify(items)]))

  test('three skips mark an ingredient as usually at home', async () => {
    await skip(asDidem, [{ name: 'Olive oil', section: 'dry_goods' }])
    expect(await memory('olive oil')).toEqual({
      name: 'Olive oil',
      section: 'dry_goods',
      times_added: 0,
      times_skipped: 1,
      usually_at_home: false,
    })
    await skip(asRadek, [{ name: 'olive  oil' }])
    expect((await memory('olive oil')).usually_at_home).toBe(false)
    await skip(asDidem, [{ name: 'Olive oil' }])
    expect((await memory('olive oil')).usually_at_home).toBe(true)
  })

  test('skipping something we already buy keeps how often we buy it', async () => {
    const list = (await db.query<{ id: string }>(`select id from public.lists where household_id = $1 and kind = 'groceries'`, [home])).rows[0].id
    await asDidem(() => db.query(`insert into public.list_items (list_id, name, section) values ($1, 'Butter', 'dairy')`, [list]))
    await skip(asDidem, [{ name: 'Butter', section: 'other' }])
    expect(await memory('butter')).toMatchObject({ section: 'dairy', times_added: 1, times_skipped: 1 })
  })

  test('the sheet can clear the mark, but not the counts', async () => {
    await asDidem(() => db.query(`update public.grocery_memory set usually_at_home = false where name_key = 'olive oil'`))
    expect((await memory('olive oil')).usually_at_home).toBe(false)
    await expect(
      asDidem(() => db.query(`update public.grocery_memory set times_skipped = 0 where name_key = 'olive oil'`)),
    ).rejects.toThrow(/permission denied/)
  })

  test('a stranger’s skips stay in their own household', async () => {
    await skip(asStranger, [{ name: 'Olive oil' }])
    expect((await memory('olive oil', elsewhere)).times_skipped).toBe(1)
    expect((await memory('olive oil')).times_skipped).toBe(3)
  })

  test('nobody signed out can call it', async () => {
    await expect(skip((fn) => as(null, null, fn), [{ name: 'Salt' }])).rejects.toThrow(/permission denied/)
  })
})

describe('photos', () => {
  const upload = (who: typeof asDidem, name: string) =>
    who(() => db.query(`insert into storage.objects (bucket_id, name) values ('recipe-photos', $1)`, [name]))

  test('the bucket is private and only takes small photos', async () => {
    const { rows } = await db.query(`select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'recipe-photos'`)
    expect(rows).toEqual([{ public: false, file_size_limit: 1048576, allowed_mime_types: ['image/jpeg', 'image/webp'] }])
  })

  test('we upload into our own household’s folder and both of us can see it', async () => {
    await upload(asDidem, `${home}/lasagne-1.jpg`)
    const { rows } = await asRadek(() => db.query(`select name from storage.objects where bucket_id = 'recipe-photos'`))
    expect(rows).toEqual([{ name: `${home}/lasagne-1.jpg` }])
  })

  test('nobody can upload into another household’s folder or see its photos', async () => {
    await expect(upload(asDidem, `${elsewhere}/sneaky.jpg`)).rejects.toThrow(/row-level security/)
    await expect(upload(asDidem, `loose.jpg`)).rejects.toThrow(/row-level security/)
    const { rows } = await asStranger(() => db.query(`select name from storage.objects where bucket_id = 'recipe-photos'`))
    expect(rows).toHaveLength(0)
  })
})

describe('live sync', () => {
  test('recipes, hearts and cooking are sent to open phones', async () => {
    const { rows } = await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables where pubname = 'supabase_realtime' order by tablename`,
    )
    expect(rows.map((r) => r.tablename)).toEqual([
      'coin_entries',
      'game_guesses',
      'game_rounds',
      'list_items',
      'lists',
      'recipe_cooked',
      'recipe_hearts',
      'recipes',
      'room_things',
      'rooms',
    ])
  })
})
