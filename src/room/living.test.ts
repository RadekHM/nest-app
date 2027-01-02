import { describe, expect, test } from 'vitest'
import { MODULES } from '../modules/registry'
import { THINGS, thingByKey } from './catalog'
import { FIRST_ROOM, firstPlace, FREE, furnish, isOut, keepIn, withPaper, withThing, type LivingRoom, type ThingRow } from './living'
import { GROUNDS, WALLS } from './papers'
import { hangAt, viewFor } from './view'

const bought = (item: string, more: Partial<ThingRow> = {}): ThingRow => ({ item, x: 200, y: 500, colours: [], out: true, paid: 100, ...more })
const keys = (living: LivingRoom, spots: string[] = []) => furnish(living, spots).map((p) => p.thing.key)
const all = MODULES.map((m) => m.key)

describe('the catalogue', () => {
  test('every module has furniture from the start', () => {
    for (const { key } of MODULES) expect(THINGS.filter((t) => t.spot === key && FREE.has(t.key)), key).toHaveLength(1)
  })

  test('a colour is only once in a palette, and everything starts where it may stand', () => {
    for (const t of [...THINGS, ...WALLS, ...GROUNDS]) {
      for (const palette of 'zone' in t ? t.colours : [t.colours]) expect(new Set(palette).size, t.key).toBe(palette!.length)
    }
    for (const t of THINGS) expect(keepIn(t, t), t.key).toEqual({ x: t.x, y: t.y })
  })
})

describe('what stands in the room', () => {
  test('at first: what is free, and only the shortcuts of what is switched on', () => {
    expect(keys(FIRST_ROOM, ['games'])).toEqual(['photo', 'window', 'ceiling_lamp', 'rug', 'tv', 'sofa'])
    expect(keys(FIRST_ROOM, all)).toHaveLength(THINGS.filter((t) => FREE.has(t.key)).length)
  })

  test('a new look takes the place of the old one, and putting it away brings the old one back', () => {
    const at = { x: 300, y: 500 }
    let living = withThing(FIRST_ROOM, 'tv', at)
    expect(firstPlace(living, 'retro_tv')).toEqual(at)
    living = withThing(living, 'retro_tv', { paid: 260 })
    expect(isOut(living, 'retro_tv')).toBe(true)
    expect(isOut(living, 'tv')).toBe(false)
    expect(keys(living, ['games'])).toContain('retro_tv')
    expect(keys(living, ['games'])).not.toContain('tv')
    expect(keys(withThing(living, 'retro_tv', { out: false }), ['games'])).toContain('tv')
    expect(keys(withThing(living, 'tv', { out: true }), ['games'])).not.toContain('retro_tv')
  })

  test('what stands further in front is drawn later, and its own colours come along', () => {
    const living = { ...FIRST_ROOM, things: [bought('armchair', { y: 600, colours: ['#112233', '#445566'] }), bought('plant', { y: 450 })] }
    const things = furnish(living, [])
    expect(things.map((p) => p.thing.key).slice(-3)).toEqual(['plant', 'sofa', 'armchair'])
    expect(things.at(-1)).toMatchObject({ y: 600, colour: '#112233', accent: '#445566' })
    expect(things.at(-3)!.colour).toBe(thingByKey('plant')!.colours[0][0])
  })

  test('a thing this version does not know is left out', () => {
    expect(keys({ ...FIRST_ROOM, things: [bought('rocket')] })).not.toContain('rocket')
  })

  test('wallpaper goes on the wall, and a floor on the floor', () => {
    expect(withPaper(FIRST_ROOM, 'hearts', '#abcdef')).toMatchObject({ wall: 'hearts', wall_colour: '#abcdef', ground: 'planks' })
    expect(withPaper(FIRST_ROOM, 'tiles', null)).toMatchObject({ wall: 'plain', ground: 'tiles' })
  })
})

test('things stay on their own wall or floor, and in sight', () => {
  const far = { x: 999, y: 999 }
  expect(keepIn(thingByKey('pinboard')!, far)).toEqual({ x: 336, y: 410 })
  expect(keepIn(thingByKey('sofa')!, far)).toEqual({ x: 318, y: 604 })
  expect(keepIn(thingByKey('sofa')!, { x: -50, y: 0 })).toEqual({ x: 82, y: 442 })
  for (const [w, h] of [[320, 480], [360, 640], [412, 915]]) {
    const view = viewFor(w, h, 94)
    for (const t of THINGS.filter((t) => t.zone === 'ceiling')) expect(hangAt(view, t.h) - t.h).toBeGreaterThanOrEqual(view.y)
  }
})
