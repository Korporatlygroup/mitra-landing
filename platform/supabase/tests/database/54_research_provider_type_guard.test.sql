-- Only government agencies and government-backed banks can be published from the research queue (new publishes only).
-- Runs in one rolled-back transaction with synthetic data only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

insert into public.opportunity_releases(id,source_sha256,record_count) values('test_provider54',repeat('a',64),6);
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at)
select 'test_provider54','event',k,
  jsonb_build_object('title','Synthetic event '||k,'start_date',(current_date+10)::text,'end_date',(current_date+11)::text)
    || case when t is null then '{}'::jsonb else jsonb_build_object('provider_type',t) end,
  repeat('b',64),'verified','Synthetic evidence checked',gen_random_uuid(),now()
from (values ('gov','government'),('bank','government_backed_bank'),('private','private'),('undecided','owner_decision_needed'),('missing',null)) v(k,t);
-- Already published before the guard, with no provider type: must be left alone.
insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,disposition,reason,reviewed_by,reviewed_at,review_until)
values('test_provider54','event','legacy',jsonb_build_object('title','Legacy published event','start_date',(current_date+10)::text,'end_date',(current_date+11)::text),
  repeat('c',64),'published','Published before the guard',gen_random_uuid(),now(),now()+interval '30 days');

create function pg_temp.publish(p text) returns void language sql as $$
  update public.opportunity_research set disposition='published', reason='Synthetic publish', review_until=now()+interval '30 days'
  where release_id='test_provider54' and external_id=p;
$$;

select lives_ok($$select pg_temp.publish('gov')$$, 'a government provider can be published');
select lives_ok($$select pg_temp.publish('bank')$$, 'a government-backed bank can be published');
select throws_ok($$select pg_temp.publish('private')$$, '22023', 'only government or government-backed bank providers can be published', 'a private provider cannot');
select throws_ok($$select pg_temp.publish('undecided')$$, '22023', 'only government or government-backed bank providers can be published', 'an undecided provider cannot');
select throws_ok($$select pg_temp.publish('missing')$$, '22023', 'only government or government-backed bank providers can be published', 'a record without a provider type cannot');
select is((select disposition from public.opportunity_research where release_id='test_provider54' and external_id='private'), 'verified', 'the refused record keeps its status');
select is((select disposition from public.opportunity_research where release_id='test_provider54' and external_id='legacy'), 'published', 'an already published record is untouched');
select lives_ok($$update public.opportunity_research set review_until=now()+interval '60 days', disposition='published', reason='Recheck extended'
  where release_id='test_provider54' and external_id='legacy'$$, 'an already published record can still be updated');
select lives_ok($$update public.opportunity_research set disposition='rejected', reason='Removed: private organiser'
  where release_id='test_provider54' and external_id='legacy'$$, 'and can still be rejected');

select * from finish();
rollback;
