-- Lets the app show which accounts are switched off.
--
-- Disabling itself happens in the `admin` Edge Function (a Supabase Auth ban,
-- which also blocks new logins). This column mirrors it so the admin panel
-- can show it. Only the Edge Function (secret key) changes it: signed-in
-- users have no update grant on this column.
alter table public.profiles
  add column disabled boolean not null default false;
