// Shared by the database tests: a small stand-in for the parts of Supabase
// the migrations rely on (roles, the `auth` and `storage` schemas, the
// Realtime publication), and a way to run queries as a given user.
import type { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const MIGRATIONS = join(__dirname, '..', 'migrations')

export const SUPABASE_STANDIN = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  grant usage on schema public to anon, authenticated, service_role;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  create publication supabase_realtime;

  create table auth.users (
    id uuid primary key,
    email text,
    raw_user_meta_data jsonb not null default '{}'
  );
  create table auth.sessions (
    id uuid primary key,
    user_id uuid not null references auth.users (id) on delete cascade,
    created_at timestamptz default now(),
    updated_at timestamptz default now(),
    refreshed_at timestamp,
    user_agent text
  );
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;

  -- Storage keeps files as rows in storage.objects, named by their path.
  create schema storage;
  grant usage on schema storage to anon, authenticated, service_role;
  create table storage.buckets (
    id text primary key,
    name text not null,
    public boolean default false,
    file_size_limit bigint,
    allowed_mime_types text[]
  );
  create table storage.objects (
    id uuid primary key default gen_random_uuid(),
    bucket_id text references storage.buckets (id),
    name text,
    owner uuid default auth.uid()
  );
  alter table storage.objects enable row level security;
  grant all on storage.objects to authenticated;
  grant select on storage.buckets to authenticated;
  -- The folders of a path: 'a/b/photo.jpg' gives {a,b}.
  create function storage.foldername(name text) returns text[] language sql immutable as $$
    select (string_to_array(name, '/'))[1:cardinality(string_to_array(name, '/')) - 1]
  $$;
`

/**
 * Sets up the stand-in and runs the migrations in order: all of them, or only
 * those before `until` (a file name), to test upgrading a database that
 * already has data in it.
 */
export async function migrate(db: PGlite, until?: string) {
  await db.exec(SUPABASE_STANDIN)
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (until && file >= until) break
    await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
}

/** Runs the migrations from `from` (a file name) onwards. */
export async function migrateFrom(db: PGlite, from: string) {
  for (const file of readdirSync(MIGRATIONS).sort()) {
    if (file >= from) await db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'))
  }
}

/** Runs `fn` as a signed-in user (or a logged-out visitor when `user` is null). */
export function actAs(db: PGlite) {
  return async function as<T>(user: string | null, session: string | null, fn: () => Promise<T>): Promise<T> {
    const claims = user ? JSON.stringify({ sub: user, session_id: session, role: 'authenticated' }) : ''
    await db.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claims', $2, false)`, [
      user ?? '',
      claims,
    ])
    await db.exec(`set role ${user ? 'authenticated' : 'anon'}`)
    try {
      return await fn()
    } finally {
      await db.exec('reset role')
    }
  }
}
