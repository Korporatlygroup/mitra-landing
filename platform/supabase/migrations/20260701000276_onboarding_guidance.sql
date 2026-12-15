-- Onboarding guidance: remembers, per person, that the welcome dialog was answered and how far each product tour got.
-- Additive only. Progress is the person's own convenience state: it never grants anything and nothing reads it for authorisation.
create table public.guide_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  org_id uuid references public.organisations (id) on delete cascade,
  guide_key text not null check (guide_key ~ '^[a-z0-9-]{2,60}$'),
  version integer not null check (version between 1 and 1000),
  status text not null check (status in ('dismissed', 'started', 'skipped', 'completed')),
  step smallint not null default 0 check (step between 0 and 50),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (user_id, org_id, guide_key)
);
alter table public.guide_progress enable row level security;
create policy guide_progress_own on public.guide_progress for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.guide_progress from public, anon, authenticated, service_role;
grant select on public.guide_progress to authenticated;

create or replace function public.set_guide_progress(p_guide text, p_org uuid, p_version integer, p_status text, p_step integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if p_guide is null or p_guide !~ '^[a-z0-9-]{2,60}$' or p_version is null or p_version not between 1 and 1000
     or p_status is null or p_status not in ('dismissed', 'started', 'skipped', 'completed') or p_step is null or p_step not between 0 and 50 then
    perform private.raise_error('invalid', 'invalid_data');
  end if;
  if p_org is not null and not exists (select 1 from public.memberships m where m.org_id = p_org and m.user_id = v_user and m.status = 'active') then
    perform private.raise_error('not_found');
  end if;
  perform private.check_rate_limit('guide:' || v_user, 120, interval '1 hour');
  insert into public.guide_progress (user_id, org_id, guide_key, version, status, step)
  values (v_user, p_org, p_guide, p_version, p_status, p_step)
  on conflict (user_id, org_id, guide_key) do update
    set version = excluded.version, status = excluded.status, step = excluded.step, updated_at = now();
end;
$$;
revoke all on function public.set_guide_progress(text, uuid, integer, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.set_guide_progress(text, uuid, integer, text, integer) to authenticated;
