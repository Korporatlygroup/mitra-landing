begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('00000000-0000-4000-8000-000000000946', 'authenticated', 'authenticated', 'gov-aal1@example.test', now(), '{}'::jsonb, '{}'::jsonb, now(), now());
insert into public.organisations (id, type, name, created_by)
values ('00000000-0000-4000-8000-000000000947', 'mitra', 'Government content MFA regression', '00000000-0000-4000-8000-000000000946');
insert into public.memberships (org_id, user_id, role)
values ('00000000-0000-4000-8000-000000000947', '00000000-0000-4000-8000-000000000946', 'admin_super');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000946","role":"authenticated","aal":"aal1"}', true);
set local role authenticated;
select ok(private.has_permission('00000000-0000-4000-8000-000000000947','gov:view'), 'AAL1 super admin can view government content');
select ok(private.has_permission('00000000-0000-4000-8000-000000000947','gov:review'), 'AAL1 super admin can review government content');
select ok(private.has_permission('00000000-0000-4000-8000-000000000947','gov:publish'), 'AAL1 super admin can publish government content');
select ok(not private.has_permission('00000000-0000-4000-8000-000000000947','admin:users'), 'AAL1 super admin cannot manage users');
select ok(not private.has_permission('00000000-0000-4000-8000-000000000947','gov:source_admin'), 'AAL1 super admin cannot administer government sources');
select ok(not private.has_permission('00000000-0000-4000-8000-000000000947','verification:review'), 'AAL1 super admin cannot review verification claims');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000946","role":"authenticated","aal":"aal2"}', true);
select ok(private.has_permission('00000000-0000-4000-8000-000000000947','admin:users'), 'AAL2 retains other administrative permissions');
select * from finish();
rollback;
