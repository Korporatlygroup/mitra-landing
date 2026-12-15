begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into public.opportunity_releases(id,source_sha256,record_count) values('test_research',repeat('a',64),1);
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
values('test_research','event','test-event',
  '{"title":"Synthetic event","country":"MY","area":"Kuala Lumpur","start_date":"2027-01-01","end_date":"2027-01-02","sectors":["food"],"reviewer_notes":"private note"}',
  repeat('b',64),'published','Synthetic fixture reviewed',gen_random_uuid(),now(),now()+interval '1 day');
insert into public.opportunity_sources(release_id,source_id,payload) values('test_research','s1','{"url":"https://example.test/register"}');
insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload,approved,review_until,reviewed_by,reviewed_at)
values('test_research','a1','test-event','event','{"source_id":"s1","url":"https://example.test/register","label":"Visitor information","role":"visitor"}',true,now()+interval '1 day',gen_random_uuid(),now());

select is((select count(*) from public.opportunity_research where release_id='test_research'),1::bigint,'fixture inserted');
set local role anon;
select throws_ok('select count(*) from public.opportunity_research','42501','permission denied for table opportunity_research','anonymous raw research denied');
select throws_ok('select count(*) from public.list_reviewed_opportunities()','42501','permission denied for function list_reviewed_opportunities','anonymous projection denied');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
set local role authenticated;
select is((select count(*) from public.opportunity_research where release_id='test_research'),0::bigint,'ordinary user cannot read raw research');
select is((select count(*) from public.list_reviewed_opportunities('event',null) where external_id='test-event'),1::bigint,'reviewed event discoverable');
select is((select count(*) from public.list_reviewed_opportunity_actions() where external_id='test-event'),1::bigint,'reviewed action discoverable');
select throws_ok('select public.review_opportunity_record(''test_research'',''event'',''test-event'',''rejected'',''Unapproved edit'',null)','42501','not permitted','ordinary user cannot review');
reset role;

insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','event','second-event','{"title":"Second synthetic event","start_date":"2027-01-01","end_date":"2027-01-02"}',repeat('c',64));
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','event','hold-event','{"title":"Held synthetic event","calendar_state":"hold","start_date":"2027-01-01","end_date":"2027-01-02"}',repeat('d',64));
insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload)
values('test_research','a2','second-event','event','{"source_id":"s1","url":"https://example.test/register","label":"Visitor information","role":"visitor"}');
insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload)
values('test_research','a3','second-event','event','{"source_id":"s1","url":"https://example.test/register","route_state":"hold","label":"Held link","role":"visitor"}');
create temporary table opp_users(role text primary key,id uuid not null default gen_random_uuid());
insert into opp_users(role) values('admin_super'),('admin_content');
insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select id,'authenticated','authenticated',role||'@opportunity.example.test',now(),'{}'::jsonb,'{}'::jsonb,now(),now() from opp_users;
insert into public.organisations(type,name,created_by) values('mitra','Synthetic opportunity admin',(select id from opp_users where role='admin_super'));
insert into public.memberships(org_id,user_id,role)
select (select id from public.organisations where type='mitra'),id,role::public.member_role from opp_users;
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_super'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select lives_ok($$select public.review_opportunity_record('test_research','event','second-event','verified','Official evidence checked',null)$$,'first reviewer verifies');
select public.review_opportunity_record('test_research','event','hold-event','verified','Held evidence examined',null);
select throws_ok($$select public.review_opportunity_record('test_research','event','second-event','published','Second review attempted',now()+interval '1 day')$$,
  '42501','a separate reviewer must verify this record before publication','same reviewer cannot publish');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_content'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select lives_ok($$select public.review_opportunity_record('test_research','event','second-event','published','Independent evidence review',now()+interval '1 day')$$,'second reviewer publishes');
select throws_ok($$select public.review_opportunity_record('test_research','event','hold-event','published','Held event attempted',now()+interval '1 day')$$,
  '22023','held event requires a new reviewed revision','held event cannot publish');
select throws_ok($$select public.review_opportunity_action('test_research','a2','Checked official form',now()+interval '1 day')$$,
  '22023','parent, source, or URL is unverified','parent publisher cannot approve action');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_super'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select lives_ok($$select public.review_opportunity_action('test_research','a2','Independent form check',now()+interval '1 day')$$,'separate reviewer approves action');
select throws_ok($$select public.review_opportunity_action('test_research','a3','Held form attempted',now()+interval '1 day')$$,
  '22023','parent, source, or URL is unverified','held action cannot publish');
reset role;
select * from finish();
rollback;
