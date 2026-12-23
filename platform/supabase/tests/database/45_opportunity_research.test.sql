begin;
create extension if not exists pgtap with schema extensions;
select plan(36);

insert into public.opportunity_releases(id,source_sha256,record_count) values('test_research',repeat('a',64),1);
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
values('test_research','event','test-event',
  '{"title":"Synthetic event","country":"MY","area":"Kuala Lumpur","start_date":"2027-01-01","end_date":"2027-01-02","sectors":["food"],"source_ids":["s1"],"reviewer_notes":"private note"}',
  repeat('b',64),'published','Synthetic fixture reviewed',gen_random_uuid(),now(),now()+interval '1 day');
insert into public.opportunity_sources(release_id,source_id,payload) values('test_research','s1','{"url":"https://example.test/register"}');
insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload,approved,review_until,reviewed_by,reviewed_at)
values('test_research','a1','test-event','event','{"source_id":"s1","url":"https://example.test/register","label":"Visitor information","role":"visitor"}',true,now()+interval '1 day',gen_random_uuid(),now());
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at)
values('test_research','programme','test-programme','{"official_name":"Synthetic programme","official_programme_url":"https://example.test/programme","availability_status":"Active and accepting applications"}',repeat('e',64),'verified','Official evidence checked',gen_random_uuid(),now());
insert into public.opportunity_rules(release_id,rule_id,programme_id,payload)
values('test_research','test-rule','test-programme','{"rule_type":"mandatory","verification_status":"Official source cited","inok_candidate_field":"age_min","operator":"gte","value":18,"evidence_url":"https://example.test/programme"}');
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at)
values('test_research','announcement','test-announcement','{"title":"Synthetic policy news","summary":"Synthetic policy announcement for local tests.","publisher":"Synthetic Ministry","official_url":"https://example.test/news"}',repeat('2',64),'verified','Official evidence checked',gen_random_uuid(),now());

select is((select count(*) from public.opportunity_research where release_id='test_research'),3::bigint,'fixtures inserted');
set local role anon;
select throws_ok('select count(*) from public.opportunity_research','42501','permission denied for table opportunity_research','anonymous raw research denied');
select throws_ok('select count(*) from public.list_reviewed_opportunities()','42501','permission denied for function list_reviewed_opportunities','anonymous projection denied');
select throws_ok('select public.get_reviewed_opportunity_detail(''event'',''test-event'')','42501','permission denied for function get_reviewed_opportunity_detail','anonymous detail denied');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',gen_random_uuid(),'role','authenticated')::text,true);
set local role authenticated;
select is((select count(*) from public.opportunity_research where release_id='test_research'),0::bigint,'ordinary user cannot read raw research');
select is((select count(*) from public.list_reviewed_opportunities('event',null) where external_id='test-event'),1::bigint,'reviewed event discoverable');
select is((public.get_reviewed_opportunity_detail('event','test-event')->>'source_url'),'https://example.test/register','detail exposes the official source without private notes');
select is((select count(*) from public.list_reviewed_opportunity_actions() where external_id='test-event'),1::bigint,'reviewed action discoverable');
select throws_ok('select public.review_opportunity_record(''test_research'',''event'',''test-event'',''rejected'',''Unapproved edit'',null)','42501','not permitted','ordinary user cannot review');
select throws_ok($$select public.review_opportunity_rule('test_research','test-rule','{"field":"age_min","op":"gte","value":18,"quote":"At least 18 years old"}','Official source checked')$$,
  '42501','not permitted','ordinary user cannot approve matcher rule');
select throws_ok($$select public.decide_opportunity_rule('test_research','test-rule',true,'Unapproved decision')$$,
  '42501','not permitted','ordinary user cannot decide matcher rule');
select throws_ok($$select public.stage_opportunity_announcement('test_research','test-announcement','{"title":"Synthetic policy news"}')$$,
  '42501','not permitted','ordinary user cannot stage an article');
reset role;

insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','event','second-event','{"title":"Second synthetic event","provider_type":"government","start_date":"2027-01-01","end_date":"2027-01-02"}',repeat('c',64));
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','event','hold-event','{"title":"Held synthetic event","calendar_state":"hold","start_date":"2027-01-01","end_date":"2027-01-02"}',repeat('d',64));
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','event','past-event',jsonb_build_object('title','Past event','calendar_state','scheduled','start_date',(current_date-2)::text,'end_date',(current_date-1)::text),repeat('f',64));
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256)
values('test_research','tender','passed-briefing',jsonb_build_object('title','Tender with passed mandatory briefing','closes_at',(now()+interval '10 days')::text,'briefing_required_at',(now()-interval '1 day')::text),repeat('1',64));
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
select throws_ok($$select public.review_opportunity_rule('test_research','test-rule','{"field":"age_max","op":"gte","value":18,"quote":"At least 18 years old"}','Official source checked')$$,
  '22023','rule requires verified official evidence and a supported mandatory mapping','reviewer cannot change the mapped field');
select throws_ok($$select public.review_opportunity_rule('test_research','test-rule','{"field":"age_min","op":"gte","value":21,"quote":"At least 21 years old"}','Official source checked')$$,
  '22023','matcher value must equal cited research value','reviewer cannot change the age threshold');
select lives_ok($$select public.review_opportunity_rule('test_research','test-rule','{"field":"age_min","op":"gte","value":18,"quote":"At least 18 years old"}','Official source checked')$$,
  'reviewer proposes exact quoted mandatory rule');
select is((select proposed_rule->>'field' from public.opportunity_rules where rule_id='test-rule'),'age_min','proposal retains the reviewed matcher field');
select lives_ok($$select public.stage_opportunity_announcement('test_research','test-announcement',
  '{"title":"Synthetic policy news","summary":"Synthetic policy announcement for local tests.","body":"Synthetic announcement for business readers, pending editorial review.","category":"news","language":"en","source_url":"https://example.test/news","publisher":"Synthetic Ministry"}')$$,
  'verified announcement becomes a News draft');
select throws_ok($$select public.stage_opportunity_announcement('test_research','test-announcement',
  '{"title":"Synthetic policy news","summary":"Synthetic policy announcement for local tests.","body":"Synthetic announcement for business readers, pending editorial review.","category":"news","language":"en","source_url":"https://example.test/news","publisher":"Synthetic Ministry"}')$$,
  '23505','article already exists for this source and title','repeated article staging is idempotently rejected');
select is((select count(*) from public.news_posts where source_url='https://example.test/news' and title='Synthetic policy news'),1::bigint,
  'only one News draft exists for the researched announcement');
select throws_ok($$select public.decide_opportunity_rule('test_research','test-rule',true,'Same reviewer attempted approval')$$,
  '42501','a different publisher must review a pending rule for a verified programme','same reviewer cannot approve a matching rule');
select lives_ok($$select public.review_opportunity_record('test_research','event','second-event','verified','Official evidence checked',null)$$,'first reviewer verifies');
select lives_ok($$select public.review_opportunity_record('test_research','event','past-event','verified','Past dates examined',null)$$,'past event can be classified before hold');
select lives_ok($$select public.review_opportunity_record('test_research','tender','passed-briefing','verified','Briefing date examined',null)$$,'tender with passed briefing can be classified');
select public.review_opportunity_record('test_research','event','hold-event','verified','Held evidence examined',null);
select throws_ok($$select public.review_opportunity_record('test_research','event','second-event','published','Second review attempted',now()+interval '1 day')$$,
  '42501','a separate reviewer must verify this record before publication','same reviewer cannot publish');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_content'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select lives_ok($$select public.decide_opportunity_rule('test_research','test-rule',true,'Independent official quotation check')$$,
  'second reviewer approves the rule');
select is((select approved_rule->>'field' from public.opportunity_rules where rule_id='test-rule'),'age_min','approved rule retains independently checked matcher field');
select lives_ok($$select public.review_opportunity_record('test_research','event','second-event','published','Independent evidence review',now()+interval '1 day')$$,'second reviewer publishes');
select throws_ok($$select public.review_opportunity_record('test_research','event','past-event','published','Past event attempted',now()+interval '1 day')$$,
  '22023','held or past event cannot be published','past event remains unpublished');
select throws_ok($$select public.review_opportunity_record('test_research','tender','passed-briefing','published','Tender attempted',now()+interval '1 day')$$,
  '22023','closed tender or passed mandatory briefing cannot be published','passed mandatory briefing blocks tender publication');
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
insert into public.gov_agencies(code,name,domain) values('RESEARCHTEST','Synthetic Research Agency','example.test');
insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,allowed_method)
select id,'Synthetic research source','manual','manual',array['example.test'],array['https://example.test/programme'],'manual_entry'
from public.gov_agencies where code='RESEARCHTEST';
insert into public.gov_programmes(source_id,agency_id,external_key,slug,name,publication_state,verification_status,application_status)
select s.id,s.agency_id,'research-test-programme','research-test-programme','Synthetic reviewed programme','hidden','pending_review','closed'
from public.gov_sources s where s.name='Synthetic research source';
insert into public.gov_change_proposals(source_id,programme_id,external_key,kind,candidate,candidate_sha256,proposed_by)
select s.id,p.id,p.external_key,'new',
  '{"name":"Synthetic reviewed programme","info_url":"https://example.test/programme","application_status":"closed","rules":[],"terms":[]}'::jsonb,
  encode(extensions.digest(convert_to('{"name":"Synthetic reviewed programme","info_url":"https://example.test/programme","application_status":"closed","rules":[],"terms":[]}'::jsonb::text,'utf8'),'sha256'),'hex'),
  (select id from opp_users where role='admin_super')
from public.gov_programmes p join public.gov_sources s on s.id=p.source_id where p.external_key='research-test-programme';
update public.gov_settings set enabled=true where key='publishing_enabled';
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_super'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select throws_ok($$select public.gov_decide_proposal((select id from public.gov_change_proposals where external_key='research-test-programme'),'approve','Same reviewer attempted publication','pending')$$,
  'PT403','second_person_required','research proposer cannot publish their own programme');
reset role;
select set_config('request.jwt.claims',json_build_object('sub',(select id from opp_users where role='admin_content'),'role','authenticated','aal','aal2')::text,true);
set local role authenticated;
select lives_ok($$select public.gov_decide_proposal((select id from public.gov_change_proposals where external_key='research-test-programme'),'approve','Synthetic closed programme accepted','pending')$$,
  'existing publisher workflow accepts a staged hidden programme');
select is((select publication_state from public.gov_programmes where external_key='research-test-programme'),'published',
  'approved hidden programme becomes a Navigator listing');
reset role;
select * from finish();
rollback;
