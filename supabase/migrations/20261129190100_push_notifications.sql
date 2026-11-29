-- Push notifications, part 1: which devices get notifications, and each
-- person's on/off choices per module. The queue, the bundling and the
-- every-minute job come in part 2.

-- One row per device that has notifications turned on. A subscription belongs
-- to the login session that turned it on: when that phone is logged out (by
-- its owner or by the admin), the session is gone and nothing is sent to it.
create table public.push_subscriptions (
  -- The push service's address for this browser. Unique per browser install.
  endpoint text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  session_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  household_id uuid not null references public.households (id) on delete cascade,
  -- The browser's encryption keys (public, base64url).
  p256dh text not null check (char_length(p256dh) between 80 and 100),
  auth text not null check (char_length(auth) between 16 and 32),
  user_agent text check (char_length(user_agent) <= 400),
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  -- Failed sends in a row; the sender gives up on a device after many.
  failures integer not null default 0
);

create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

create policy "people see their own devices' notifications" on public.push_subscriptions
  for select to authenticated using (user_id = (select auth.uid()));

create policy "people turn off their own devices' notifications" on public.push_subscriptions
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- Turns notifications on for the device in your hand. If this browser was
-- turned on before (perhaps by someone else who was logged in on it), it now
-- belongs to you and this login session.
create or replace function public.save_push_subscription(
  p_endpoint text,
  p_p256dh text,
  p_auth text,
  p_user_agent text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  sid uuid := nullif(auth.jwt() ->> 'session_id', '')::uuid;
begin
  if me is null or sid is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;

  delete from public.push_subscriptions where endpoint = p_endpoint;
  insert into public.push_subscriptions (endpoint, session_id, user_id, household_id, p256dh, auth, user_agent)
  values (p_endpoint, sid, me, public.my_household(), p_p256dh, p_auth, left(p_user_agent, 400));
end;
$$;

-- Where to send a person's notifications: their devices whose login session
-- still exists, for people whose account is switched on. Only the sender
-- (the notify Edge Function, with the service key) may ask.
create or replace function public.push_targets(p_users uuid[])
returns table (endpoint text, p256dh text, auth text, user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select ps.endpoint, ps.p256dh, ps.auth, ps.user_id
  from public.push_subscriptions ps
  join auth.sessions s on s.id = ps.session_id
  join public.profiles p on p.id = ps.user_id
  where ps.user_id = any (p_users)
    and not p.disabled
$$;

revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;
revoke all on function public.push_targets(uuid[]) from public, anon, authenticated;
grant execute on function public.push_targets(uuid[]) to service_role;

-- Each person's choices. `scope` is a module key ("groceries"), or later a
-- module key and a kind ("groceries.added"). No row means on.
create table public.notification_prefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  scope text not null check (scope ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)?$' and char_length(scope) <= 60),
  level text not null check (level in ('on', 'summary', 'off')),
  updated_at timestamptz not null default now(),
  primary key (user_id, scope)
);

alter table public.notification_prefs enable row level security;

create policy "people read their own notification choices" on public.notification_prefs
  for select to authenticated using (user_id = (select auth.uid()));

create policy "people make their own notification choices" on public.notification_prefs
  for insert to authenticated with check (user_id = (select auth.uid()));

create policy "people change their own notification choices" on public.notification_prefs
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "people clear their own notification choices" on public.notification_prefs
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.notification_prefs from anon, authenticated;
grant select, insert, update, delete on public.notification_prefs to authenticated;
