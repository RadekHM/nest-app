-- Notifications go out right away, and each person picks their own hours
-- (Radek, 2 Jan 2027).
--
-- - Nothing waits for the 22:00 summary any more. Several things of one kind
--   (groceries, wishes, jobs) still join into one push: it goes once nothing
--   new has joined for a minute, or three minutes after the first at most.
-- - No daily limit: every push goes.
-- - Each person sets when Nest may notify them, in Us (10:00 to midnight
--   unless they change it). Outside those hours Nest stays quiet and sends
--   one catch-up push when their time starts, with today's jobs and games.
-- - Timed pushes follow each person's hours: the Doodle reminder at 21:00 and
--   the evening before a special day at 22:00, or in the last hour before
--   their quiet time if that starts earlier.
-- - Who won Daily Champ goes as soon as you've both finished.

-- ---------------------------------------------------------------------------
-- Each person's hours
-- ---------------------------------------------------------------------------

-- Hours are Oslo time. starts = ends means all day.
create table public.notification_hours (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  starts smallint not null default 10 check (starts between 0 and 23),
  ends smallint not null default 0 check (ends between 0 and 23),
  updated_at timestamptz not null default now()
);

alter table public.notification_hours enable row level security;

create policy "people read their own notification hours" on public.notification_hours
  for select to authenticated using (user_id = (select auth.uid()));
create policy "people set their own notification hours" on public.notification_hours
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "people change their own notification hours" on public.notification_hours
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.notification_hours from anon, authenticated;
grant select, insert, update on public.notification_hours to authenticated;

-- A person's hours, with the old fixed ones as the default.
create or replace function public.notify_hours(p_user uuid, out starts integer, out ends integer)
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select h.starts from public.notification_hours h where h.user_id = p_user), 10),
         coalesce((select h.ends from public.notification_hours h where h.user_id = p_user), 0)
$$;

-- May Nest notify this person in this hour?
create or replace function public.notify_awake_at(p_user uuid, p_hour integer)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when h.starts = h.ends then true
    when h.starts < h.ends then p_hour >= h.starts and p_hour < h.ends
    else p_hour >= h.starts or p_hour < h.ends
  end
  from public.notify_hours(p_user) h
$$;

create or replace function public.notify_awake(p_user uuid, p_now timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.notify_awake_at(p_user, extract(hour from p_now at time zone 'Europe/Oslo')::integer)
$$;

-- The hour a person's timed push goes: the wanted hour, or the last hour
-- before their quiet time if that has started by then.
create or replace function public.notify_hour_for(p_user uuid, p_wanted integer)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when public.notify_awake_at(p_user, p_wanted) then p_wanted
    else (h.ends + 23) % 24
  end
  from public.notify_hours(p_user) h
$$;

-- ---------------------------------------------------------------------------
-- Fixed runs, now one set per person
-- ---------------------------------------------------------------------------

delete from public.notification_runs;
alter table public.notification_runs drop constraint notification_runs_pkey;
alter table public.notification_runs drop constraint notification_runs_what_check;
alter table public.notification_runs
  add column user_id uuid not null references auth.users (id) on delete cascade,
  add constraint notification_runs_what_check check (what in ('morning', 'reminder', 'evening', 'champ')),
  add primary key (user_id, day, what);

-- Today's runs that already happened shouldn't happen again after this
-- change goes live.
insert into public.notification_runs (user_id, day, what)
select p.id, (now() at time zone 'Europe/Oslo')::date, w.what
from public.profiles p
cross join (values ('morning', 10), ('reminder', 21), ('evening', 22)) as w (what, hr)
where extract(hour from now() at time zone 'Europe/Oslo') >= w.hr
on conflict do nothing;

-- Is one of this person's runs due? Returns the day it's for, or null.
-- The start-of-day run has two hours' grace, the evening ones one.
create or replace function public.notify_run_day(p_user uuid, p_now timestamptz, p_what text)
returns date
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  lt timestamp := p_now at time zone 'Europe/Oslo';
  hr integer := extract(hour from lt)::integer;
  target integer;
  late integer;
  grace integer := case when p_what = 'morning' then 2 else 1 end;
  run_day date;
begin
  target := case p_what
    when 'morning' then (select h.starts from public.notify_hours(p_user) h)
    when 'reminder' then public.notify_hour_for(p_user, 21)
    when 'evening' then public.notify_hour_for(p_user, 22)
  end;
  late := (hr - target + 24) % 24;
  if late >= grace or not public.notify_awake_at(p_user, hr) then
    return null;
  end if;
  -- The day the run's hour fell on (a run at 23:00 is still due at 00:30).
  run_day := (lt - make_interval(hours => late))::date;
  if exists (select 1 from public.notification_runs r where r.user_id = p_user and r.day = run_day and r.what = p_what) then
    return null;
  end if;
  return run_day;
end;
$$;

-- ---------------------------------------------------------------------------
-- Queueing: everything goes right away now
-- ---------------------------------------------------------------------------

update public.notification_prefs set level = 'on' where level = 'summary';
alter table public.notification_prefs drop constraint notification_prefs_level_check;
alter table public.notification_prefs add constraint notification_prefs_level_check check (level in ('on', 'off'));

update public.notification_events set mode = 'bundled' where taken_at is null and mode in ('summary', 'gather');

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
      'on'
    ) into lvl;
    continue when lvl = 'off';

    -- "now" and timed ones keep their mode; the rest join with their kind.
    mode := case when p_mode in ('now', 'morning', 'at') then p_mode else 'bundled' end;

    insert into public.notification_events (household_id, recipient, actor, module, kind, topic, mode, data, send_at)
    values (r.household_id, r.id, p_actor, p_module, p_kind, coalesce(p_topic, p_module || '.' || p_kind), mode, p_data,
            case when mode = 'at' then p_send_at end);
    added := added + 1;
  end loop;
  return added;
end;
$$;

-- Ready to go: "now" at once, the rest a minute after the last one joined,
-- three at most. Never in someone's quiet time.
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
           bool_or(e.mode = 'now') as has_now
    from public.notification_events e
    where e.taken_at is null and e.mode in ('now', 'bundled') and e.created_at <= p_now
    group by e.recipient, e.topic
  )
  select w.recipient, w.topic, w.ids
  from waiting w
  where public.notify_awake(w.recipient, p_now)
    and (w.has_now or w.last_at <= p_now - interval '1 minute' or w.first_at <= p_now - interval '3 minutes')
$$;

-- ---------------------------------------------------------------------------
-- Each module's planned lines, for one person
-- ---------------------------------------------------------------------------

create or replace function public.plan_todos_start(p_day date, p_person uuid)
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
    where p.id = p_person and i.done_at is null and i.due_on <= p_day and (i.assigned_to = p.id or i.assigned_to is null)
    group by p.id
  loop
    perform public.notify(array[r.id], 'todos', 'today', 'morning',
      jsonb_build_object('today', coalesce(to_jsonb(r.today), '[]'), 'late', coalesce(to_jsonb(r.late), '[]')),
      null, null, null);
  end loop;
end;
$$;

-- Whose turn it is to draw, and that there's a champion to find. Only what's
-- still to do.
create or replace function public.plan_games_start(p_day date, p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid;
  doodle_on boolean;
  champ_on boolean;
  draw boolean := false;
  champ boolean := false;
begin
  select household_id into hh from public.profiles where id = p_person;
  if hh is null or not exists (
    select 1 from public.household_modules m where m.household_id = hh and m.module_key = 'games' and m.enabled
  ) or cardinality(public.game_players(hh)) < 2 or not p_person = any (public.game_players(hh)) then
    return;
  end if;
  doodle_on := public.game_enabled(hh, 'doodle');
  champ_on := public.game_enabled(hh, 'champ');
  if doodle_on and not exists (
    select 1 from public.game_rounds r
    where r.household_id = hh and r.game = 'doodle' and r.day = p_day and r.state <> 'drawing'
  ) then
    draw := coalesce(public.doodle_drawer_on(hh, p_day) = p_person, false);
  end if;
  champ := champ_on and not exists (
    select 1 from public.game_rounds r join public.champ_plays c on c.round_id = r.id
    where r.household_id = hh and r.game = 'champ' and r.day = p_day and c.player = p_person
      and (c.solved_at is not null or c.guesses >= public.champ_max_guesses())
  );
  if draw or champ then
    perform public.notify(array[p_person], 'games', 'today', 'morning',
      jsonb_build_object('draw', draw, 'champ', champ), null, null, null);
  end if;
end;
$$;

-- Today's Doodle isn't finished and it's this person's move.
create or replace function public.plan_doodle_reminder_for(p_day date, p_now timestamptz, p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  hh uuid;
  r public.game_rounds;
  mine boolean;
  streak integer;
begin
  select household_id into hh from public.profiles where id = p_person;
  if hh is null or not exists (
    select 1 from public.household_modules m where m.household_id = hh and m.module_key = 'games' and m.enabled
  ) or cardinality(public.game_players(hh)) < 2 or not public.game_enabled(hh, 'doodle') then
    return;
  end if;
  select * into r from public.game_rounds where household_id = hh and game = 'doodle' and day = p_day;
  if r.id is null or r.state = 'drawing' then
    mine := public.doodle_drawer_on(hh, p_day) = p_person;
  elsif r.state = 'guessing' then
    mine := r.drawer is distinct from p_person and p_person = any (public.game_players(hh));
  else
    mine := false;
  end if;
  if not coalesce(mine, false) then
    return;
  end if;
  select current into streak from public.doodle_streaks where household_id = hh;
  perform public.notify(array[p_person], 'games', 'reminder', 'at',
    jsonb_build_object('move', case when r.state = 'guessing' then 'guess' else 'draw' end,
                       'streak', coalesce(streak, 0) > 0),
    null, p_now, null);
end;
$$;

-- The evening before a special day: the other person's wishes, and your own
-- surprises still to buy. Also plans the greeting at 09:00 on the day (it
-- waits for your hours if 09:00 is in your quiet time).
create or replace function public.plan_wishes_evening_for(p_day date, p_now timestamptz, p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  o record;
  people jsonb;
  surprises integer;
  wish_list uuid;
  nine timestamptz := ((p_day + 1)::timestamp + time '09:00') at time zone 'Europe/Oslo';
begin
  for o in
    select oc.* from public.occasions oc
    join public.profiles me on me.id = p_person and me.household_id = oc.household_id and not me.disabled
    join public.household_modules m on m.household_id = oc.household_id and m.module_key = 'wishlists' and m.enabled
    where public.occasion_falls_on(oc.month, oc.day, p_day + 1)
  loop
    -- Nothing the evening before your own day: the wishes are yours.
    if o.for_person is distinct from p_person then
      select id into wish_list from public.lists where household_id = o.household_id and kind = 'wishes' limit 1;
      select coalesce(jsonb_agg(jsonb_build_object(
               'name', p.display_name,
               'wishes', (select count(*) from public.list_items i
                          where i.list_id = wish_list and i.wish_for = p.id and i.secret_from is null and i.got < i.quantity),
               'must', (select count(*) from public.list_items i
                        where i.list_id = wish_list and i.wish_for = p.id and i.secret_from is null and i.got < i.quantity
                          and i.love = 3)
             ) order by p.display_name), '[]')
      into people
      from public.profiles p
      where p.household_id = o.household_id and not p.disabled and p.id <> p_person
        and (o.for_person is null or p.id = o.for_person);

      select count(*) into surprises
      from public.wish_claims c join public.list_items i on i.id = c.item_id
      where c.claimed_by = p_person and c.state = 'claimed'
        and (c.occasion_id = o.id or (c.occasion_id is null and o.for_person is not null and i.wish_for = o.for_person));

      perform public.notify(array[p_person], 'wishlists', 'tomorrow', 'at',
        jsonb_build_object('occasion', o.name, 'people', people, 'surprises', surprises), null, p_now, null);
    end if;

    perform public.notify(array[p_person], 'wishlists', 'today', 'at',
      jsonb_build_object('occasion', o.name, 'occasion_kind', o.kind, 'mine', p_person = o.for_person),
      'wishlists.today', nine, null);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Daily Champ: who won, as soon as you've both finished
-- ---------------------------------------------------------------------------

create or replace function public.champ_results(p_round uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  rd public.game_rounds;
  outcome jsonb;
  pl record;
  other record;
begin
  select * into rd from public.game_rounds where id = p_round;
  outcome := public.champ_outcome(p_round);
  if outcome ->> 'result' not in ('won', 'draw', 'nobody') then
    return;
  end if;
  for pl in select * from public.champ_plays where round_id = p_round loop
    -- Once per player and round.
    insert into public.notification_runs (user_id, day, what) values (pl.player, rd.day, 'champ')
    on conflict do nothing;
    continue when not found;
    select cp.guesses, p.display_name into other
    from public.champ_plays cp join public.profiles p on p.id = cp.player
    where cp.round_id = p_round and cp.player <> pl.player
    limit 1;
    perform public.notify(array[pl.player], 'games', 'champ_result', 'bundled',
      jsonb_build_object(
        'result', case when outcome ->> 'result' in ('draw', 'nobody') then outcome ->> 'result'
                       when (outcome ->> 'winner')::uuid = pl.player then 'won' else 'lost' end,
        'mine', pl.guesses, 'theirs', other.guesses, 'other', other.display_name
      ), null, null, null);
  end loop;
end;
$$;

create or replace function public.champ_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- A first-try solve arrives as an insert, later ones as an update.
  if new.solved_at is not null and (tg_op = 'INSERT' or old.solved_at is null) then
    -- You've found it yourself: "solved before you" is old news.
    perform public.notify_drop(new.household_id, 'games', array['champ_solved'], jsonb_build_object('round', new.round_id), new.player);
    perform public.notify(
      array(
        select p from unnest(public.household_others(new.household_id, new.player)) as p
        where not exists (
          select 1 from public.champ_plays c
          where c.round_id = new.round_id and c.player = p
            and (c.solved_at is not null or c.guesses >= public.champ_max_guesses())
        )
      ),
      'games', 'champ_solved', 'bundled', jsonb_build_object('guesses', new.guesses, 'round', new.round_id)
    );
  end if;
  perform public.champ_results(new.round_id);
  return null;
end;
$$;

drop trigger champ_plays_notify on public.champ_plays;
create trigger champ_plays_notify
  after insert or update of solved_at, guesses on public.champ_plays
  for each row execute function public.champ_notify();

-- ---------------------------------------------------------------------------
-- Taking what's ready
-- ---------------------------------------------------------------------------

create or replace function public.notify_plan(p_what text, p_day date, p_now timestamptz, p_person uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  case p_what
    when 'morning' then
      perform public.plan_todos_start(p_day, p_person);
      perform public.plan_games_start(p_day, p_person);
    when 'reminder' then
      perform public.plan_doodle_reminder_for(p_day, p_now, p_person);
    when 'evening' then
      perform public.plan_wishes_evening_for(p_day, p_now, p_person);
  end case;
end;
$$;

create or replace function public.notify_due(p_now timestamptz default now())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
           select 1 from public.profiles p
           where not p.disabled
             and (public.notify_run_day(p.id, p_now, 'morning') is not null
                  or public.notify_run_day(p.id, p_now, 'reminder') is not null
                  or public.notify_run_day(p.id, p_now, 'evening') is not null)
         )
      or exists (select 1 from public.notification_events e
                 where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now
                   and public.notify_awake(e.recipient, p_now))
      or exists (select 1 from public.notify_ready_groups(p_now))
$$;

create or replace function public.take_notifications(p_now timestamptz default now())
returns table (log_id bigint, recipient uuid, push_kind text, topic text, events jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  today date := (p_now at time zone 'Europe/Oslo')::date;
  person record;
  run_day date;
  ids bigint[];
  g record;
  lid bigint;
  open_ids uuid[];
begin
  perform pg_advisory_xact_lock(hashtext('nest.take_notifications'));

  select coalesce(array_agg(user_id), '{}') into open_ids
  from public.app_presence where seen_at > p_now - interval '2 minutes';

  for person in select p.id from public.profiles p where not p.disabled order by p.id loop
    -- Your hours start: today's lines, and everything that waited, in one push.
    run_day := public.notify_run_day(person.id, p_now, 'morning');
    if run_day is not null then
      insert into public.notification_runs (user_id, day, what) values (person.id, run_day, 'morning');
      perform public.notify_plan('morning', today, p_now, person.id);
      select array_agg(e.id order by e.id) into ids
      from public.notification_events e
      where e.recipient = person.id and e.taken_at is null and e.created_at <= p_now
        and (e.mode <> 'at' or e.send_at <= p_now);
      if ids is not null then
        insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
        values (person.id, 'morning', 'morning', cardinality(ids), false,
                case when person.id = any (open_ids) then 'seen' else 'pending' end, p_now)
        returning id into lid;
        update public.notification_events set taken_at = p_now, log_id = lid where id = any (ids);
      end if;
    end if;

    -- 21:00: the Doodle reminder. 22:00: tomorrow's special day. Both queued
    -- as "at" events for now, sent below.
    run_day := public.notify_run_day(person.id, p_now, 'reminder');
    if run_day is not null then
      insert into public.notification_runs (user_id, day, what) values (person.id, run_day, 'reminder');
      perform public.notify_plan('reminder', run_day, p_now, person.id);
    end if;
    run_day := public.notify_run_day(person.id, p_now, 'evening');
    if run_day is not null then
      insert into public.notification_runs (user_id, day, what) values (person.id, run_day, 'evening');
      perform public.notify_plan('evening', run_day, p_now, person.id);
    end if;
  end loop;

  -- Timed events, one push per topic, for whoever isn't in their quiet time.
  for g in
    select e.recipient as who, e.topic as t, array_agg(e.id order by e.id) as ids
    from public.notification_events e
    where e.taken_at is null and e.mode = 'at' and e.send_at <= p_now and public.notify_awake(e.recipient, p_now)
    group by e.recipient, e.topic
  loop
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'at', g.t, cardinality(g.ids), true, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Bundles that are ready.
  for g in select r.recipient as who, r.topic as t, r.ids from public.notify_ready_groups(p_now) r loop
    insert into public.notification_log (recipient, push_kind, topic, events, counts, outcome, created_at)
    values (g.who, 'bundle', g.t, cardinality(g.ids), true, case when g.who = any (open_ids) then 'seen' else 'pending' end, p_now)
    returning id into lid;
    update public.notification_events set taken_at = p_now, log_id = lid where id = any (g.ids);
  end loop;

  -- Tidy up: 30 days of history is plenty.
  delete from public.notification_events where created_at < p_now - interval '30 days';
  delete from public.notification_log where created_at < p_now - interval '30 days';
  delete from public.notification_runs where day < today - 30;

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

-- ---------------------------------------------------------------------------
-- Gone: the fixed 10:00 / 21:00 / 22:00 runs for everyone
-- ---------------------------------------------------------------------------

drop function public.notify_plan(text, date, timestamptz);
drop function public.notify_run_due(timestamptz, text);
drop function public.notify_quiet(timestamptz);
drop function public.notify_day_start(timestamptz);
drop function public.plan_todos_morning(date);
drop function public.plan_games_morning(date);
drop function public.plan_doodle_reminder(date, timestamptz);
drop function public.plan_games_evening(date);
drop function public.plan_wishes_evening(date);

revoke all on function public.notify_hours(uuid) from public, anon, authenticated;
revoke all on function public.notify_awake_at(uuid, integer) from public, anon, authenticated;
revoke all on function public.notify_awake(uuid, timestamptz) from public, anon, authenticated;
revoke all on function public.notify_hour_for(uuid, integer) from public, anon, authenticated;
revoke all on function public.notify_run_day(uuid, timestamptz, text) from public, anon, authenticated;
revoke all on function public.notify(uuid[], text, text, text, jsonb, text, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.notify_ready_groups(timestamptz) from public, anon, authenticated;
revoke all on function public.plan_todos_start(date, uuid) from public, anon, authenticated;
revoke all on function public.plan_games_start(date, uuid) from public, anon, authenticated;
revoke all on function public.plan_doodle_reminder_for(date, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.plan_wishes_evening_for(date, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.champ_results(uuid) from public, anon, authenticated;
revoke all on function public.champ_notify() from public, anon, authenticated;
revoke all on function public.notify_plan(text, date, timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.notify_due(timestamptz) from public, anon, authenticated;
revoke all on function public.take_notifications(timestamptz) from public, anon, authenticated;
grant execute on function public.take_notifications(timestamptz) to service_role;
