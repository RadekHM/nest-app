-- Daily Champ: the tiles are picked before the day's first guess (Radek,
-- 2027-01-01). Once you've made a guess today, your pick stays as it is
-- until tomorrow, so nobody switches tiles halfway through a round.

-- Have I started today's Daily Champ?
create or replace function public.champ_started_today(who uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.champ_plays p
    join public.game_rounds r on r.id = p.round_id
    where p.player = who and r.game = 'champ' and r.day = public.nest_today()
  );
$$;

revoke all on function public.champ_started_today(uuid) from public, anon, authenticated;

create or replace function public.champ_settings_before_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.champ_started_today(new.player) then
    raise exception 'Your tiles are set for today. You can change them before your first guess tomorrow'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function public.champ_settings_before_start() from public, anon, authenticated;

create trigger champ_settings_before_start
  before insert or update on public.champ_settings
  for each row execute function public.champ_settings_before_start();
