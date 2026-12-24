-- Billplz payments: pending rows from owners/managers only, server-side amounts, membership set only by a paid callback,
-- idempotent callbacks, and no direct writes. Runs in one rolled-back transaction with synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

-- Synthetic users and a business (as postgres).
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-0000-0000-00000000a551', 'authenticated', 'authenticated', 'owner55@example.test', now(), '{}', '{}', now(), now()),
       ('00000000-0000-0000-0000-00000000a552', 'authenticated', 'authenticated', 'staff55@example.test', now(), '{}', '{}', now(), now()),
       ('00000000-0000-0000-0000-00000000a553', 'authenticated', 'authenticated', 'other55@example.test', now(), '{}', '{}', now(), now());
insert into public.organisations (id, type, name) values ('00000000-0000-0000-0000-00000000b551', 'business', 'Synthetic Kedai 55');
insert into public.memberships (org_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000b551', '00000000-0000-0000-0000-00000000a551', 'owner'),
  ('00000000-0000-0000-0000-00000000b551', '00000000-0000-0000-0000-00000000a552', 'staff');

create function pg_temp.act(p uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', p, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
end $$;
create function pg_temp.svc() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;
create table pg_temp.ids (k text primary key, id uuid);
grant all on pg_temp.ids to public;

-- 1-3: who may create a pending payment, and the amount comes from the server.
select pg_temp.act('00000000-0000-0000-0000-00000000a551');
insert into pg_temp.ids select 'p1', payment_id from public.payment_create('00000000-0000-0000-0000-00000000b551', 'founding');
select is((select amount_sen from public.payments where id = (select id from pg_temp.ids where k = 'p1')), 9900, 'the owner creates a pending founding payment of 9900 sen');
select throws_ok($$select * from public.payment_create('00000000-0000-0000-0000-00000000b551', 'gold')$$, 'PT422', 'invalid_plan', 'an unknown plan is refused');
select pg_temp.act('00000000-0000-0000-0000-00000000a552');
select throws_ok($$select * from public.payment_create('00000000-0000-0000-0000-00000000b551', 'founding')$$, 'PT403', null, 'a staff member cannot start a payment');

-- 4-6: no direct writes, and other users cannot read.
select pg_temp.act('00000000-0000-0000-0000-00000000a551');
select throws_ok($$update public.payments set status = 'paid', paid_at = now()$$, '42501', null, 'members cannot update payments directly');
select throws_ok($$insert into public.org_plan_memberships (org_id, plan, period_start, period_end, last_payment_id) values ('00000000-0000-0000-0000-00000000b551', 'founding', now(), now() + interval '1 year', gen_random_uuid())$$, '42501', null, 'members cannot write a membership directly');
select pg_temp.act('00000000-0000-0000-0000-00000000a553');
select is((select count(*)::int from public.payments), 0, 'a non-member sees no payments');

-- 7: members cannot call the service functions.
select pg_temp.act('00000000-0000-0000-0000-00000000a551');
select throws_ok($$select public.service_payment_callback('bill55', true, 'paid', 9900, now(), '{}')$$, '42501', null, 'members cannot apply a callback');

-- 8-9: bill id stored; a due callback keeps the payment pending and creates no membership.
select pg_temp.svc();
select lives_ok($$select public.service_payment_set_bill((select id from pg_temp.ids where k = 'p1'), 'bill55')$$, 'the service stores the bill id');
select is(public.service_payment_callback('bill55', false, 'due', 9900, null, '{"state":"due"}'), 'pending', 'a due callback keeps the payment pending');

-- 10: a wrong amount is refused and changes nothing.
select throws_ok($$select public.service_payment_callback('bill55', true, 'paid', 100, now(), '{}')$$, 'PT422', 'amount_mismatch', 'a paid callback with the wrong amount is refused');

-- 11-13: a paid callback activates the membership exactly once.
select is(public.service_payment_callback('bill55', true, 'paid', 9900, '2027-01-05 10:00+08', '{"state":"paid"}'), 'paid', 'a verified paid callback marks the payment paid');
reset role;
select is((select status from public.org_plan_memberships where org_id = '00000000-0000-0000-0000-00000000b551'), 'active', 'the membership is active');
create temp table first_end as select period_end from public.org_plan_memberships where org_id = '00000000-0000-0000-0000-00000000b551';
select pg_temp.svc();
select is(public.service_payment_callback('bill55', true, 'paid', 9900, '2027-01-06 10:00+08', '{"retry":true}'), 'paid', 'a repeated callback is accepted');
reset role;

-- 14-15: the repeat changed nothing.
select is((select period_end from public.org_plan_memberships where org_id = '00000000-0000-0000-0000-00000000b551'), (select period_end from first_end), 'a repeated callback does not extend the membership again');
select is((select raw_callback from public.payments where billplz_bill_id = 'bill55'), '{"state":"paid"}'::jsonb, 'a repeated callback does not change a paid payment');

-- 16: an unknown bill is refused.
select pg_temp.svc();
select throws_ok($$select public.service_payment_callback('nobill', true, 'paid', 9900, now(), '{}')$$, 'PT404', 'payment_not_found', 'a callback for an unknown bill is refused');
reset role;

select * from finish();
rollback;
