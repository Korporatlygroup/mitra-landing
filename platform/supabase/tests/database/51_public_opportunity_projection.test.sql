begin;
create extension if not exists pgtap with schema extensions;
select plan(34);

insert into public.opportunity_releases(id,source_sha256,record_count) values('r_pub_proj',repeat('a',64),9);
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until) values
('r_pub_proj','event','r-pub-event',jsonb_build_object('title','Synthetic public event','provider','Synthetic Organiser','business_use','Synthetic event summary','country','MY','area','Johor','venue','Synthetic hall','start_date',(current_date+10)::text,'end_date',(current_date+11)::text,'calendar_state','scheduled','requirements','PRIVATE REQUIREMENTS','reviewer_notes','PRIVATE NOTE','source_ids','["s1"]'::jsonb),repeat('b',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','tender','r-pub-tender',jsonb_build_object('title','Synthetic public tender','issuer','Synthetic Authority','requirements','PRIVATE TENDER REQUIREMENTS','closes_at',(now()+interval '5 days')::text),repeat('c',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','resource','r-pub-resource',jsonb_build_object('title','Synthetic public resource','provider','Synthetic Agency','summary',repeat('x',600)),repeat('d',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','announcement','r-pub-announce',jsonb_build_object('title','Synthetic public announcement','publisher','Synthetic Ministry','summary','Synthetic note','publication_date','2026-12-01'),repeat('e',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','event','r-pub-past',jsonb_build_object('title','Past event','start_date',(current_date-3)::text,'end_date',(current_date-2)::text),repeat('f',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','event','r-pub-hold',jsonb_build_object('title','Held event','calendar_state','hold','start_date',(current_date+3)::text,'end_date',(current_date+4)::text),repeat('1',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','tender','r-pub-closed',jsonb_build_object('title','Closed tender','closes_at',(now()-interval '1 day')::text),repeat('2',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day'),
('r_pub_proj','resource','r-pub-expired',jsonb_build_object('title','Review lapsed resource'),repeat('3',64),'published','Synthetic review',gen_random_uuid(),now()-interval '3 days',now()+interval '1 second'),
('r_pub_proj','resource','r-pub-unreviewed',jsonb_build_object('title','Unreviewed resource'),repeat('4',64),'verified','Synthetic review',gen_random_uuid(),now(),null),
('r_pub_proj','resource','r pub bad id',jsonb_build_object('title','Unsafe identifier'),repeat('5',64),'published','Synthetic review',gen_random_uuid(),now(),now()+interval '1 day');
update public.opportunity_research set review_until = now() - interval '1 second', reviewed_at = now() - interval '3 days' where release_id='r_pub_proj' and external_id='r-pub-expired';
insert into public.opportunity_sources(release_id,source_id,payload) values('r_pub_proj','s1','{"url":"https://example.test/PRIVATE-SOURCE"}');

insert into auth.users (id, aud, role, email, email_confirmed_at, created_at, updated_at) values ('00000000-0000-4000-8000-000000051001','authenticated','authenticated','r-pub-51@example.test',now(),now(),now());
insert into public.gov_agencies (id, code, name, domain) values ('00000000-0000-4000-8000-000000051101','T51','Synthetic agency','example.test');
insert into public.gov_sources (id, agency_id, name, source_type, adapter, allowed_hosts, allowed_method) values ('00000000-0000-4000-8000-000000051201','00000000-0000-4000-8000-000000051101','Synthetic manual source','manual','manual',array['example.test'],'manual_entry');
insert into public.gov_programmes (id, source_id, agency_id, external_key, slug, name, funding_type, publication_state, verification_status, application_status, amount_min, amount_max, currency) values
 ('00000000-0000-4000-8000-000000051301','00000000-0000-4000-8000-000000051201','00000000-0000-4000-8000-000000051101','k51a','r-pub-fund-ok','Funded ok','grant','published','verified','open',1000,50000,'MYR'),
 ('00000000-0000-4000-8000-000000051302','00000000-0000-4000-8000-000000051201','00000000-0000-4000-8000-000000051101','k51b','r-pub-fund-unverified','Unverified','grant','published','pending_review','open',1000,50000,'MYR'),
 ('00000000-0000-4000-8000-000000051303','00000000-0000-4000-8000-000000051201','00000000-0000-4000-8000-000000051101','k51c','r-pub-fund-hidden','Hidden','grant','hidden','verified','open',1000,50000,'MYR'),
 ('00000000-0000-4000-8000-000000051304','00000000-0000-4000-8000-000000051201','00000000-0000-4000-8000-000000051101','k51d','r-pub-fund-none','No amount','grant','published','verified','open',null,null,null);

set local role anon;
select throws_ok('select count(*) from public.opportunity_research','42501','permission denied for table opportunity_research','anon still cannot read raw research');
select throws_ok('select count(*) from private.public_opportunity_rows()','42501',null,'anon cannot call the private row function');
select throws_ok('select count(*) from public.list_reviewed_opportunities()','42501',null,'members projection still denied to anon');
select is((select count(*) from public.public_list_opportunities(null, 50) where external_id like 'r-pub-%'),4::bigint,'anon sees exactly the four published, open records');
select is((select count(*) from public.public_list_opportunities('tender', 50) where external_id='r-pub-tender'),1::bigint,'kind filter works');
select is((select count(*) from public.public_list_opportunities(null, 50) where external_id in ('r-pub-past','r-pub-hold','r-pub-closed','r-pub-expired','r-pub-unreviewed','r pub bad id')),0::bigint,'past, held, closed, lapsed-review, unreviewed and unsafe-id records are excluded');
select is((select length(summary) from public.public_get_opportunity('resource','r-pub-resource')),400,'summary is capped at 400 characters');
select is((select title from public.public_get_opportunity('event','r-pub-event')),'Synthetic public event','detail by kind and id');
select is((select count(*) from public.public_get_opportunity('event','r-pub-past')),0::bigint,'past event has no public detail');
select is((select count(*) from public.public_get_opportunity('programme','r-pub-event')),0::bigint,'wrong kind has no detail');
select is((select count(*) from public.public_list_opportunities(null, 1000)),(select count(*) from public.public_list_opportunities(null, 50)),'limit is capped at 50');
select is(pg_get_function_result('public.public_get_opportunity(text,text)'::regprocedure),'TABLE(kind text, external_id text, title text, provider text, summary text, country text, area text, starts_on date, ends_on date, closes_at timestamp with time zone, venue text, published_on date, reviewed_at timestamp with time zone)','the public columns are exactly the allow-list');
select is((select count(*) from public.public_list_opportunities(null,50) o where to_jsonb(o)::text ilike '%PRIVATE%'),0::bigint,'no private requirement, note or source text appears in the list');
select is((select count(*) from public.public_get_opportunity('tender','r-pub-tender') o where to_jsonb(o)::text ilike '%PRIVATE%'),0::bigint,'no private requirement text appears in a tender detail');
select is((select closes_at is not null from public.public_get_opportunity('tender','r-pub-tender')),true,'tender closing time is public');
reset role;

select set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
set local role authenticated;
select is((select count(*) from public.public_list_opportunities(null, 50) where external_id like 'r-pub-%'),4::bigint,'signed-in users see the same preview');
reset role;
select is((select proacl::text from pg_proc where proname='public_opportunity_rows' and pronamespace='private'::regnamespace) ~ 'anon', false, 'private row function is not granted to anon');
select is((select has_function_privilege('anon','public.public_get_opportunity(text,text)','execute')),true,'anon can execute the public detail function');
select is((select has_function_privilege('public','public.public_list_opportunities(text,integer)','execute')),false,'PUBLIC pseudo-role has no direct grant');

reset role;
set local role anon;
select is((select count(*) from public.public_programme_funding(array['r-pub-fund-ok','r-pub-fund-unverified','r-pub-fund-hidden','r-pub-fund-none'])),1::bigint,'only the published and verified programme with an amount has a public amount');
select is((select amount_max from public.public_programme_funding(array['r-pub-fund-ok'])),50000::numeric,'the published ceiling is returned');
select is((select currency from public.public_programme_funding(array['r-pub-fund-ok'])),'MYR','in ringgit');
select is((select count(*) from public.public_programme_funding(array['r-pub-fund-unverified'])),0::bigint,'unverified: no amount');
select is((select count(*) from public.public_programme_funding(array['r-pub-fund-hidden'])),0::bigint,'unpublished: no amount');
select throws_ok('select count(*) from public.gov_programmes','42501',null,'anon still cannot read the programme table');
-- Restricted programme data must not reach anonymous callers through ANY projection (verification of migration 299, owner condition).
reset role;
insert into public.gov_programme_versions (id, programme_id, version_no, data, data_sha256, detection_method) values
 ('00000000-0000-4000-8000-000000051401','00000000-0000-4000-8000-000000051301',1,
  jsonb_build_object('description','Public description','info_url','https://example.test/info','application_url','https://example.test/PRIVATE-APPLY','requirements','PRIVATE REQUIREMENTS','documents',jsonb_build_array('PRIVATE DOCUMENT'),'eligibility','PRIVATE ELIGIBILITY','reviewer_notes','PRIVATE NOTE','evidence','PRIVATE EVIDENCE','rules',jsonb_build_array(jsonb_build_object('quote','PRIVATE RULE'))),
  repeat('9',64),'manual');
update public.gov_programmes set current_version_id='00000000-0000-4000-8000-000000051401' where id='00000000-0000-4000-8000-000000051301';
insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload,approved) values('r_pub_proj','a51','r-pub-event','event','{"url":"https://example.test/PRIVATE-ACTION"}',true);
set local role anon;
select is((select count(*) from public.gov_public_programme('r-pub-fund-ok')),1::bigint,'the published programme still has a public preview');
select is((select official_application_url from public.gov_public_programme('r-pub-fund-ok')),null,'anon never receives the official application link (members only)');
select is((select count(*) from public.gov_public_programme('r-pub-fund-ok') g where to_jsonb(g)::text ilike '%PRIVATE%'),0::bigint,'no requirement, document, note, evidence or rule text in the public programme detail');
select is((select count(*) from public.gov_list_public_programmes(100, 0) g where to_jsonb(g)::text ilike '%PRIVATE%'),0::bigint,'no restricted text in the public programme list');
select is((select count(*) from public.public_programme_funding(array['r-pub-fund-ok']) f where to_jsonb(f)::text ilike '%PRIVATE%'),0::bigint,'funding rows carry amounts only');
select throws_ok('select count(*) from public.gov_programme_versions','42501',null,'anon cannot read programme versions (requirements, documents, application data)');
select throws_ok('select count(*) from public.opportunity_actions','42501',null,'anon cannot read approved action links');
select is((select count(*) from public.public_programme_funding(array_cat(array(select 'zz' || g from generate_series(1,110) g), array['r-pub-fund-ok']))),0::bigint,'slugs beyond the first 100 are ignored');
select is((select count(*) from public.public_list_opportunities($$x' or 1=1 --$$, 50)),0::bigint,'an injection-shaped kind matches nothing');
select * from finish();
rollback;
