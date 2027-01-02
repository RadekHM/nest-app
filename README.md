# Nest

A private, phone-first home organizer for two: lists, to-dos, wish lists and
monthly finances in NOK. Installed from the browser to the home screen (PWA).

Live app: https://radekhm.github.io/nest-app/

## Stack

| Part | Choice |
| --- | --- |
| Frontend | React + TypeScript + Vite, installable PWA (`vite-plugin-pwa`) |
| Hosting | GitHub Pages, deployed by GitHub Actions on every merge to `main` |
| Backend | Supabase (Postgres with row-level security, Auth, Realtime, Edge Functions) |
| Tests | Vitest + Testing Library |

## Local development

```sh
cp .env.example .env.local
npm install
npm run dev
```

Checks run in CI on every pull request:

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

## How the app is laid out

- `src/lib/api.ts` is the only place that talks to Supabase. Screens use
  `useNest()` / `useReady()` from `src/lib/nest-context.ts`, and tests swap
  the API for an in-memory fake (`src/test/fakeApi.ts`).
- `src/room/` is our living room (Home). `catalog.ts` lists everything that can
  stand in it, `papers.ts` the wallpapers and floors. Prices are in the
  database (`shop_items`), under the same keys.
- `src/modules/registry.tsx` lists every module once (key, name, colours,
  icon, screen). Home, the All screen and the bottom bar all read from it.
  The on/off switch for each key lives in the `household_modules` table.
- The bottom bar always has five spots: Home, two personal pins, All and Us.
- Routes are hash URLs (`#/`, `#/all`, `#/us`, `#/m/<module>`), so they work
  on GitHub Pages without server rewrites.

## Database

Schema changes live in `supabase/migrations/` as numbered SQL files and are
reviewed in pull requests. When a migration reaches `main`, the "Apply
database migrations" workflow runs it on the Supabase project (each file runs
once). On a pull request the same workflow does a dry run that lists what
merging would apply.

`supabase/tests/` runs every migration in an in-memory Postgres (PGlite) with
a small stand-in for Supabase's `auth` schema and checks the row-level
security rules for each kind of user. They run with `npm test`.

Edge Functions live in `supabase/functions/`. `admin` handles the actions that
need the secret key (creating accounts, renaming people, setting passwords,
disabling accounts) and only answers signed-in admins. It is deployed with the
Supabase connector after a change merges (it is not deployed by a workflow).

The admin panel is in the app under Us → Run the nest: module switches,
people and logged-in devices.

## Secrets

`.env.production` holds only public values (the project URL and the
publishable key). Access to data is enforced by row-level security. The secret
key and the database password are never committed.

## Workflows

- **CI**: lint, type check, tests and build on every pull request.
- **Deploy**: builds and publishes to GitHub Pages on every push to `main`.
- **Apply database migrations**: runs new migrations on Supabase when they
  reach `main` (dry run on pull requests). Uses `SUPABASE_DB_URL`.
- **Keep Supabase awake**: calls `public.ping()` twice a week so the free
  project never pauses.
- **Back up the database**: weekly `pg_dump`, gzipped and encrypted with
  `BACKUP_PASSPHRASE`, kept 90 days as a workflow artifact. Needs the
  `SUPABASE_DB_URL` (Session pooler connection string) and `BACKUP_PASSPHRASE`
  repository secrets.
- **Smoke check the live app**: after every deploy and every Monday, opens the
  live app in a phone-sized browser (login screen, install, offline, wrong
  password message, no browser errors) and checks from outside that strangers
  can't read anything and sign-ups are off. It never logs in. Run it by hand
  any time with `node scripts/smoke.mjs` (needs Playwright).
