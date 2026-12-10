-- Everything below runs inside one transaction that is rolled back: no data survives the test file. Synthetic users only.
begin;
create extension if not exists pgtap with schema extensions;
select plan(22);

create schema tt;
grant usage on schema tt to public;
create table tt.ids (label text primary key, id uuid);
grant select, insert, update on tt.ids to public;
create function tt.id(p_label text) returns uuid language sql stable as $$ select id from tt.ids where label = p_label $$;
create function tt.reg(p_label text, p_id uuid) returns uuid language plpgsql as $$
begin
  insert into tt.ids (label, id) values (p_label, p_id) on conflict (label) do update set id = excluded.id;
  return p_id;
end $$;
create function tt.act(p_label text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', tt.id(p_label), 'role', 'authenticated', 'aal', 'aal1')::text, true);
  set local role authenticated;
end $$;
create function tt.mkparty(p_user text, p_org text, p_type public.org_type) returns void language plpgsql as $$
declare v_user uuid := gen_random_uuid(); v_org uuid;
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_user, 'authenticated', 'authenticated', p_user || '@example.test', now(), '{}'::jsonb,
    '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb, now(), now());
  insert into public.organisations (type, name, created_by) values (p_type, p_org || ' test business', v_user) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, v_user, 'owner');
  perform tt.reg(p_user, v_user);
  perform tt.reg(p_org, v_org);
end $$;
create function tt.draft(p_valid interval default interval '7 days') returns jsonb language sql as $$
  select jsonb_build_object('currency','MYR','scope','Uniforms','tax_treatment','Tax included as stated','delivery_timing','Within three weeks',
    'valid_until',(now()+p_valid)::text,'delivery_fee','5.00','tax_amount','0.00',
    'lines',jsonb_build_array(jsonb_build_object('description','Uniforms','quantity','2','unit','pieces','unit_price','10.00')))
$$;
create function tt.estatus() returns text language sql security definer as $$ select status::text from public.enquiries where id = tt.id('E') $$;
create function tt.qv() returns integer language sql security definer as $$ select version from public.quotations where id = tt.id('Q') $$;
create function tt.cur() returns uuid language sql security definer as $$ select current_version_id from public.quotations where id = tt.id('Q') $$;

select tt.mkparty('qf_buyer', 'B', 'buyer');
select tt.mkparty('qf_seller', 'S', 'business');
insert into public.enquiries(buyer_org_id,seller_org_id,origin,topic,opened_by_org_id,created_by)
values(tt.id('B'),tt.id('S'),'listing','Quotation flow',tt.id('B'),tt.id('qf_buyer'));
select tt.reg('E', id) from public.enquiries where topic = 'Quotation flow';

-- The new helper is not callable through the API.
select is(has_function_privilege('authenticated', 'private.quote_open_for_draft(public.quote_status,uuid)', 'execute'), false, 'authenticated cannot execute the helper');
select is(has_function_privilege('anon', 'public.save_quote_draft(uuid,jsonb,integer)', 'execute'), false, 'anon still cannot save drafts');

-- Multi-line messages.
select tt.act('qf_buyer');
select lives_ok($$ select public.post_enquiry_message(tt.id('E'), E'Line one\r\nLine two\n\tindented', 'qf-key-0001') $$, 'CR, LF and TAB are allowed');
select throws_ok($$ select public.post_enquiry_message(tt.id('E'), E'bad\x01byte', 'qf-key-0002') $$, 'PT422', null, 'other control characters are refused');
select throws_ok($$ select public.post_enquiry_message(tt.id('E'), E'\n\t\n', 'qf-key-0003') $$, 'PT422', null, 'a blank message is refused');

-- Request changes with a multi-line reason.
select tt.act('qf_seller');
select tt.reg('Q', public.save_quote_draft(tt.id('E'), tt.draft(), 0));
select tt.reg('V1', public.send_quote_version(tt.id('Q'), tt.qv()));
select tt.act('qf_buyer');
select is(public.respond_to_quote(tt.id('Q'), tt.id('V1'), 'request_revision', E'Add shirts\nand caps', tt.qv()), 'revision_requested', 'a multi-line reason is accepted');

-- Declined, then a new version.
select tt.act('qf_seller');
select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv());
select tt.reg('V2', public.send_quote_version(tt.id('Q'), tt.qv()));
select throws_ok($$ select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv()) $$, 'PT409', null, 'no new draft while a quotation waits for the buyer');
select tt.act('qf_buyer');
select public.respond_to_quote(tt.id('Q'), tt.id('V2'), 'decline', null, tt.qv());
select is(tt.estatus(), 'awaiting_seller', 'after decline the enquiry no longer waits for the customer');
select tt.act('qf_seller');
select lives_ok($$ select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv()) $$, 'a draft is allowed after decline');
select lives_ok($$ select public.send_quote_version(tt.id('Q'), tt.qv()) $$, 'a new version can be sent after decline');

-- Withdrawn, then a new version.
select public.withdraw_quote(tt.id('Q'), tt.qv());
select is(tt.estatus(), 'awaiting_seller', 'after withdrawal the enquiry no longer waits for the customer');
select lives_ok($$ select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv()) $$, 'a draft is allowed after withdrawal');
select lives_ok($$ select public.send_quote_version(tt.id('Q'), tt.qv()) $$, 'a new version can be sent after withdrawal');

-- Expired while still marked sent: versions are immutable, so insert a lapsed one as postgres and point the quotation at it.
reset role;
with v as (
  insert into public.quotation_versions(quotation_id,version_number,currency,scope_text,tax_treatment,delivery_timing,valid_until,subtotal,delivery_fee,tax_amount,total)
  values(tt.id('Q'),90,'MYR','Lapsed offer','No tax','Soon',now()-interval '1 day',1,0,0,1) returning id
) select tt.reg('VX', id) from v;
update public.quotations set current_version_id = tt.id('VX') where id = tt.id('Q');
select tt.act('qf_buyer');
select throws_ok($$ select public.respond_to_quote(tt.id('Q'), tt.id('VX'), 'accept', null, tt.qv()) $$, 'PT409', null, 'an expired quotation cannot be accepted');
select tt.act('qf_seller');
select lives_ok($$ select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv()) $$, 'a draft is allowed after expiry');
select tt.reg('V5', public.send_quote_version(tt.id('Q'), tt.qv()));
select is(tt.cur(), tt.id('V5'), 'the new version is current');
select is((select count(*)::int from public.deal_events where enquiry_id = tt.id('E') and kind = 'quote.sent' and ref_id = tt.id('V5')), 1, 'it gets its own quote.sent event');

-- Accepted is final.
select tt.act('qf_buyer');
select is(public.respond_to_quote(tt.id('Q'), tt.id('V5'), 'accept', null, tt.qv()), 'accepted', 'the buyer accepts');
select is(tt.estatus(), 'awaiting_seller', 'after acceptance the enquiry no longer waits for the customer');
select tt.act('qf_seller');
select throws_ok($$ select public.save_quote_draft(tt.id('E'), tt.draft(), tt.qv()) $$, 'PT409', null, 'no draft after acceptance');
select throws_ok($$ select public.send_quote_version(tt.id('Q'), tt.qv()) $$, 'PT409', null, 'no send after acceptance');
reset role;
select throws_ok($$ update public.quotation_versions set total = 0 where id = tt.id('V5') $$, 'PT409', null, 'the accepted version is still immutable');

select * from finish();
rollback;
