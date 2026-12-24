-- Everything below runs inside one transaction that is rolled back: no data survives the test file.
-- Synthetic users only (@example.test). Helper schema "tt" lives only for this transaction.
begin;
create extension if not exists pgtap with schema extensions;

create schema tt;
grant usage on schema tt to public;

create table tt.u (name text primary key, id uuid not null default gen_random_uuid(), email text not null);
grant select on tt.u to public;

create function tt.mkuser(p_name text, p_confirmed boolean default true, p_consent boolean default true) returns uuid
language plpgsql as $$
declare
  v_id uuid := gen_random_uuid();
  v_email text := p_name || '@example.test';
begin
  insert into auth.users (id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', v_email, case when p_confirmed then now() end, '{}'::jsonb,
    case when p_consent then '{"consents":{"terms":"2026-07","privacy":"2026-07"}}'::jsonb else '{}'::jsonb end, now(), now());
  insert into tt.u (name, id, email) values (p_name, v_id, v_email);
  return v_id;
end $$;

create function tt.uid(p_name text) returns uuid language sql stable as $$ select id from tt.u where name = p_name $$;

-- Become an authenticated API user with a given aal (same GUCs PostgREST sets).
create function tt.act(p_name text, p_aal text default 'aal1') returns void
language plpgsql as $$
declare v tt.u;
begin
  reset role;
  select * into v from tt.u where name = p_name;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v.id, 'role', 'authenticated', 'email', v.email, 'aal', p_aal)::text, true);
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

-- Setup helpers (run as postgres).
create function tt.fresh_mitra() returns void language plpgsql as $$
begin
  perform tt.pg();
  delete from public.organisations where type = 'mitra';
  update private.bootstrap_state set completed_at = null, completed_user_id = null;
end $$;

create function tt.mkorg(p_type public.org_type, p_name text, p_owner text, p_role public.member_role default 'owner')
returns uuid language plpgsql as $$
declare v_org uuid;
begin
  perform tt.pg();
  insert into public.organisations (type, name, created_by) values (p_type, p_name, tt.uid(p_owner)) returning id into v_org;
  insert into public.memberships (org_id, user_id, role) values (v_org, tt.uid(p_owner), p_role);
  return v_org;
end $$;

create function tt.addm(p_org uuid, p_user text, p_role public.member_role) returns void language plpgsql as $$
begin
  perform tt.pg();
  insert into public.memberships (org_id, user_id, role) values (p_org, tt.uid(p_user), p_role);
end $$;

-- Org ids by label, usable from any role inside SQL strings.
create table tt.o (label text primary key, id uuid not null);
grant select on tt.o to public;
create function tt.oid(p_label text) returns uuid language sql stable as $$ select id from tt.o where label = p_label $$;
create function tt.reg(p_label text, p_id uuid) returns uuid language plpgsql as $$
begin
  insert into tt.o (label, id) values (p_label, p_id);
  return p_id;
end $$;

select plan(36);

-- ============================ S6: RLS everywhere ============================
select is_empty(
  $$ select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'private') and c.relkind in ('r', 'p') and not c.relrowsecurity $$,
  'S6.1 no table in public/private has RLS disabled');

select is_empty(
  $$ select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p') and c.relname <> 'rate_limit_events'
       and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname
                       and p.cmd in ('SELECT', 'ALL')) $$,
  'S6.2 every public table except rate_limit_events has at least one SELECT policy');

select is(
  (select count(*)::int from pg_policies where (schemaname, tablename) in (('public', 'rate_limit_events'), ('private', 'bootstrap_state'))),
  0, 'S6.3 rate_limit_events and private.bootstrap_state have no policy at all (deny all for API roles)');

select is_empty(
  $$ select p.tablename || '.' || p.policyname from pg_policies p
     where p.schemaname = 'public' and p.cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL') and p.tablename <> 'profiles' $$,
  'S6.4 no write policies on any public table except profiles (all writes go through RPCs)');

select is_empty(
  $$ select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'private') and c.relkind in ('v', 'm')
       and not coalesce(c.reloptions @> array['security_invoker=true'], false) $$,
  'S6.5 every view/matview in public/private is security_invoker (none expected)');

-- =================== S7: function hygiene and privileges ===================
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private') and p.prosecdef
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and not coalesce(p.proconfig @> array['search_path=""'], false) $$,
  'S7.1 every SECURITY DEFINER function in public/private pins search_path to ""');

select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('public', 'private')
       and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
       and not coalesce(p.proconfig @> array['search_path=""'], false) $$,
  'S7.2 every function (definer or not) in public/private pins search_path to ""');

select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and has_function_privilege('anon', p.oid, 'EXECUTE')),
  array['compare_items', 'get_business_follow', 'get_catalogue_item', 'get_listing', 'get_listing_media', 'get_listing_media_object', 'get_post_comments', 'get_post_media_access', 'get_post_social', 'get_product_media_access', 'get_public_post', 'get_public_posts', 'gov_list_public_programmes', 'gov_public_programme', 'insight_extra', 'insight_get', 'insights_card_meta', 'insights_search', 'insights_trending', 'insights_upcoming', 'list_published_business_reviews', 'market_product', 'market_product_media_object', 'market_search', 'news_conditions', 'news_deadlines', 'news_get', 'news_list', 'public_biz_products', 'public_get_opportunity', 'public_list_opportunities', 'public_programme_funding', 'search_catalogue', 'search_listings'],
  'S7.3 anon can execute only approved public read RPCs, including the restricted government projection, nothing else in public or private');

select is_empty(
  $$ select n.nspname || '.' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname in ('public', 'private') and c.relkind in ('r', 'p', 'v', 'm', 'S')
       and (has_table_privilege('anon', c.oid, 'select,insert,update,delete,truncate,references,trigger')
            or has_any_column_privilege('anon', c.oid, 'select,insert,update,references')) $$,
  'S7.4 anon has no privilege on any table/view/sequence in public or private');

select ok(not has_schema_privilege('anon', 'private', 'USAGE') and not has_schema_privilege('public', 'private', 'USAGE'),
  'S7.5 anon / PUBLIC have no USAGE on schema private');

select is(
  (select array_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' order by (p.proname::text || '(' || pg_get_function_identity_arguments(p.oid) || ')') collate "default")
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  ARRAY(SELECT x FROM unnest(ARRAY['accept_invitation(p_token text)', 'create_invitation(p_org uuid, p_email text, p_role member_role)',
        'create_org(p_type org_type, p_name text)', 'decide_claim(p_claim uuid, p_decision text, p_reason text, p_expected_version integer)',
        'end_request(p_request uuid, p_status text, p_reason text)', 'enquiry_parties(p_enquiry uuid)', 'find_candidates(p_request uuid, p_broaden boolean)',
        'get_document_access(p_doc uuid)', 'get_listing(p_slug text)', 'get_listing_media(p_slugs text[])', 'get_listing_media_object(p_id uuid)', 'get_my_avatar()', 'get_request_for_seller(p_request uuid, p_seller_org uuid)',
        'get_verification_summary(p_org uuid)', 'get_visible_avatar(p_user uuid)', 'visible_avatars(p_users uuid[])', 'grant_consent(p_purpose text, p_version text)',
        'handle_report(p_report uuid, p_action text, p_note text)', 'invite_seller(p_request uuid, p_seller_org uuid)',
        'list_board_requests(p_seller_org uuid, p_category text, p_state text, p_offset integer, p_country text, p_currency text, p_amount_min numeric, p_amount_max numeric)',
        'delete_request_draft(p_request uuid)',
        'list_buyer_requests(p_org uuid)', 'list_org_listing_media(p_org uuid)', 'list_published_business_reviews(p_slug text)', 'list_request_matches(p_request uuid)',
        'list_seller_requests(p_seller_org uuid, p_filter text)', 'mark_notification_read(p_id uuid)',
        'open_listing_enquiry(p_buyer_org uuid, p_slug text, p_topic text, p_note text)',
        'public_get_opportunity(p_kind text, p_id text)', 'public_list_opportunities(p_kind text, p_limit integer)', 'public_programme_funding(p_slugs text[])', 'reinstate_listing(p_org uuid, p_reason text)', 'remove_document(p_doc uuid)', 'remove_listing_media(p_org uuid, p_kind text)', 'remove_member(p_org uuid, p_user uuid)', 'remove_my_avatar()',
        'remove_request(p_request uuid, p_reason text)', 'rename_org(p_org uuid, p_name text)',
        'report_content(p_type text, p_target text, p_reason text, p_note text)', 'republish_listing(p_org uuid)',
        'respond_to_invitation(p_request uuid, p_seller_org uuid, p_response text, p_note text)',
        'review_listing(p_org uuid, p_decision text, p_reason text, p_expected_version integer)',
        'revoke_invitation(p_invitation uuid)', 'save_business_profile(p_org uuid, p_data jsonb)',
        'save_listing_draft(p_org uuid, p_data jsonb, p_expected_version integer)',
        'save_representative(p_org uuid, p_name text, p_role text, p_email text, p_phone text)',
        'save_request_draft(p_org uuid, p_request uuid, p_key text, p_data jsonb, p_expected_version integer)',
        'search_listings(p_q text, p_category text, p_state text, p_limit integer, p_offset integer, p_categories text[], p_country text, p_halal text)',
        'set_accepting_requests(p_org uuid, p_value boolean)', 'set_member_role(p_org uuid, p_user uuid, p_role member_role)', 'set_request_visibility(p_request uuid, p_visibility text)',
        'start_review(p_claim uuid)', 'submit_claim(p_org uuid, p_type claim_type, p_document_ids uuid[], p_note text)',
        'submit_listing(p_org uuid, p_expected_version integer)', 'submit_request(p_request uuid, p_expected_version integer)',
        'suspend_listing(p_org uuid, p_reason text)', 'unpublish_listing(p_org uuid)', 'withdraw_claim(p_claim uuid)',
        'withdraw_consent(p_id uuid)', 'withdraw_listing_submission(p_org uuid)',
        'open_referral_enquiry(p_referral uuid)',
        'moderate_business_review(p_review uuid, p_status review_status, p_reason text)',
        'moderate_review_response(p_review uuid, p_approve boolean, p_reason text)',
        'post_enquiry_message(p_enquiry uuid, p_body text, p_key text)',
        'propose_referral(p_enquiry uuid, p_proposed_seller uuid)',
        'record_lead_activity(p_enquiry uuid, p_stage lead_stage, p_note text, p_follow_up timestamp with time zone)',
        'respond_to_business_review(p_review uuid, p_text text)',
        'respond_to_quote(p_quotation uuid, p_version uuid, p_action text, p_reason text, p_expected_version integer)',
        'respond_to_referral(p_referral uuid, p_accept boolean)',
        'save_quote_draft(p_enquiry uuid, p_draft jsonb, p_expected_version integer)',
        'send_quote_version(p_quotation uuid, p_expected_version integer)',
        'submit_business_review(p_enquiry uuid, p_rating integer, p_text text)',
        'withdraw_quote(p_quotation uuid, p_expected_version integer)',
        'accept_partner_invitation(p_token text)', 'approve_partner(p_org uuid, p_reason text)',
        'cancel_import(p_job uuid)', 'catalogue_stats()',
        'close_sourcing_request(p_request uuid, p_note text)', 'commit_import(p_job uuid, p_confirm_overwrite boolean)',
        'compare_items(p_ids uuid[])', 'get_catalogue_item(p_id uuid)',
        'get_import(p_org uuid, p_job uuid, p_kind text, p_offset integer)', 'get_my_product(p_org uuid, p_product uuid)',
        'get_product_for_review(p_product uuid)', 'get_product_media_access(p_media uuid)',
        'get_sourcing_request(p_request uuid)', 'get_supplier(p_supplier uuid)',
        'get_supplier_document_access(p_doc uuid)', 'handle_product_report(p_report uuid, p_action text, p_note text)',
        'list_imports(p_org uuid, p_supplier uuid, p_offset integer)', 'list_my_products(p_org uuid, p_supplier uuid, p_status text, p_offset integer, p_limit integer)',
        'list_my_sourcing_requests(p_buyer_org uuid, p_offset integer)', 'list_my_suppliers(p_org uuid)',
        'list_partner_orgs(p_status text, p_offset integer)', 'list_partner_requests(p_org uuid, p_status text, p_offset integer)',
        'list_product_reports(p_status text, p_offset integer)', 'list_product_reviews(p_offset integer)',
        'list_saved_products(p_offset integer)', 'list_supplier_reviews(p_scope text, p_offset integer)',
        'provision_partner(p_name text, p_owner_email text, p_display_name text)', 'publish_product(p_org uuid, p_product uuid, p_expected_version integer)',
        'reinstate_product(p_product uuid, p_reason text)', 'reinstate_supplier(p_supplier uuid, p_reason text)',
        'remove_product_media(p_media uuid)', 'remove_supplier_document(p_doc uuid)',
        'reply_sourcing_request(p_request uuid, p_note text)', 'report_product(p_product uuid, p_reason text, p_note text)',
        'resend_partner_invitation(p_org uuid, p_owner_email text)', 'respond_sourcing_request(p_request uuid, p_action text, p_note text, p_expected_version integer)',
        'review_product(p_product uuid, p_decision text, p_reason text, p_expected_version integer)', 'review_supplier(p_supplier uuid, p_decision text, p_reason text, p_checks text[], p_expected_version integer)',
        'save_partner_profile(p_org uuid, p_display_name text, p_contact_email text)', 'save_product(p_product uuid)',
        'save_product_draft(p_org uuid, p_supplier uuid, p_product uuid, p_data jsonb, p_expected_version integer)', 'save_supplier_draft(p_org uuid, p_supplier uuid, p_data jsonb, p_expected_version integer)',
        'search_catalogue(p_q text, p_category text, p_supplier uuid, p_moq_max numeric, p_price_min numeric, p_price_max numeric, p_currency text, p_offset integer, p_limit integer)', 'stage_import(p_partner_org uuid, p_supplier uuid, p_mode text, p_file_name text, p_sha256 text, p_rows jsonb)',
        'submit_product(p_org uuid, p_product uuid, p_expected_version integer)', 'submit_sourcing_request(p_buyer_org uuid, p_key text, p_items jsonb, p_destination_state text, p_destination_city text, p_needed_by date, p_notes text)',
        'submit_supplier(p_org uuid, p_supplier uuid, p_expected_version integer)', 'suspend_partner(p_org uuid, p_reason text)',
        'suspend_product(p_product uuid, p_reason text)', 'suspend_supplier(p_supplier uuid, p_reason text)',
        'unpublish_product(p_org uuid, p_product uuid)', 'unsave_product(p_product uuid)',
        'update_product_media(p_media uuid, p_alt text, p_sort integer)', 'withdraw_sourcing_request(p_request uuid)',
        'withdraw_supplier_submission(p_org uuid, p_supplier uuid)',
        'seller_lead_metrics(p_seller_org uuid)',
        'create_sourcing_rfq(p_buyer_org uuid, p_key text, p_items jsonb, p_partner_orgs uuid[], p_state text, p_city text, p_needed_by date, p_note text, p_source_request uuid)',
        'list_sourcing_rfqs(p_org uuid, p_offset integer)', 'get_sourcing_rfq(p_rfq uuid, p_partner uuid)',
        'send_sourcing_message(p_rfq uuid, p_partner uuid, p_body text)',
        'submit_sourcing_quote(p_rfq uuid, p_partner uuid, p_supplier uuid, p_currency text, p_lines jsonb, p_charges numeric, p_discount numeric, p_lead_days integer, p_terms text, p_valid_until date, p_expected_version integer)',
        'select_sourcing_quote(p_rfq uuid, p_quote uuid, p_expected_version integer)',
        'propose_sourcing_counter(p_quote uuid, p_total numeric, p_note text, p_expected_rfq_version integer)',
        'respond_sourcing_counter(p_counter uuid, p_action text)',
        'request_sourcing_sample(p_rfq uuid, p_partner uuid, p_item uuid, p_note text)',
        'update_sourcing_sample(p_sample uuid, p_status text, p_expected_version integer)',
        'save_sourcing_template(p_org uuid, p_title text, p_items jsonb)',
        'list_sourcing_templates(p_org uuid)', 'repeat_sourcing_rfq(p_rfq uuid)',
        'sourcing_timeline(p_rfq uuid, p_partner uuid)', 'sourcing_operations(p_offset integer)',
        'list_sourcing_partners()', 'list_sourcing_counters(p_rfq uuid, p_partner uuid)',
        'match_sourcing_rfq(p_rfq uuid, p_partner uuid)',
        'respond_sourcing_invitation(p_rfq uuid, p_partner uuid, p_accept boolean)',
        'change_sourcing_status(p_rfq uuid, p_action text, p_expected_version integer)',
        'authorize_sourcing_document_upload(p_rfq uuid, p_partner uuid)',
        'list_sourcing_documents(p_rfq uuid, p_partner uuid)', 'get_sourcing_document_access(p_doc uuid)',
        'remove_sourcing_document(p_doc uuid)',
        'gov_decide_proposal(p_proposal uuid, p_decision text, p_reason text, p_expected_status text)', 'gov_decide_source_change(p_change uuid, p_approve boolean, p_reason text)',
        'gov_list_programmes(p_funding_type text, p_query text, p_limit integer, p_offset integer, p_category text)', 'gov_list_public_programmes(p_limit integer, p_offset integer)', 'gov_propose_manual(p_source uuid, p_programme uuid, p_candidate jsonb, p_reason text)', 'gov_public_programme(p_slug text)', 'gov_review_page_change(p_change uuid, p_status text, p_note text)', 'gov_request_recheck(p_source uuid, p_reason text)', 'gov_propose_source_change(p_source uuid, p_change jsonb, p_reason text)',
        'gov_register_source(p_agency_code text, p_agency_name text, p_domain text, p_name text, p_type text, p_adapter text, p_hosts text[], p_urls text[], p_method text, p_restrictions text)',
        'gov_set_programme_state(p_programme uuid, p_state text, p_reason text)', 'gov_set_setting(p_key text, p_enabled boolean, p_reason text)',
        'gov_get_profile(p_org uuid)', 'gov_save_profile(p_org uuid, p_data jsonb, p_expected_version integer)', 'gov_save_programme(p_org uuid, p_programme uuid)',
        'gov_unsave_programme(p_org uuid, p_programme uuid)', 'gov_update_tracking(p_org uuid, p_programme uuid, p_data jsonb, p_expected_version integer)',
        'gov_list_saved(p_org uuid)', 'gov_get_programme(p_slug text)', 'gov_get_prefs()', 'gov_set_prefs(p_data jsonb)',
        'biz_product_save(p_org uuid, p_id uuid, p_data jsonb, p_expected_version integer)', 'biz_product_submit(p_org uuid, p_id uuid, p_expected_version integer)', 'biz_product_archive(p_org uuid, p_id uuid)',
        'biz_product_media_remove(p_org uuid, p_product uuid, p_media uuid)', 'biz_product_media_arrange(p_org uuid, p_product uuid, p_items jsonb)', 'biz_products_reorder(p_org uuid, p_ids uuid[])',
        'market_save(p_product uuid, p_saved boolean)', 'market_my_saves()', 'market_product(p_id uuid)', 'market_product_media_object(p_id uuid)',
        'market_search(p_q text, p_categories text[], p_state text, p_kind text, p_price text, p_availability text, p_sort text, p_limit integer, p_offset integer)',
        'admin_biz_products(p_status text)', 'admin_biz_product_decide(p_id uuid, p_decision text, p_note text, p_expected_version integer)', 'public_biz_products(p_slug text)',
        'news_list(p_category text, p_language text, p_sector text, p_state text, p_saved_only boolean, p_limit integer, p_offset integer)', 'news_get(p_id uuid)', 'news_deadlines(p_limit integer)',
        'news_save(p_id uuid)', 'news_unsave(p_id uuid)', 'news_get_prefs()', 'news_set_prefs(p_data jsonb)', 'admin_news_list()', 'admin_news_get(p_id uuid)',
        'news_conditions(p_ids uuid[])', 'admin_news_set_conditions(p_id uuid, p_conditions jsonb, p_notify boolean)', 'admin_news_conditions(p_id uuid)', 'admin_insight_save(p_id uuid, p_data jsonb)', 'admin_insight_detail(p_id uuid)', 'insight_get(p_key text)', 'admin_insight_extra_save(p_id uuid, p_data jsonb)', 'admin_news_media_add(p_post uuid, p_data jsonb)', 'admin_news_media_remove(p_post uuid, p_media uuid)', 'admin_news_feedback(p_post uuid)', 'admin_news_report_resolve(p_report uuid)', 'insight_extra(p_id uuid)', 'insights_card_meta(p_ids uuid[])', 'insights_upcoming(p_language text, p_limit integer)', 'insights_trending(p_language text, p_limit integer)', 'news_mark(p_post uuid, p_data jsonb)', 'news_my_marks()', 'news_report(p_post uuid, p_reason text, p_detail text)', 'insights_search(p_query text, p_language text, p_limit integer)',
        'admin_news_set_tags(p_id uuid, p_tags text[])', 'admin_news_tags(p_id uuid)',
        'admin_news_save(p_id uuid, p_data jsonb, p_expected_version integer)', 'admin_news_set_status(p_id uuid, p_status text, p_publish_at timestamp with time zone, p_expected_version integer)',
        'dash_dismiss(p_org uuid, p_key text)', 'dash_active_dismissals(p_org uuid)', 'set_guide_progress(p_guide text, p_org uuid, p_version integer, p_status text, p_step integer)',
        'set_marketing_consent(p_on boolean)', 'submit_privacy_request(p_type text, p_details text)', 'list_my_privacy_requests()',
        'admin_list_privacy_requests(p_status text)', 'admin_update_privacy_request(p_id uuid, p_status text, p_note text)',
        'list_duplicate_flags(p_status text)', 'resolve_duplicate_flag(p_flag uuid, p_decision text, p_note text)', 'find_published_duplicates(p_ssm text, p_name text)',
        'request_org_membership(p_slug text, p_message text)', 'list_join_requests(p_org uuid)', 'resolve_join_request(p_request uuid, p_decision text)', 'set_email_notifications(p_on boolean)', 'admin_mfa_required()',
        'gov_save_programme_me(p_programme uuid)', 'gov_confirm_programme(p_programme uuid, p_reason text)', 'gov_unsave_programme_me(p_programme uuid)', 'gov_list_saved_me()',
        'order_action(p_order uuid, p_action text, p_note text)', 'set_order_details(p_order uuid, p_service_date date, p_deposit_note text)', 'admin_order_issues(p_limit integer)',
        'list_reviewed_opportunities(p_kind text, p_query text, p_within_days integer)', 'list_reviewed_opportunity_actions()', 'get_reviewed_opportunity_detail(p_kind text, p_id text)',
        'review_opportunity_record(p_release text, p_kind text, p_id text, p_disposition text, p_reason text, p_review_until timestamp with time zone)',
        'review_opportunity_action(p_release text, p_action text, p_reason text, p_review_until timestamp with time zone)',
        'review_opportunity_rule(p_release text, p_rule_id text, p_rule jsonb, p_reason text)',
        'decide_opportunity_rule(p_release text, p_rule_id text, p_approve boolean, p_reason text)',
        'stage_opportunity_announcement(p_release text, p_id text, p_data jsonb)',
        'authorize_message_attachment_upload(p_enquiry uuid)', 'get_message_attachment_access(p_id uuid)', 'remove_staged_message_attachment(p_id uuid)',
        'post_enquiry_message_with_attachments(p_enquiry uuid, p_body text, p_key text, p_attachments uuid[])', 'get_public_posts(p_slug text, p_limit integer, p_offset integer)', 'get_post_social(p_posts uuid[])', 'get_post_comments(p_post uuid, p_limit integer, p_offset integer)', 'get_post_feed(p_filter text, p_limit integer, p_offset integer)', 'get_business_follow(p_slug text)', 'set_business_follow(p_slug text, p_follow boolean)', 'set_post_like(p_post uuid, p_like boolean)', 'set_post_save(p_post uuid, p_save boolean)', 'add_post_comment(p_post uuid, p_parent uuid, p_body text)', 'edit_post_comment(p_comment uuid, p_body text)', 'delete_post_comment(p_comment uuid)', 'report_post_comment(p_comment uuid, p_reason report_reason)', 'admin_list_post_comments(p_filter text)', 'admin_moderate_post_comment(p_comment uuid, p_action text, p_reason text)', 'get_public_post(p_post uuid)', 'get_post_media_access(p_media uuid)', 'save_business_post(p_org uuid, p_post uuid, p_data jsonb, p_expected_version integer)', 'set_business_post_status(p_org uuid, p_post uuid, p_action text)', 'list_org_posts(p_org uuid)', 'remove_post_media(p_org uuid, p_media uuid)', 'report_business_post(p_post uuid, p_reason report_reason, p_note text)', 'admin_list_posts(p_filter text)', 'admin_moderate_post(p_post uuid, p_action text, p_reason text)', 'support_submit(p_data jsonb)', 'support_my_tickets(p_limit integer, p_offset integer)', 'support_ticket(p_ticket uuid)', 'support_reply(p_ticket uuid, p_body text, p_files jsonb, p_reopen boolean)', 'support_discard_file(p_file uuid)', 'support_file_access(p_file uuid)', 'admin_support_list(p_filter jsonb)', 'admin_support_open_count()', 'admin_support_ticket(p_ticket uuid)', 'admin_support_update(p_ticket uuid, p_changes jsonb)', 'admin_support_message(p_ticket uuid, p_body text, p_internal boolean, p_status text)', 'admin_support_retry_email(p_email uuid)',
        'payment_create(p_org uuid, p_plan text)']) AS x ORDER BY x),
  'S7.6 authenticated can execute exactly the 286 allow-listed public RPCs (including the restricted government and reviewed-opportunity projection reads)');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
  array['can_manage_members', 'current_aal', 'current_consent_version', 'has_partner_involvement', 'has_permission', 'has_platform_permission', 'invalid_invitation', 'is_admin_role', 'is_enquiry_member', 'is_member',
        'request_buyer_org', 'request_has_open_report', 'requires_mfa', 'role_rank', 'shares_org'],
  'S7.7 authenticated can execute exactly the 15 allow-listed private helpers (14 + has_partner_involvement for the reviewer RLS branches, 000115) (not write_audit / check_rate_limit / raise_error / triggers)');

select is(
  (select array_agg(p.proname::text order by p.proname)
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('service_role', p.oid, 'EXECUTE')),
  array['bootstrap_first_admin', 'claim_notification_emails', 'email_recipient', 'email_suppress', 'email_unsubscribe', 'gov_claim_jobs', 'gov_complete_job', 'gov_dispatch_outbox', 'gov_enqueue_due_jobs', 'gov_enqueue_reminders', 'gov_fail_job', 'gov_job_source', 'gov_last_validators', 'gov_mark_email', 'gov_mark_missing', 'gov_mark_unchanged', 'gov_record_page', 'gov_submit_candidate', 'mark_notification_email', 'news_digest_candidates', 'news_digest_claim', 'news_digest_items', 'news_digest_posts', 'news_digest_release', 'news_send_reminders', 'opportunity_audience', 'opportunity_pending', 'opportunity_record', 'service_auth_attempt', 'service_claim_message_scans', 'service_claim_post_scans', 'service_claim_scans', 'service_claim_support_emails', 'service_claim_support_scans', 'service_complete_message_attachment_purge', 'service_complete_post_purge', 'service_complete_scan_purge', 'service_complete_sourcing_cleanup', 'service_complete_support_purge', 'service_expire_staged_message_attachments', 'service_finish_message_scan', 'service_finish_post_scan', 'service_finish_scan', 'service_finish_support_scan', 'service_list_message_attachment_purges', 'service_list_post_purges', 'service_list_scan_purges', 'service_list_sourcing_cleanup', 'service_list_support_purges', 'service_list_unscanned_documents', 'service_list_unscanned_message_attachments', 'service_list_unscanned_product_media', 'service_list_unscanned_supplier_documents', 'service_mark_support_email', 'service_org_recipient_emails', 'service_payment_callback', 'service_payment_fail', 'service_payment_set_bill', 'service_queue_sourcing_cleanup', 'service_record_auth_event', 'service_record_rejected_message_upload', 'service_record_rejected_upload', 'service_register_biz_product_media', 'service_register_document', 'service_register_listing_media', 'service_register_message_attachment', 'service_register_post_media', 'service_register_product_media', 'service_register_sourcing_document', 'service_register_supplier_document', 'service_register_support_file', 'service_register_user_avatar', 'service_requeue_scans', 'service_send_sourcing_reminders', 'service_set_product_media_scan', 'service_set_scan_result', 'service_set_supplier_document_scan', 'service_submit_interest', 'service_support_email_event', 'stats_record'],
  'S7.8 service_role executes exactly the 80 allow-listed service_* / bootstrap / worker functions from public (3 opportunity announcement RPCs, 8 up to Phase 4, 6 from Phase 5, 9 from Phase 6, 10 Phase 7 worker RPCs, 4 weekly digest RPCs, 2 notification email RPCs, 1 express interest, 5 scan queue, 8 message attachments, 3 Billplz payment RPCs)');

select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'private' and has_function_privilege('service_role', p.oid, 'EXECUTE') $$,
  'S7.9 service_role cannot execute any function in schema private (write_audit etc.)');

select ok(
  not has_table_privilege('service_role', 'public.audit_log', 'insert,update,delete,truncate'),
  'S7.10 service_role has no INSERT/UPDATE/DELETE/TRUNCATE privilege on audit_log');

select tt.svc();
select throws_ok($$ insert into public.audit_log (action) values ('forged') $$, '42501', null,
  'S7.11 service_role direct INSERT into audit_log is rejected (permission denied)');
select tt.pg();

select ok(
  not has_table_privilege('authenticated', 'public.audit_log', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.memberships', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.organisations', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.invitations', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.role_permissions', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.consents', 'insert,update,delete,truncate')
  and not has_table_privilege('authenticated', 'public.rate_limit_events', 'select,insert,update,delete,truncate'),
  'S7.12 authenticated has no write privilege on identity/audit tables and no access to rate_limit_events');

select ok(
  not has_column_privilege('authenticated', 'public.invitations', 'token_hash', 'select')
  and has_column_privilege('authenticated', 'public.invitations', 'email', 'select'),
  'S7.13 token_hash is not column-selectable by authenticated (other invitation columns are)');

select ok(
  not has_table_privilege('authenticated', 'private.bootstrap_state', 'select,insert,update,delete')
  and not has_table_privilege('service_role', 'private.bootstrap_state', 'select,insert,update,delete'),
  'S7.14 bootstrap_state is not accessible to authenticated or service_role');

select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.profiles'::regclass and a.attnum > 0
     and has_column_privilege('authenticated', 'public.profiles', a.attname, 'update')),
  array['display_name', 'language'],
  'S7.15 authenticated may update only profiles.display_name and profiles.language');

select ok(not has_function_privilege('authenticated', 'private.has_org_involvement(uuid, uuid)', 'EXECUTE')
      and not has_function_privilege('anon', 'private.has_org_involvement(uuid, uuid)', 'EXECUTE')
      and not has_function_privilege('service_role', 'private.has_org_involvement(uuid, uuid)', 'EXECUTE'),
  'S7.30 private.has_org_involvement is not executable by authenticated, anon or service_role');

-- anon behaves as expected over real statements
select tt.anon();
select throws_ok($$ select * from public.organisations $$, '42501', null, 'S7.16 anon select on organisations denied');
select throws_ok($$ select * from public.audit_log $$, '42501', null, 'S7.17 anon select on audit_log denied');
select throws_ok($$ select public.create_org('business', 'Anon Org') $$, '42501', null, 'S7.18 anon cannot call create_org');
select throws_ok($$ select public.accept_invitation(repeat('a', 64)) $$, '42501', null, 'S7.19 anon cannot call accept_invitation');
select throws_ok($$ select public.bootstrap_first_admin('x@example.test') $$, '42501', null, 'S7.20 anon cannot call bootstrap_first_admin');
select throws_ok($$ select public.service_record_auth_event(gen_random_uuid(), 'auth.login') $$, '42501', null,
  'S7.21 anon cannot call service_record_auth_event');
select throws_ok($$ select private.write_audit('x', null, null, null, '{}'::jsonb) $$, '42501', null,
  'S7.22 anon cannot call private.write_audit');

-- authenticated cannot reach internal functions
select tt.pg();
select tt.mkuser('tt_s7_user');
select tt.act('tt_s7_user');
select throws_ok($$ select private.write_audit('forged.event', null, null, null, '{}'::jsonb) $$, '42501', null,
  'S7.23 authenticated cannot call private.write_audit');
select throws_ok($$ select private.check_rate_limit('x', 1, interval '1 hour') $$, '42501', null,
  'S7.24 authenticated cannot call private.check_rate_limit');
select throws_ok($$ select public.bootstrap_first_admin('tt_s7_user@example.test') $$, '42501', null,
  'S7.25 authenticated cannot call bootstrap_first_admin');
select throws_ok($$ select public.service_record_auth_event(gen_random_uuid(), 'auth.login') $$, '42501', null,
  'S7.26 authenticated cannot call service_record_auth_event');
select throws_ok($$ select * from public.rate_limit_events $$, '42501', null, 'S7.27 authenticated cannot read rate_limit_events');
select throws_ok($$ select * from private.bootstrap_state $$, '42501', null, 'S7.28 authenticated cannot read private.bootstrap_state');
select throws_ok($$ select token_hash from public.invitations $$, '42501', null, 'S7.29 authenticated cannot select token_hash');

select tt.pg();
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'),
  132, 'S6.6 inventory: exactly 132 expected public tables exist (release branch plus opportunity research, listing media, product photos, saved listings, message_attachments, business posts, support tickets, payments and org_plan_memberships; new tables must come with RLS tests)');

select * from finish();
rollback;
