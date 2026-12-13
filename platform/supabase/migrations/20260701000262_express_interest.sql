-- "Express interest": a short form that a signed-out visitor can send from the public site. The app server writes through one
-- service-role function (anon keeps no privilege at all); only authorised staff can read. No email is sent to anyone.

create table public.interest_registrations (
  id uuid primary key default gen_random_uuid(),
  submission_key uuid not null unique,
  name text not null check (char_length(name) between 2 and 120),
  email text not null check (char_length(email) <= 254),
  phone text check (char_length(phone) <= 20),
  business_name text check (char_length(business_name) <= 160),
  interest text not null check (interest in ('buying', 'selling', 'sourcing', 'assistance', 'partnership', 'other')),
  message text not null check (char_length(message) between 5 and 1000),
  locale text not null check (locale in ('en', 'ms', 'ta')),
  consent_version text not null,
  created_at timestamptz not null default now()
);
create index interest_registrations_newest on public.interest_registrations (created_at desc);

insert into public.role_permissions (role, permission) values ('admin_super', 'interest:manage'), ('admin_support', 'interest:manage');

alter table public.interest_registrations enable row level security;
create policy interest_registrations_select on public.interest_registrations for select to authenticated
  using ((select private.has_platform_permission('interest:manage')));
revoke all on public.interest_registrations from public, anon, authenticated, service_role;
grant select on public.interest_registrations to authenticated;

-- p_ip_hash is a SHA-256 of the visitor's address (never the address itself); it only feeds the rate limit, which is kept one day.
create function public.service_submit_interest(p_key uuid, p_data jsonb, p_ip_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_email text;
  v_phone text;
  v_business text;
  v_interest text;
  v_message text;
  v_locale text;
begin
  if p_key is null or p_data is null or jsonb_typeof(p_data) <> 'object' then perform private.raise_error('invalid', 'invalid_data'); end if;
  if exists (select 1 from public.interest_registrations i where i.submission_key = p_key) then return; end if; -- retry-safe
  if coalesce(p_data -> 'consent', 'false'::jsonb) <> 'true'::jsonb then perform private.raise_error('invalid', 'interest_consent_required'); end if;
  v_name := private.clean_text(p_data ->> 'name', 2, 120, 'invalid_name');
  v_email := lower(private.clean_text(p_data ->> 'email', 1, 254, 'invalid_email'));
  if v_name is null then perform private.raise_error('invalid', 'invalid_name'); end if;
  if v_email is null or not private.valid_email(v_email) then perform private.raise_error('invalid', 'invalid_email'); end if;
  v_phone := private.clean_text(p_data ->> 'phone', 1, 20, 'invalid_phone');
  if v_phone is not null and v_phone !~ '^\+?[0-9 ()-]{7,20}$' then perform private.raise_error('invalid', 'invalid_phone'); end if;
  v_business := private.clean_text(p_data ->> 'business_name', 1, 160, 'invalid_name');
  v_interest := p_data ->> 'interest';
  if v_interest is null or v_interest not in ('buying', 'selling', 'sourcing', 'assistance', 'partnership', 'other') then
    perform private.raise_error('invalid', 'invalid_interest');
  end if;
  v_message := private.clean_text(p_data ->> 'message', 5, 1000, 'invalid_interest_message');
  if v_message is null then perform private.raise_error('invalid', 'invalid_interest_message'); end if;
  v_locale := case when p_data ->> 'locale' in ('ms', 'ta') then p_data ->> 'locale' else 'en' end;

  -- Abuse limits: per address, per email and overall. A refused call rolls back, so only accepted messages count.
  perform private.check_rate_limit('interest:ip:' || coalesce(left(p_ip_hash, 64), 'unknown'), 5, interval '1 hour');
  perform private.check_rate_limit('interest:email:' || encode(sha256(convert_to(v_email, 'UTF8')), 'hex'), 3, interval '1 day');
  perform private.check_rate_limit('interest:all', 100, interval '1 hour');

  insert into public.interest_registrations (submission_key, name, email, phone, business_name, interest, message, locale, consent_version)
  values (p_key, v_name, v_email, v_phone, v_business, v_interest, v_message, v_locale, private.current_consent_version())
  on conflict (submission_key) do nothing;
end;
$$;

revoke all on function public.service_submit_interest(uuid, jsonb, text) from public, anon, authenticated, service_role;
grant execute on function public.service_submit_interest(uuid, jsonb, text) to service_role;
