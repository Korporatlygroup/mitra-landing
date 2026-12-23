-- Billplz payments (switched off in the app by default: BILLPLZ_ENABLED=false).
-- A payment row is created pending by a business owner or manager. A paid membership is written ONLY by
-- public.service_payment_callback, which the app calls after it has verified the Billplz X Signature.
-- The amount charged comes from this migration's price map, never from the browser.
-- Rollback: supabase/rollback/000390_down.sql.

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations (id) on delete restrict,
  user_id uuid references auth.users (id) on delete set null,
  plan text not null check (plan in ('founding', 'standard')),
  amount_sen integer not null check (amount_sen > 0),
  status text not null default 'pending' check (status in ('pending', 'paid', 'failed', 'expired')),
  billplz_bill_id text unique check (billplz_bill_id is null or char_length(billplz_bill_id) between 1 and 64),
  paid_at timestamptz,
  raw_callback jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'paid') = (paid_at is not null))
);
create index payments_org on public.payments (org_id, created_at desc);

-- One row per organisation: the paid membership. Set only by a verified paid callback.
create table public.org_plan_memberships (
  org_id uuid primary key references public.organisations (id) on delete cascade,
  plan text not null check (plan in ('founding', 'standard')),
  status text not null default 'active' check (status in ('active', 'expired')),
  period_start timestamptz not null,
  period_end timestamptz not null check (period_end > period_start),
  last_payment_id uuid not null references public.payments (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payments enable row level security;
alter table public.org_plan_memberships enable row level security;

-- Members of the organisation can read its rows. Nobody writes directly: only the functions below do.
create policy payments_member_read on public.payments for select to authenticated using (private.is_member(org_id));
create policy org_plan_memberships_member_read on public.org_plan_memberships for select to authenticated using (private.is_member(org_id));

revoke all on public.payments, public.org_plan_memberships from public, anon, authenticated, service_role;
grant select on public.payments, public.org_plan_memberships to authenticated;

-- Server-side price list in sen. Mirrors MEMBERSHIP_PLANS.annual in src/lib/membership/plans.ts (RM99 and RM399).
create function private.plan_amount_sen(p_plan text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_plan when 'founding' then 9900 when 'standard' then 39900 end
$$;

-- Creates a pending payment for a business the caller owns or manages. Returns the new payment.
create function public.payment_create(p_org uuid, p_plan text)
returns table (payment_id uuid, amount_sen integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amount integer := private.plan_amount_sen(p_plan);
  v_id uuid;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  if v_amount is null then perform private.raise_error('invalid', 'invalid_plan'); end if;
  if not exists (
    select 1 from public.memberships m join public.organisations o on o.id = m.org_id
    where m.org_id = p_org and m.user_id = auth.uid() and m.status = 'active' and m.role in ('owner', 'manager')
      and o.type = 'business' and o.status = 'active'
  ) then
    perform private.raise_error('forbidden');
  end if;
  insert into public.payments (org_id, user_id, plan, amount_sen) values (p_org, auth.uid(), p_plan, v_amount) returning id into v_id;
  perform private.write_audit('payment.created', p_org, 'payment', v_id::text, jsonb_build_object('plan', p_plan, 'amount_sen', v_amount));
  return query select v_id, v_amount;
end;
$$;

-- Stores the Billplz bill id on a pending payment (service role, after the bill was created).
create function public.service_payment_set_bill(p_payment uuid, p_bill_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set billplz_bill_id = p_bill_id, updated_at = now()
  where id = p_payment and status = 'pending' and billplz_bill_id is null;
  if not found then perform private.raise_error('conflict', 'payment_not_pending'); end if;
end;
$$;

-- Marks a pending payment failed when the bill could not be created (service role).
create function public.service_payment_fail(p_payment uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set status = 'failed', updated_at = now() where id = p_payment and status = 'pending';
end;
$$;

-- Applies a VERIFIED Billplz callback. Idempotent: a paid payment never changes again and never activates twice.
-- Returns the payment's status after the call ('paid', 'pending', 'expired', 'failed').
create function public.service_payment_callback(p_bill_id text, p_paid boolean, p_state text, p_amount_sen integer, p_paid_at timestamptz, p_raw jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v public.payments;
  v_start timestamptz;
begin
  select * into v from public.payments where billplz_bill_id = p_bill_id for update;
  if not found then perform private.raise_error('not_found', 'payment_not_found'); end if;

  -- Already settled: nothing changes (a repeated callback is a no-op).
  if v.status = 'paid' then return 'paid'; end if;

  if p_paid and p_state = 'paid' then
    if p_amount_sen is distinct from v.amount_sen then perform private.raise_error('invalid', 'amount_mismatch'); end if;
    update public.payments set status = 'paid', paid_at = coalesce(p_paid_at, now()), raw_callback = p_raw, updated_at = now() where id = v.id;
    -- Yearly membership: extends from the current end if still active, otherwise starts at payment.
    select greatest(coalesce(m.period_end, now()), now()) into v_start from public.org_plan_memberships m where m.org_id = v.org_id;
    v_start := coalesce(v_start, now());
    insert into public.org_plan_memberships (org_id, plan, status, period_start, period_end, last_payment_id)
    values (v.org_id, v.plan, 'active', v_start, v_start + interval '1 year', v.id)
    on conflict (org_id) do update
      set plan = excluded.plan, status = 'active', period_start = excluded.period_start, period_end = excluded.period_end,
          last_payment_id = excluded.last_payment_id, updated_at = now();
    return 'paid';
  end if;

  if p_state = 'deleted' then
    update public.payments set status = 'expired', raw_callback = p_raw, updated_at = now() where id = v.id and status = 'pending';
    return 'expired';
  end if;

  -- Still due: record the callback, keep pending.
  update public.payments set raw_callback = p_raw, updated_at = now() where id = v.id;
  return v.status;
end;
$$;

revoke all on function public.payment_create(uuid, text) from public, anon, service_role;
grant execute on function public.payment_create(uuid, text) to authenticated;
revoke all on function public.service_payment_set_bill(uuid, text) from public, anon, authenticated;
revoke all on function public.service_payment_fail(uuid) from public, anon, authenticated;
revoke all on function public.service_payment_callback(text, boolean, text, integer, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.service_payment_set_bill(uuid, text) to service_role;
grant execute on function public.service_payment_fail(uuid) to service_role;
grant execute on function public.service_payment_callback(text, boolean, text, integer, timestamptz, jsonb) to service_role;
revoke all on function private.plan_amount_sen(text) from public;
