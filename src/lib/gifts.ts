// The Gifts tab in Wishes: presents we're thinking of for people outside the
// app, like Mum or a friend. Like the Ours shelf, but each gift says who it's
// for, and maybe which occasion. Plain functions; the screen is Gifts.tsx.
import type { Occasion, Rates } from './api'
import type { ListItem } from './live-list'
import { daysUntil, SOON_DAYS, totalOf, totalText, upcoming, whenText } from './wishes'

export const NAME_MAX = 40

/** "  Mum   and Dad " → "Mum and Dad"; null when empty. */
export function tidyName(name: string | null | undefined): string | null {
  const t = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX).trim()
  return t || null
}

const key = (name: string) => name.toLocaleLowerCase('en')

/**
 * The names we've bought for before, to pick from: the ones used most
 * first, then the newest. "mum" and "Mum" count as one, spelled as last typed.
 */
export function peopleOf(items: Pick<ListItem, 'gift_for' | 'created_at'>[]): string[] {
  const seen = new Map<string, { name: string; count: number; last: string }>()
  for (const i of items) {
    if (!i.gift_for) continue
    const k = key(i.gift_for)
    const was = seen.get(k)
    if (!was) seen.set(k, { name: i.gift_for, count: 1, last: i.created_at })
    else {
      was.count += 1
      if (i.created_at >= was.last) {
        was.last = i.created_at
        was.name = i.gift_for
      }
    }
  }
  return [...seen.values()].sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : -1)).map((p) => p.name)
}

export interface PersonGroup<T> {
  /** Who it's for, or null for gifts nobody is picked for yet. */
  person: string | null
  gifts: T[]
  /** "About 650 kr", or null when nothing has a price. */
  total: string | null
}

/** Open gifts by who they're for, A to Z, the undecided ones last. */
export function groupByPerson<T extends Pick<ListItem, 'gift_for' | 'price' | 'currency'>>(gifts: T[], rates: Rates): PersonGroup<T>[] {
  const groups = new Map<string, PersonGroup<T>>()
  for (const g of gifts) {
    const k = g.gift_for ? key(g.gift_for) : ''
    const group = groups.get(k) ?? { person: g.gift_for, gifts: [], total: null }
    group.gifts.push(g)
    groups.set(k, group)
  }
  for (const group of groups.values()) group.total = totalText(totalOf(group.gifts, rates))
  return [...groups.values()].sort((a, b) =>
    a.person === null ? 1 : b.person === null ? -1 : a.person.localeCompare(b.person, 'en', { sensitivity: 'base' }),
  )
}

/** "Mum and Dad" → "MD", "Ole" → "O": the round badge by a person's group. */
export function initialsOf(name: string): string {
  const words = name.split(' ').filter((w) => /^\p{L}/u.test(w) && !/^(and|og|&)$/i.test(w))
  return words
    .slice(0, 2)
    .map((w) => w[0].toLocaleUpperCase('en'))
    .join('')
}

/** "5 gifts for 3 people · About 2 400 kr". */
export function giftsLead(open: Pick<ListItem, 'gift_for' | 'price' | 'currency'>[], rates: Rates): string {
  if (!open.length) return 'Presents for the people we love'
  const people = new Set(open.filter((g) => g.gift_for).map((g) => key(g.gift_for as string))).size
  const total = totalText(totalOf(open, rates))
  const gifts = `${open.length} ${open.length === 1 ? 'gift' : 'gifts'}`
  const forWhom = people ? ` for ${people} ${people === 1 ? 'person' : 'people'}` : ''
  return `${gifts}${forWhom}${total ? ` · ${total}` : ''}`
}

/**
 * The next occasion that has gifts still to buy, when it's close:
 * "Christmas in 23 days: 3 people still to buy for".
 */
export function nextOccasion(
  open: Pick<ListItem, 'gift_for' | 'occasion_id'>[],
  occasions: Occasion[],
  today: Date,
  soonDays = SOON_DAYS,
): { occasion: Occasion; text: string } | null {
  for (const o of upcoming(occasions, today)) {
    if (daysUntil(o, today) > soonDays) return null
    const gifts = open.filter((g) => g.occasion_id === o.id)
    if (!gifts.length) continue
    const people = new Set(gifts.map((g) => (g.gift_for ? key(g.gift_for) : ''))).size
    const left = people > 1 ? `${people} people still to buy for` : `${gifts.length} ${gifts.length === 1 ? 'gift' : 'gifts'} still to buy`
    return { occasion: o, text: `${o.name} ${whenText(o, today)}: ${left}` }
  }
  return null
}

export const nextOccasionText = (...args: Parameters<typeof nextOccasion>) => nextOccasion(...args)?.text ?? null

/** The word in Everything on Gifts: "3 gifts to buy". */
export function giftsBlurb(open: number): string | null {
  return open ? `${open} ${open === 1 ? 'gift' : 'gifts'} to buy` : null
}
