-- Recipe import (photos and links). Reading is done by the import-recipe
-- Edge Function; this only keeps count, so each household can use Claude at
-- most 40 times a day. A second guard next to the spend limit on the API key.

create table public.recipe_imports (
  id bigint generated always as identity primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  made_by uuid default auth.uid() references auth.users (id) on delete set null,
  kind text not null check (kind in ('photo', 'link')),
  created_at timestamptz not null default now()
);

create index recipe_imports_recent on public.recipe_imports (household_id, created_at desc);

-- Nobody reads or writes the log directly; only claim_recipe_import does.
alter table public.recipe_imports enable row level security;
revoke all on public.recipe_imports from anon, authenticated;

-- Takes one import for the caller's household: true, or false when today's
-- 40 are used up (or the caller has no household).
create function public.claim_recipe_import(kind text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  home uuid := public.my_household();
  used integer;
begin
  if home is null then
    return false;
  end if;
  if kind is null or kind not in ('photo', 'link') then
    raise exception 'unknown import kind: %', kind;
  end if;
  -- Two imports at the same moment can't both take the last one.
  perform pg_advisory_xact_lock(hashtext('recipe_imports ' || home::text));
  select count(*) into used
  from public.recipe_imports
  where household_id = home and created_at > now() - interval '1 day';
  if used >= 40 then
    return false;
  end if;
  insert into public.recipe_imports (household_id, kind) values (home, kind);
  -- The log only needs the last day; keep a week for looking back.
  delete from public.recipe_imports where created_at < now() - interval '7 days';
  return true;
end;
$$;

revoke all on function public.claim_recipe_import(text) from public, anon;
grant execute on function public.claim_recipe_import(text) to authenticated;
