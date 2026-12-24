-- ROLLBACK for 20260701000440_payments.sql. NOT a migration (kept outside supabase/migrations).
-- Run it before rolling back 430, 420, 410, 400, 390, 380, 370, 360, 334, 333, 332, 331.
-- DESTRUCTIVE: drops every payment and paid-membership row. Export both tables first if any real payment exists.
drop function if exists public.service_payment_callback(text, boolean, text, integer, timestamptz, jsonb);
drop function if exists public.service_payment_fail(uuid);
drop function if exists public.service_payment_set_bill(uuid, text);
drop function if exists public.payment_create(uuid, text);
drop function if exists private.plan_amount_sen(text);
drop table if exists public.org_plan_memberships;
drop table if exists public.payments;
