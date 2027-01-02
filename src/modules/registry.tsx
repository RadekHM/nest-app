// Every module registers itself here once. The bottom bar, the room and All read
// from this list, and the database's household_modules table holds the on/off
// switch for each key. To add a module: add an entry here and a row for its
// key in a migration.
import type { ReactNode } from 'react'
import type { Route } from '../lib/route'
import { Basket, Bookcase, Gifts, PiggyBank, Pinboard, Tv } from '../room/pieces'
import type { ModulePiece } from '../room/types'
import { Games } from './games/Games'
import { GamesBlurb } from './games/GamesBlurb'
import { useGamesNews } from './games/useGamesToday'
import { Groceries } from './groceries/Groceries'
import { GroceriesBlurb } from './groceries/GroceriesBlurb'
import { useGroceriesNews } from './groceries/useToGet'
import { Recipes } from './recipes/Recipes'
import { RecipesBlurb } from './recipes/RecipesBlurb'
import { useRecipesNews } from './recipes/useRecipeCount'
import { Todos } from './todos/Todos'
import { TodosBlurb } from './todos/TodosBlurb'
import { useTodosNews } from './todos/useTodayCounts'
import { Wishes } from './wishes/Wishes'
import { WishesBlurb } from './wishes/WishesBlurb'
import { useWishesNews } from './wishes/useWishesNews'

/**
 * One kind of event a module can notify about (see the push notifications
 * plan). The database trigger that queues it uses the same kind and level,
 * so keep the two in step.
 */
export interface NotificationKind {
  /** The module key, a dot and the kind: 'groceries.added'. */
  kind: string
  /** Plain words for Us → Notifications: 'A job for you'. */
  label: string
  /**
   * now: right away; bundled: joined with others after a few quiet minutes;
   * summary: in the 22:00 push; morning: in the 10:00 push; at: at its own
   * time (morning and at are only on or off).
   */
  level: 'now' | 'bundled' | 'summary' | 'morning' | 'at'
}

export interface ModuleDef {
  key: string
  name: string
  /** One short line under the name in Everything. */
  blurb: string
  /** Optional live version of the blurb, e.g. "3 things to get". */
  Blurb?: () => ReactNode
  /** The furniture in our living room (Home) that opens it. */
  piece: ModulePiece
  /** Its colours: background, and the ink used for the icon. */
  tint: string
  ink: string
  icon: ReactNode
  /**
   * The module's screen. Undefined until the module is built. `sub` is the
   * page inside the module (#/m/recipes/<id>/edit gives ['<id>', 'edit']).
   */
  Screen?: (props: { sub: string[]; go: (to: Route) => void }) => ReactNode
  /** What this module can notify about. Each person can switch the module off in Us. */
  notifications?: NotificationKind[]
}

const svg = (ink: string, paths: ReactNode) => (
  <svg
    width="28"
    height="28"
    viewBox="0 0 24 24"
    fill="none"
    stroke={ink}
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {paths}
  </svg>
)

export const MODULES: ModuleDef[] = [
  {
    key: 'groceries',
    name: 'Groceries',
    blurb: 'What we need from the shop',
    Blurb: GroceriesBlurb,
    Screen: Groceries,
    notifications: [
      { kind: 'groceries.done', label: 'Someone is done shopping', level: 'bundled' },
      { kind: 'groceries.while_shopping', label: 'Things added while you shop', level: 'now' },
      { kind: 'groceries.added', label: 'Things added to a list', level: 'bundled' },
    ],
    piece: {
      name: 'Shopping basket',
      Art: Basket,
      useNews: useGroceriesNews,
      colour: '#6fa39b',
      w: 82,
      h: 96,
      x: 60,
      y: 584,
    },
    tint: 'var(--mint)',
    ink: 'var(--mint-ink)',
    icon: svg(
      'currentColor',
      <>
        <path d="M5 9h14l-1.5 10a2 2 0 0 1-2 1.7h-7a2 2 0 0 1-2-1.7Z" />
        <path d="M9 9V7a3 3 0 0 1 6 0v2" />
        <path d="M9.5 13v4M14.5 13v4" />
      </>,
    ),
  },
  {
    key: 'recipes',
    name: 'Recipes',
    blurb: 'Our recipe book',
    Blurb: RecipesBlurb,
    Screen: Recipes,
    notifications: [
      { kind: 'recipes.added', label: 'A new recipe', level: 'summary' },
      { kind: 'recipes.hearted', label: 'Someone loved your recipe', level: 'summary' },
      { kind: 'recipes.cooked', label: 'Someone cooked your recipe', level: 'summary' },
    ],
    piece: {
      name: 'Bookcase',
      Art: Bookcase,
      useNews: useRecipesNews,
      colour: '#a97142',
      w: 92,
      h: 196,
      x: 56,
      y: 464,
    },
    tint: 'var(--butter)',
    ink: 'var(--butter-ink)',
    icon: svg(
      'currentColor',
      <>
        <path d="M7 10a5 5 0 0 1 2.6-4.4 3.5 3.5 0 0 1 4.8 0A5 5 0 0 1 17 10a3 3 0 0 1-1 5.8H8A3 3 0 0 1 7 10Z" />
        <path d="M8 16v3a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1v-3" />
      </>,
    ),
  },
  {
    key: 'todos',
    name: 'To-dos',
    blurb: 'Jobs around the house',
    Blurb: TodosBlurb,
    Screen: Todos,
    notifications: [
      { kind: 'todos.assigned', label: 'A job for you', level: 'now' },
      { kind: 'todos.turn', label: 'Your turn on a chore', level: 'now' },
      { kind: 'todos.today', label: "Today's jobs, at 10:00", level: 'morning' },
      { kind: 'todos.added', label: 'A job for either of us', level: 'summary' },
      { kind: 'todos.finished', label: 'A job you added is done', level: 'summary' },
    ],
    piece: {
      name: 'Pinboard',
      Art: Pinboard,
      useNews: useTodosNews,
      colour: '#8a5a2b',
      w: 124,
      h: 88,
      x: 304,
      y: 256,
      perches: [[36, -87]],
    },
    tint: 'var(--peach)',
    ink: 'var(--peach-ink)',
    icon: svg(
      'currentColor',
      <>
        <rect x="4" y="4" width="16" height="16" rx="5" />
        <path d="m8.5 12 2.5 2.5 4.5-5" />
      </>,
    ),
  },
  {
    key: 'wishlists',
    name: 'Wishes',
    blurb: 'Gift ideas and dreams',
    Blurb: WishesBlurb,
    Screen: Wishes,
    notifications: [
      { kind: 'wishlists.added', label: 'A new wish on their shelf', level: 'summary' },
      { kind: 'wishlists.ours', label: 'A new wish for Ours', level: 'summary' },
      { kind: 'wishlists.tomorrow', label: 'A special day tomorrow', level: 'summary' },
      { kind: 'wishlists.today', label: 'The day itself, at 09:00', level: 'at' },
    ],
    piece: {
      name: 'Gifts',
      Art: Gifts,
      useNews: useWishesNews,
      colour: '#8c7bbf',
      w: 92,
      h: 58,
      x: 338,
      y: 584,
      perches: [[28, -32]],
    },
    tint: 'var(--lilac)',
    ink: 'var(--lilac-ink)',
    icon: svg('currentColor', <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10Z" />),
  },
  {
    key: 'finances',
    name: 'Money',
    blurb: 'Income, bills and savings',
    piece: {
      name: 'Piggy bank',
      Art: PiggyBank,
      colour: '#e9a5b0',
      w: 66,
      h: 54,
      x: 132,
      y: 522,
    },
    tint: 'var(--sky)',
    ink: 'var(--sky-ink)',
    icon: svg(
      'currentColor',
      <>
        <rect x="3" y="6" width="18" height="13" rx="4" />
        <path d="M3 10h18M7 15h3" />
      </>,
    ),
  },
  {
    key: 'games',
    name: 'Games',
    blurb: 'Little games for the two of us',
    Blurb: GamesBlurb,
    Screen: Games,
    notifications: [
      { kind: 'games.drawing', label: 'A drawing for you to guess', level: 'bundled' },
      { kind: 'games.guessed', label: 'Your drawing was guessed', level: 'bundled' },
      { kind: 'games.champ_solved', label: 'Daily Champ solved before you', level: 'bundled' },
      { kind: 'games.today', label: "Today's games, at 10:00", level: 'morning' },
      { kind: 'games.reminder', label: 'Doodle not done yet, at 21:00', level: 'at' },
      { kind: 'games.champ_result', label: 'Who won Daily Champ', level: 'summary' },
    ],
    piece: {
      name: 'TV',
      Art: Tv,
      useNews: useGamesNews,
      colour: '#b98250',
      w: 116,
      h: 118,
      x: 332,
      y: 466,
      perches: [[-22, -115]],
      glow: { x: 0, y: -82, r: 80 },
    },
    tint: 'var(--butter)',
    ink: 'var(--butter-ink)',
    icon: svg(
      'currentColor',
      <>
        <rect x="4" y="4" width="16" height="16" rx="4" />
        <circle cx="9" cy="9" r="1.2" fill="currentColor" />
        <circle cx="15" cy="15" r="1.2" fill="currentColor" />
        <circle cx="15" cy="9" r="1.2" fill="currentColor" />
        <circle cx="9" cy="15" r="1.2" fill="currentColor" />
      </>,
    ),
  },
]

export function moduleByKey(key: string): ModuleDef | undefined {
  return MODULES.find((m) => m.key === key)
}
