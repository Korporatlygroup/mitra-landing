-- Everything below runs inside one transaction that is rolled back: no data survives the test file. Synthetic users only.
-- Message attachments (migration 370): RLS, conversation isolation, sending, scanning states, removal and expiry.
begin;
create extension if not exists pgtap with schema extensions;
select plan(59);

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
create function tt.anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
end $$;
create function tt.svc() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;
create function tt.pg() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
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
-- Registers a stored file as the service role would (a fresh random path inside the conversation's folder).
create function tt.file(p_label text, p_enquiry text, p_user text, p_status public.scan_status default 'pending', p_ext text default 'png', p_mime text default 'image/png')
returns uuid language plpgsql as $$
declare v_id uuid;
begin
  perform tt.svc();
  v_id := public.service_register_message_attachment(tt.id(p_enquiry), tt.id(p_user), p_label || '.' || p_ext, p_mime, 2048, repeat('a', 64),
    'enq/' || tt.id(p_enquiry)::text || '/' || gen_random_uuid()::text || '.' || p_ext, 640, 480, p_status, case when p_status = 'clean' then 'clamd' end);
  perform tt.pg();
  perform tt.reg(p_label, v_id);
  return v_id;
end $$;
create function tt.visible(p_label text) returns integer language sql security invoker as $$
  select count(*)::integer from public.message_attachments where id = tt.id(p_label)
$$;
grant execute on function tt.visible(text), tt.file(text, text, text, public.scan_status, text, text) to public;

select tt.mkparty('ma_buyer', 'B', 'buyer');
select tt.mkparty('ma_seller', 'S', 'business');
select tt.mkparty('ma_other', 'O', 'business');
select tt.mkparty('ma_third', 'T', 'business');
insert into public.enquiries (buyer_org_id, seller_org_id, origin, topic, opened_by_org_id, created_by)
values (tt.id('B'), tt.id('S'), 'listing', 'Attachments one', tt.id('B'), tt.id('ma_buyer')),
       (tt.id('B'), tt.id('T'), 'listing', 'Attachments two', tt.id('B'), tt.id('ma_buyer'));
select tt.reg('E', id) from public.enquiries where topic = 'Attachments one';
select tt.reg('E2', id) from public.enquiries where topic = 'Attachments two';

-- Grants -----------------------------------------------------------------------------------------------------------------
select is(has_function_privilege('anon', 'public.get_message_attachment_access(uuid)', 'execute'), false, 'anon cannot ask for an attachment');
select is(has_function_privilege('authenticated', 'public.service_register_message_attachment(uuid,uuid,text,text,bigint,text,text,integer,integer,public.scan_status,text)', 'execute'), false, 'a signed-in user cannot register files directly');
select is(has_function_privilege('authenticated', 'public.service_claim_message_scans(integer,integer)', 'execute'), false, 'a signed-in user cannot claim scans');
select is(has_function_privilege('service_role', 'public.service_finish_message_scan(uuid,uuid,text,text,text)', 'execute'), true, 'the service role can record scan results');
select is((select count(*)::integer from storage.buckets where id = 'message-attachments' and public = false and file_size_limit = 10485760), 1, 'the bucket is private with a 10 MiB limit');
select is((select count(*)::integer from pg_policies where schemaname = 'storage' and tablename = 'objects' and (qual like '%message-attachments%' or with_check like '%message-attachments%')), 0, 'no storage policy gives any API role access to the bucket');

-- Authorising an upload -----------------------------------------------------------------------------------------------------
select tt.act('ma_buyer');
select is(public.authorize_message_attachment_upload(tt.id('E')), tt.id('B'), 'the buyer may attach to their own conversation');
select tt.act('ma_other');
select throws_ok($$ select public.authorize_message_attachment_upload(tt.id('E')) $$, 'PT404', null, 'someone outside the conversation gets not found');
select tt.anon();
select throws_ok($$ select public.authorize_message_attachment_upload(tt.id('E')) $$, '42501', null, 'anon cannot authorise an upload');

-- Registering (service role) ------------------------------------------------------------------------------------------------
select tt.file('photo1', 'E', 'ma_buyer');
select tt.file('doc1', 'E', 'ma_buyer', 'pending', 'pdf', 'application/pdf');
select tt.file('clean1', 'E', 'ma_buyer', 'clean');
select tt.file('other1', 'E2', 'ma_buyer');
select tt.svc();
select throws_ok($$ select public.service_register_message_attachment(tt.id('E'), tt.id('ma_other'), 'x.png', 'image/png', 10, repeat('b', 64), 'enq/' || tt.id('E')::text || '/' || gen_random_uuid()::text || '.png', 1, 1, 'pending', null) $$,
  'PT403', null, 'a user outside the conversation cannot register a file in it');
select throws_ok($$ select public.service_register_message_attachment(tt.id('E'), tt.id('ma_buyer'), 'x.png', 'image/png', 10, repeat('b', 64), 'enq/' || tt.id('E2')::text || '/' || gen_random_uuid()::text || '.png', 1, 1, 'pending', null) $$,
  'PT422', null, 'a path in another conversation folder is refused');
select throws_ok($$ select public.service_register_message_attachment(tt.id('E'), tt.id('ma_buyer'), 'x.png', 'image/png', 10, repeat('b', 64), 'enq/' || tt.id('E')::text || '/' || gen_random_uuid()::text || '.png', 1, 1, 'infected', null) $$,
  'PT422', null, 'an infected file is never registered');
select throws_ok($$ select public.service_register_message_attachment(tt.id('E'), tt.id('ma_buyer'), 'x.exe', 'application/x-msdownload', 10, repeat('b', 64), 'enq/' || tt.id('E')::text || '/' || gen_random_uuid()::text || '.png', 1, 1, 'pending', null) $$,
  '23514', null, 'a type outside the allow-list is refused by the table itself');
select throws_ok($$ select public.service_register_message_attachment(tt.id('E'), tt.id('ma_buyer'), 'x.png', 'image/png', 10485761, repeat('b', 64), 'enq/' || tt.id('E')::text || '/' || gen_random_uuid()::text || '.png', 1, 1, 'pending', null) $$,
  '23514', null, 'more than 10 MiB is refused by the table itself');
select tt.pg();

-- Row level security: a file that was not sent is private to its uploader -----------------------------------------------------------
select tt.act('ma_buyer');
select is(tt.visible('photo1'), 1, 'the uploader sees their unsent file');
select tt.act('ma_seller');
select is(tt.visible('photo1'), 0, 'the other party does not see an unsent file');
select tt.act('ma_other');
select is(tt.visible('photo1'), 0, 'an outsider does not see it either');
select tt.anon();
select throws_ok($$ select id from public.message_attachments $$, '42501', null, 'anon has no access to the table');
select tt.act('ma_buyer');
select throws_ok($$ select storage_path from public.message_attachments $$, '42501', null, 'the storage path is not readable through the API');
select throws_ok($$ select sha256 from public.message_attachments $$, '42501', null, 'the hash is not readable through the API');
select throws_ok($$ insert into public.message_attachments (enquiry_id, uploader_org_id, display_name, mime_type, size_bytes, sha256, storage_path)
  values (tt.id('E'), tt.id('B'), 'x', 'image/png', 1, repeat('a', 64), 'enq/x') $$, '42501', null, 'nobody can insert through the API');

-- Sending ---------------------------------------------------------------------------------------------------------------------
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), '', 'ma-key-0001', array[]::uuid[]) $$, 'PT422', null, 'an empty message with no files is refused');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'hi', 'ma-key-0002', array[tt.id('other1')]) $$, 'PT409', null, 'a file from another conversation cannot be attached');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'hi', 'ma-key-0003', array[tt.id('photo1'), tt.id('photo1')]) $$, 'PT422', null, 'the same file twice is refused');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'hi', 'ma-key-0004', array(select gen_random_uuid() from generate_series(1, 6))) $$, 'PT422', null, 'more than 5 files is refused');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'hi', 'ma-key-0005', array[gen_random_uuid()]) $$, 'PT409', null, 'an unknown file id is refused');
select is((select count(*)::integer from public.enquiry_messages where enquiry_id = tt.id('E') and client_key like 'ma-key-000%'), 0, 'a refused send leaves no message behind');
select tt.act('ma_seller');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'hi', 'ma-key-0006', array[tt.id('photo1')]) $$, 'PT409', null, 'the other party cannot send someone else''s file');
select tt.act('ma_buyer');
select tt.reg('M1', public.post_enquiry_message_with_attachments(tt.id('E'), 'Here is the drawing', 'ma-key-1001', array[tt.id('photo1'), tt.id('doc1')]));
select is((select count(*)::integer from public.message_attachments where message_id = tt.id('M1')), 2, 'both files are attached to the message');
select is((select array_agg(id order by position) from public.message_attachments where message_id = tt.id('M1')), array[tt.id('photo1'), tt.id('doc1')], 'the files keep the order the sender chose');
select is(public.post_enquiry_message_with_attachments(tt.id('E'), 'Here is the drawing', 'ma-key-1001', array[tt.id('photo1'), tt.id('doc1')]), tt.id('M1'), 'sending again with the same key returns the same message');
select is((select count(*)::integer from public.enquiry_messages where enquiry_id = tt.id('E') and client_key = 'ma-key-1001'), 1, 'and no second message');
select tt.reg('M2', public.post_enquiry_message_with_attachments(tt.id('E'), '', 'ma-key-1002', array[tt.id('clean1')]));
select is((select body from public.enquiry_messages where id = tt.id('M2')), '', 'a message may be only a file');
select throws_ok($$ select public.post_enquiry_message(tt.id('E'), '', 'ma-key-1003') $$, 'PT422', null, 'the original function still requires text');
select tt.act('ma_seller');
select is(tt.visible('photo1'), 1, 'after sending, the other party sees the file');
select tt.act('ma_other');
select is(tt.visible('photo1'), 0, 'an outsider still does not');
select tt.act('ma_buyer');
select is(tt.visible('other1'), 1, 'a file in another conversation stays in that conversation (visible to its own uploader only)');
select tt.act('ma_third');
select is(tt.visible('other1'), 0, 'and not to the other conversation''s members while unsent');

-- Access: only sent and clean files, only for members --------------------------------------------------------------------------------
select tt.act('ma_seller');
select is(public.get_message_attachment_access(tt.id('photo1')), null, 'a file still being scanned cannot be fetched');
select is(public.get_message_attachment_access(tt.id('clean1')) ->> 'mime_type', 'image/png', 'a sent clean file gives its type to a member');
select tt.act('ma_other');
select is(public.get_message_attachment_access(tt.id('clean1')), null, 'an outsider gets nothing');
select tt.anon();
select throws_ok($$ select public.get_message_attachment_access(tt.id('clean1')) $$, '42501', null, 'anon cannot call it at all');

-- Scanning ---------------------------------------------------------------------------------------------------------------------
select tt.pg();
create temp table claimed on commit drop as select * from public.service_claim_message_scans(10);
grant select on claimed to public;
select is((select count(*)::integer from claimed where id in (tt.id('photo1'), tt.id('doc1'))), 2, 'the two pending files are claimed');
select is((select count(*)::integer from claimed where id = tt.id('clean1')), 0, 'a clean file is not claimed');
select is(public.service_finish_message_scan(tt.id('photo1'), (select lease from claimed where id = tt.id('photo1')), 'clean', 'clamd', repeat('f', 64)), 'integrity', 'a clean result for different bytes is not accepted as clean');
select is((select scan_status::text from public.message_attachments where id = tt.id('photo1')), 'failed', 'it is held back, not served');
select is(public.service_finish_message_scan(tt.id('doc1'), (select lease from claimed where id = tt.id('doc1')), 'clean', 'clamd', repeat('a', 64)), 'clean', 'the exact bytes are accepted as clean');
select is(public.service_finish_message_scan(tt.id('doc1'), gen_random_uuid(), 'clean', 'clamd', repeat('a', 64)), 'stale', 'a result with a lease that is not current changes nothing');
select tt.file('virus1', 'E', 'ma_seller');
create temp table claimed2 on commit drop as select * from public.service_claim_message_scans(10);
grant select on claimed2 to public;
select is(public.service_finish_message_scan(tt.id('virus1'), (select lease from claimed2 where id = tt.id('virus1')), 'infected', 'clamd'), 'infected', 'an infected result is recorded');
select is((select scan_purge from public.message_attachments where id = tt.id('virus1')), true, 'and the object is queued for removal');
select is((select count(*)::integer from public.audit_log where action = 'enquiry.attachment_blocked' and entity_id = tt.id('E')::text), 1, 'a blocked file leaves an audit row');
select tt.act('ma_seller');
select throws_ok($$ select public.post_enquiry_message_with_attachments(tt.id('E'), 'x', 'ma-key-2001', array[tt.id('virus1')]) $$, 'PT409', null, 'a blocked file cannot be sent');
select is(public.get_message_attachment_access(tt.id('doc1')) ->> 'display_name', 'doc1.pdf', 'a file that came back clean can be fetched by the other party');

-- Removal and expiry ------------------------------------------------------------------------------------------------------------
select tt.file('gone1', 'E', 'ma_buyer');
select tt.act('ma_seller');
select throws_ok($$ select public.remove_staged_message_attachment(tt.id('gone1')) $$, 'PT404', null, 'only the uploader can take back a file');
select tt.act('ma_buyer');
select lives_ok($$ select public.remove_staged_message_attachment(tt.id('gone1')) $$, 'the uploader can take it back before sending');
select is(tt.visible('gone1'), 0, 'it disappears');
select throws_ok($$ select public.remove_staged_message_attachment(tt.id('photo1')) $$, 'PT404', null, 'a file that was sent cannot be removed this way');
select tt.pg();
select is((select count(*)::integer from public.service_list_message_attachment_purges(50) where storage_path = (select storage_path from public.message_attachments where id = tt.id('gone1'))), 1, 'the removed object is listed for deletion');
select tt.file('stale1', 'E', 'ma_buyer');
update public.message_attachments set created_at = now() - interval '25 hours' where id = tt.id('stale1');
select is(public.service_expire_staged_message_attachments(), 1, 'an unsent file older than a day expires');

select * from finish();
rollback;
