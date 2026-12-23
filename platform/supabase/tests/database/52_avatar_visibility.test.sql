-- Who may see a person's profile picture: the person, the members of their organisations, and the other side of a conversation they wrote in.
-- Synthetic users only. Everything runs in one rolled-back transaction.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create temp table av (name text primary key, id uuid not null default gen_random_uuid());
grant all on av to public;
insert into av (name) values ('ann'), ('ben'), ('cat'), ('dan'), ('eve');
insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
select id, 'authenticated', 'authenticated', name || '@example.test', now(), '{}'::jsonb, '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now() from av;

-- ann and ben are in the seller organisation, dan is in the buyer organisation, cat and eve belong to nothing relevant.
create temp table orgs (label text primary key, id uuid not null default gen_random_uuid());
grant all on orgs to public;
insert into orgs (label) values ('seller'), ('buyer'), ('elsewhere');
insert into public.organisations (id, type, name) select id, case label when 'seller' then 'business'::public.org_type else 'buyer'::public.org_type end, label || ' test' from orgs;
insert into public.memberships (org_id, user_id, role)
select (select id from orgs where label = o), (select id from av where name = u), r::public.member_role
from (values ('seller', 'ann', 'owner'), ('seller', 'ben', 'viewer'), ('buyer', 'dan', 'owner'), ('elsewhere', 'eve', 'owner')) v(o, u, r);
update public.profiles set avatar_path = 'avatars/' || id::text || '/picture.jpg', avatar_mime = 'image/jpeg' where id in (select id from av where name in ('ann', 'dan'));

insert into public.enquiries (buyer_org_id, seller_org_id, origin, topic, opened_by_org_id, created_by)
select (select id from orgs where label = 'buyer'), (select id from orgs where label = 'seller'), 'listing', 'Avatar test', (select id from orgs where label = 'buyer'), (select id from av where name = 'dan');
insert into public.enquiry_messages (enquiry_id, sender_user_id, sender_org_id, body)
select e.id, (select id from av where name = 'ann'), (select id from orgs where label = 'seller'), 'Hello' from public.enquiries e where e.topic = 'Avatar test';
insert into public.enquiry_messages (enquiry_id, sender_user_id, sender_org_id, body)
select e.id, (select id from av where name = 'dan'), (select id from orgs where label = 'buyer'), 'Hi' from public.enquiries e where e.topic = 'Avatar test';

create function pg_temp.act(p_name text) returns void language plpgsql as $$
declare v uuid;
begin
  reset role;
  select id into v from av where name = p_name;
  perform set_config('request.jwt.claims', json_build_object('sub', v, 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
end $$;
grant execute on function pg_temp.act(text) to public;

select pg_temp.act('ann');
select is(public.visible_avatars(array(select id from av where name in ('ann', 'ben', 'cat', 'eve'))), array(select id from av where name = 'ann'), 'a person sees their own picture; a colleague without one and strangers show none');
select pg_temp.act('ben');
select ok((select id from av where name = 'ann') = any (public.visible_avatars(array(select id from av))), 'a colleague in the same organisation sees it');
select ok((select id from av where name = 'dan') = any (public.visible_avatars(array(select id from av))), 'the buyer who wrote in the seller organisation''s conversation is visible to its members');
select pg_temp.act('dan');
select ok((select id from av where name = 'ann') = any (public.visible_avatars(array(select id from av))), 'the buyer sees the seller person who wrote in their conversation');
select pg_temp.act('cat');
select is(public.visible_avatars(array(select id from av)), '{}'::uuid[], 'a stranger sees nobody''s picture');
select is(public.get_visible_avatar((select id from av where name = 'ann')), null::jsonb, 'and the serving function answers nothing for a stranger');
select pg_temp.act('eve');
select is(public.visible_avatars(array(select id from av where name in ('ann', 'dan'))), '{}'::uuid[], 'a member of an unrelated organisation sees nothing');
select pg_temp.act('dan');
select is((public.get_visible_avatar((select id from av where name = 'ann')) ->> 'mime_type'), 'image/jpeg', 'the serving function answers for someone in the conversation');
select ok(not has_function_privilege('anon', 'public.visible_avatars(uuid[])', 'execute') and not has_function_privilege('anon', 'public.get_visible_avatar(uuid)', 'execute'), 'anonymous has no access');
select * from finish();
rollback;
