// @vitest-environment node
//
// Supabase refuses an UPDATE or DELETE without a WHERE when it comes from the
// app (the pg_safeupdate guard), even inside our own functions. The test
// database doesn't have that guard, so a missing WHERE only shows up on the
// phone: that's how the Daily Champ roster sync failed for a month. This
// reads every function as the migrations leave it and checks each UPDATE and
// DELETE has one.
import { PGlite } from '@electric-sql/pglite'
import { beforeAll, expect, test } from 'vitest'
import { migrate } from './standin'

let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await migrate(db)
})

/** The UPDATE and DELETE statements in a function body that have no WHERE. */
export function unguarded(body: string): string[] {
  const code = body
    .replace(/--[^\n]*/g, '')
    .replace(/'(?:[^']|'')*'/g, "''")
    .toLowerCase()
  const found: string[] = []
  const starts = /\b(update\s+(?:only\s+)?[a-z_.]+(?:\s+(?:as\s+)?[a-z_]+)?\s+set\b|delete\s+from\b)/g
  for (const m of code.matchAll(starts)) {
    const before = code.slice(Math.max(0, m.index - 12), m.index)
    // "on conflict ... do update set" changes only the clashing row.
    if (/\bdo\s+$/.test(before)) continue
    const end = code.indexOf(';', m.index)
    const statement = code.slice(m.index, end < 0 ? undefined : end)
    if (!/\bwhere\b/.test(statement)) found.push(statement.replace(/\s+/g, ' ').trim())
  }
  return found
}

test('the check itself spots a missing WHERE', () => {
  expect(unguarded('update public.champ_meta set dd_version = version, synced_at = now();')).toHaveLength(1)
  expect(unguarded('update public.champ_meta set dd_version = version where id;')).toEqual([])
  expect(unguarded('delete from public.x;')).toHaveLength(1)
  expect(unguarded("insert into t values (1) on conflict (id) do update set n = 2;")).toEqual([])
  expect(unguarded("-- update t set a = 1;\nselect 'update t set a = 1;';")).toEqual([])
})

test('every UPDATE and DELETE in our functions says which rows', async () => {
  const { rows } = await db.query<{ name: string; body: string }>(
    `select p.proname as name, p.prosrc as body
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prolang in (select oid from pg_language where lanname in ('sql', 'plpgsql'))`,
  )
  expect(rows.length).toBeGreaterThan(50)
  const bad = rows.flatMap((r) => unguarded(r.body).map((s) => `${r.name}: ${s}`))
  expect(bad).toEqual([])
})
