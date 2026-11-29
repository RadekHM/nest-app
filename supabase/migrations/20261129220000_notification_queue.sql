-- Push notifications, part 2: the queue that keeps Nest calm.
--
-- Modules never send a push themselves. A database trigger calls
-- public.notify(), which puts an event in the queue for each person it's for
-- (never the person who did it), after checking their choices in Us. Every
-- minute a job looks at the queue and wakes the notify Edge Function only
-- when something is ready. The function takes the ready bundles, writes the
-- words and sends them.
--
-- The rules (Radek, 29 Nov):
-- - "now" events go out at the next minute; "bundled" ones after 5 quiet
--   minutes; "gather" ones after 10 quiet minutes; neither waits more than
--   100 minutes. Events with the same topic for the same person join into
--   one push.
-- - Quiet hours 00:00 to 10:00 (Oslo). Whatever waited overnight goes out in
--   one morning push at 10:00, together with each module's "today" lines.
-- - At most 10 pushes per person per day (the day starts at 10:00). The rest
--   waits for the next morning push, which doesn't count.
-- - "summary" events wait for one evening push at 22:00.
-- - Nothing is pushed while Nest is open on your phone: you see it there.
-- - "at" events go out at their own time, even in quiet hours (a special
--   day's 09:00 greeting).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.notification_events (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  recipient uuid not null references public.profiles (id) on delete cascade,
  -- Who did it, for "Didem added ...". Empty when Nest itself did it.
  actor uuid references public.profiles (id) on delete set null,
  module text not null check (module ~ '^[a-z][a-z0-9_]*$'),
  kind text not null check (kind ~ '^[a-z][a-z0-9_]*$'),
  -- Events with the same topic for the same person go out as one push.
  topic text not null check (char_length(topic) <= 100),
  mode text not null check (mode in ('now', 'bundled', 'gather', 'summary', 'morning', 'at')),
  data jsonb not null default '{}',
  -- Only for mode 'at': when it goes out.
  send_at timestamptz,
  created_at timestamptz not null default now(),
  -- Set when a push (or the open app) has taken it.
  taken_at timestamptz,
  log_id bigint,
  constraint notification_events_at check ((mode = 'at') = (send_at is not null))
);

create index notification_events_waiting_idx on public.notification_events (recipient, topic) where taken_at is null;
create index notification_events_household_idx on public.notification_events (household_id);
create index notification_events_actor_idx on public.notification_events (actor);
create index notification_events_created_idx on public.notification_events (created_at);

-- Every push sent (or tried), kept 30 days: it counts towards the daily
-- limit and helps when something didn't arrive.
create table public.notification_log (
  id bigint generated always as identity primary key,
  recipient uuid not null references public.profiles (id) on delete cascade,
  push_kind text not null check (push_kind in ('bundle', 'morning', 'evening', 'at')),
  topic text not null,
  events integer not null,
  -- Bundles count towards the 10 a day; the morning, evening and "at" pushes don't.
  counts boolean not null,
  -- pending until the sender says: sent, no_device, failed, or seen (Nest was open).
  outcome text not null default 'pending' check (outcome in ('pending', 'sent', 'no_device', 'failed', 'seen')),
  created_at timestamptz not null default now()
);

create index notification_log_recipient_idx on public.notification_log (recipient, created_at);
create index notification_log_created_idx on public.notification_log (created_at);

-- When each fixed push last ran, so it runs once a day.
create table public.notification_runs (
  day date not null,
  what text not null check (what in ('morning', 'evening')),
  ran_at timestamptz not null default now(),
  primary key (day, what)
);

-- When Nest was last open in front of each person (the app says so every minute).
create table public.app_presence (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  seen_at timestamptz not null default now()
);

-- Nobody reads these through the API: only the functions below and the
-- notify Edge Function (with the service key) do.
alter table public.notification_events enable row level security;
alter table public.notification_log enable row level security;
alter table public.notification_runs enable row level security;
alter table public.app_presence enable row level security;
revoke all on public.notification_events, public.notification_log, public.notification_runs, public.app_presence
  from anon, authenticated;

-- The day's fixed runs from before this migration shouldn't fire late the
-- first evening: mark today's as done if their time has already passed.
insert into public.notification_runs (day, what)
select (now() at time zone 'Europe/Oslo')::date, w
from (values ('morning', time '10:00'), ('evening', time '22:00')) as v (w, t)
where (now() at time zone 'Europe/Oslo')::time >= v.t;

-- ---------------------------------------------------------------------------
-- Time helpers (Oslo time; every function takes "now" so tests can move it)
-- ---------------------------------------------------------------------------

-- 00:00 to 10:00 in Oslo.
create or replace function public.notify_quiet(p_now timestamptz)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select (p_now at time zone 'Europe/Oslo')::time < time '10:00'
$$;

-- When the current notification day started: the last 10:00 in Oslo.
create or replace function public.notify_day_start(p_now timestamptz)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select case
    when (p_now at time zone 'Europe/Oslo')::time >= time '10:00'
      then ((p_now at time zone 'Europe/Oslo')::date + time '10:00') at time zone 'Europe/Oslo'
    else ((p_now at time zone 'Europe/Oslo')::date - 1 + time '10:00') at time zone 'Europe/Oslo'
  end
$$;

-- ---------------------------------------------------------------------------
-- notify(): how modules put something in the queue
-- ---------------------------------------------------------------------------

-- For each recipient (skipping whoever did it, switched-off accounts and
-- modules the household switched off), looks up their choice for
-- "module.kind", then for the whole module: off drops it, summary moves it
-- to the evening push, on keeps the module's own mode (and turns a
-- summary-by-default kind into a bundled one). Fixed-time modes (morning,
-- at) are only ever dropped by "off".
create or replace function public.notify(
  p_recipients uuid[],
  p_module text,
  p_kind text,
  p_mode text,
  p_data jsonb default '{}',
  p_topic text default null,
  p_send_at timestamptz default null,
  p_actor uuid default auth.uid()
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  lvl text;
  mode text;
  added integer := 0;
begin
  for r in
    select p.id, p.household_id
    from public.profiles p
    where p.id = any (p_recipients)
      and p.id is distinct from p_actor
      and not p.disabled
      and exists (
        select 1 from public.household_modules m
        where m.household_id = p.household_id and m.module_key = p_module and m.enabled
      )
  loop
    select coalesce(
      (select level from public.notification_prefs where user_id = r.id and scope = p_module || '.' || p_kind),
      (select level from public.notification_prefs where user_id = r.id and scope = p_module),
      'default'
    ) into lvl;

    mode := case
      when lvl = 'off' then null
      when p_mode in ('morning', 'at') then p_mode
      when lvl = 'summary' then 'summary'
      when lvl = 'on' and p_mode = 'summary' then 'bundled'
      else p_mode
    end;
    continue when mode is null;

    insert into public.notification_events (household_id, recipient, actor, module, kind, topic, mode, data, send_at)
    values (r.household_id, r.id, p_actor, p_module, p_kind, coalesce(p_topic, p_module || '.' || p_kind), mode, p_data,
            case when mode = 'at' then p_send_at end);
    added := added + 1;
  end loop;
  return added;
end;
$$;

-- Everyone else in a household (for "either of us" jobs and the like).
create or replace function public.household_others(p_household uuid, p_me uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(id), '{}') from public.profiles
  where household_id = p_household and id is distinct from p_me and not disabled
$$;

-- The app says "I'm open" about once a minute while it's on screen.
create or replace function public.nest_is_open()
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.app_presence (user_id, seen_at)
  select auth.uid(), now() where auth.uid() is not null
  on conflict (user_id) do update set seen_at = excluded.seen_at
$$;

-- ---------------------------------------------------------------------------
-- What's ready
-- ---------------------------------------------------------------------------

-- Bundles that are ready to go now: one row per person and topic.
create or replace function public.notify_ready_groups(p_now timestamptz)
returns table (recipient uuid, topic text, ids bigint[])
language sql
stable
security definer
set search_path = ''
as $$
  with waiting as (
    select e.recipient, e.topic, array_agg(e.id order by e.id) as ids,
           min(e.created_at) as first_at, max(e.created_at) as last_at,
           bool_or(e.mode = 'now') as has_now, bool_or(e.mode = 'gather') as has_gather
    from public.notification_events e
    where e.taken_at is null and e.mode in ('now', 'bundled', 'gather') and e.created_at <= p_now
    group by e.recipient, e.topic
  )
  select w.recipient, w.topic, w.ids
  from waiting w
  where not public.notify_quiet(p_now)
    and (
      w.has_now
      or w.first_at <= p_now - interval '100 minutes'
      or w.last_at <= p_now - case when w.has_gather then interval '10 minutes' else interval '5 minutes' end
    )
    and (
      select count(*) from public.notification_log l
      where l.recipient = w.recipient and l.counts and l.outcome <> 'seen'
        and l.created_at >= public.notify_day_start(p_now)
    ) < 10
$$;

-- Is a fixed push due? Only within two hours of its time, so a job that was
-- down for a while doesn't send yesterday's morning at teatime.
create or replace function public.notify_run_due(p_now timestamptz, p_what text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (p_now at time zone 'Europe/Oslo')::time
           between (case p_what when 'morning' then time '10:00' else time '22:00' end)
               and (case p_what when 'morning' then time '11:59' else time '23:59' end)
     and not exists (
       select 1 from public.notification_runs r
       where r.day = (p_now at time zone 'Europe/Oslo')::date and r.what = p_what
     )
$$;

-- Is there anything to send? The every-minute job asks this before it wakes
-- the Edge Function, so on a quiet day the function hardly runs.
create or replace function public.notify_due(p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.notify_run_due(p_now, 'morning')
      or public.notify_run_due(p_now, 'evening')
      or exists (select 1 from public.notification_events e
                 where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now)
      or exists (select 1 from public.notify_ready_groups(p_now))
$$;

-- ---------------------------------------------------------------------------
-- Module lines for the morning push
-- ---------------------------------------------------------------------------

-- To-dos: what's due today or running late, for each person (jobs for
-- either of us go to both).
create or replace function public.plan_todos_morning(p_day date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select p.id,
           array_agg(i.name order by i.due_on, i.created_at) filter (where i.due_on = p_day) as today,
           array_agg(i.name order by i.due_on, i.created_at) filter (where i.due_on < p_day) as late
    from public.profiles p
    join public.lists l on l.household_id = p.household_id and l.kind = 'todos' and l.archived_at is null
    join public.list_items i on i.list_id = l.id
    where i.done_at is null and i.due_on <= p_day and (i.assigned_to = p.id or i.assigned_to is null)
    group by p.id
  loop
    perform public.notify(array[r.id], 'todos', 'today', 'morning',
      jsonb_build_object('today', coalesce(to_jsonb(r.today), '[]'), 'late', coalesce(to_jsonb(r.late), '[]')),
      null, null, null);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Taking what's ready (the notify Edge Function calls this)
-- ---------------------------------------------------------------------------

-- Returns one row per push to send, and marks its events as taken. A person
-- with Nest open gets nothing: their events are marked seen instead.
-- Two runs at once can't take the same events: the second one waits for
-- the lock and then finds nothing left.
create or replace function public.take_notifications(p_now timestamptz default now())
returns table (log_id bigint, recipient uuid, push_kind text, topic text, events jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (p_now at time zone 'Europe/Oslo')::date;
  g record;
  lid bigint;
  open_ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('nest.take_notifications'));

  select coalesce(array_agg(user_id), '{}') into open_ids
  from public.app_presence where seen_at > p_now - interval '2 minutes';

  -- The morning push: plan each module's "today" lines, then everything
  -- that waited (overnight, or over the daily limit) goes in one push.
  if public.notify_run_due(p_now, 'morning') then
    insert into public.notification_runs (day, what) values (today, 'morning');
    perform public.plan_todos_morning(today);
    for g in
      select e.recipient as who, array_agg(e.id order by e.id) as ids
      from public.notification_events e
      where e.taken_at is null and e.mode in ('now', 'bundled', 'gather', 'morning') and e.created_at <= p_now
      group by e.recipient
    loop
      insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
      values (g.who, 'morning', 'morning', cardinality(g.ids), false,
              case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
      returning id into lid;
      update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
    end loop;
  end if;

  -- The evening push: the day's summary events.
  if public.notify_run_due(p_now, 'evening') then
    insert into public.notification_runs (day, what) values (today, 'evening');
    for g in
      select e.recipient as who, array_agg(e.id order by e.id) as ids
      from public.notification_events e
      where e.taken_at is null and e.mode = 'summary' and e.created_at <= p_now
      group by e.recipient
    loop
      insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
      values (g.who, 'evening', 'evening', cardinality(g.ids), false,
              case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
      returning id into lid;
      update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
    end loop;
  end if;

  -- Fixed-time events, one push each topic.
  for g in
    select e.recipient as who, e.topic as t, array_agg(e.id order by e.id) as ids
    from public.notification_events e
    where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now
    group by e.recipient, e.topic
  loop
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'at', g.t, cardinality(g.ids), false, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Bundles that are ready.
  for g in select r.recipient as who, r.topic as t, r.ids from public.notify_ready_groups(p_now) r loop
    -- Several bundles can be ready at once: the 10th is the last one today.
    continue when (
      select count(*) from public.notification_log l
      where l.recipient = g.who and l.counts and l.outcome <> 'seen'
        and l.created_at >= public.notify_day_start(p_now)
    ) >= 10;
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'bundle', g.t, cardinality(g.ids), true, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Tidy up: 30 days of history is plenty.
  delete from public.notification_events where created_at < p_now - interval '30 days';
  delete from public.notification_log where created_at < p_now - interval '30 days';
  delete from public.notification_runs where day < today - 30;

  -- What to send: every push taken just now that nobody has seen on screen.
  return query
    select l.id, l.recipient, l.push_kind, l.topic,
           jsonb_agg(jsonb_build_object(
             'module', e.module, 'kind', e.kind, 'actor', a.display_name,
             'data', e.data, 'at', e.created_at
           ) order by e.id)
    from public.notification_log l
    join public.notification_events e on e.log_id = l.id
    left join public.profiles a on a.id = e.actor
    where l.outcome = 'pending' and e.taken_at = p_now
    group by l.id, l.recipient, l.push_kind, l.topic
    order by l.id;
end;
$$;

-- The sender reports back how each push went.
create or replace function public.notification_sent(p_log_id bigint, p_outcome text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.notification_log set outcome = p_outcome where id = p_log_id and outcome = 'pending'
$$;

-- ---------------------------------------------------------------------------
-- The every-minute job
-- ---------------------------------------------------------------------------

-- The secret the job shows the notify function, so nobody else can make it
-- send. It's made on the database and lives only in Vault; the function
-- asks the database whether a secret it was shown is the right one.
create or replace function public.notify_dispatch_ok(p_secret text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  real text;
begin
  select decrypted_secret into real from vault.decrypted_secrets where name = 'notify_dispatch';
  return real is not null and p_secret is not null and real = p_secret;
end;
$$;

-- Runs every minute: wakes the notify function only when something is due.
create or replace function public.notify_tick()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
begin
  if not public.notify_due(now()) then
    return;
  end if;
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'notify_dispatch';
  if secret is null then
    return;
  end if;
  perform net.http_post(
    url := 'https://ghmgjytrqfxqnzfppxff.supabase.co/functions/v1/notify',
    body := '{"action":"dispatch"}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-nest-dispatch', secret),
    timeout_milliseconds := 30000
  );
end;
$$;

-- Only triggers (as the database owner) and the notify function use these.
revoke all on function public.notify(uuid[], text, text, text, jsonb, text, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.household_others(uuid, uuid) from public, anon, authenticated;
revoke all on function public.notify_quiet(timestamptz) from public, anon, authenticated;
revoke all on function public.notify_day_start(timestamptz) from public, anon, authenticated;
revoke all on function public.notify_ready_groups(timestamptz) from public, anon, authenticated;
revoke all on function public.notify_run_due(timestamptz, text) from public, anon, authenticated;
revoke all on function public.notify_due(timestamptz) from public, anon, authenticated;
revoke all on function public.plan_todos_morning(date) from public, anon, authenticated;
revoke all on function public.take_notifications(timestamptz) from public, anon, authenticated;
revoke all on function public.notification_sent(bigint, text) from public, anon, authenticated;
revoke all on function public.notify_dispatch_ok(text) from public, anon, authenticated;
revoke all on function public.notify_tick() from public, anon, authenticated;
revoke all on function public.nest_is_open() from public, anon;
grant execute on function public.take_notifications(timestamptz) to service_role;
grant execute on function public.notification_sent(bigint, text) to service_role;
grant execute on function public.notify_dispatch_ok(text) to service_role;
grant execute on function public.nest_is_open() to authenticated;

-- ---------------------------------------------------------------------------
-- To-dos: the first module to notify
-- ---------------------------------------------------------------------------

-- - A job for you, or moved to you: right away.
-- - Your turn on a take-turns chore: right away.
-- - A job for either of us: the other person, in the evening.
-- - A job you added for someone else is finished: you, in the evening.
-- (Today's and late jobs come in the morning push, see plan_todos_morning.)
create or replace function public.todos_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  job jsonb;
begin
  if not exists (select 1 from public.lists l where l.id = new.list_id and l.kind = 'todos') then
    return null;
  end if;
  job := jsonb_build_object('item', new.id, 'name', new.name, 'due_on', new.due_on);

  if tg_op = 'INSERT' then
    if new.assigned_to is not null then
      perform public.notify(array[new.assigned_to], 'todos', 'assigned', 'now', job);
    else
      perform public.notify(public.household_others(new.household_id, me), 'todos', 'added', 'summary', job);
    end if;
    return null;
  end if;

  if new.assigned_to is not null and new.assigned_to is distinct from old.assigned_to then
    if new.take_turns and new.due_on is distinct from old.due_on then
      perform public.notify(array[new.assigned_to], 'todos', 'turn', 'now', job);
    else
      perform public.notify(array[new.assigned_to], 'todos', 'assigned', 'now', job);
    end if;
  end if;

  if old.done_at is null and new.done_at is not null and new.added_by is not null then
    perform public.notify(array[new.added_by], 'todos', 'finished', 'summary', job);
  end if;
  return null;
end;
$$;

revoke all on function public.todos_notify() from public, anon, authenticated;

-- On every change, not just changes to these columns: a tick only sends
-- `got`, and the list_items_prepare trigger is what fills in done_at.
create trigger list_items_todos_notify
  after insert or update on public.list_items
  for each row execute function public.todos_notify();

-- ---------------------------------------------------------------------------
-- Start the every-minute job (on Supabase; the test database has no cron)
-- ---------------------------------------------------------------------------

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net')
     and exists (select 1 from pg_namespace where nspname = 'vault') then
    create extension if not exists pg_cron;
    create extension if not exists pg_net;
    if not exists (select 1 from vault.secrets where name = 'notify_dispatch') then
      perform vault.create_secret(
        replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
        'notify_dispatch',
        'Lets the every-minute job wake the notify Edge Function'
      );
    end if;
    perform cron.schedule('nest-notify', '* * * * *', 'select public.notify_tick()');
  end if;
end;
$$;
