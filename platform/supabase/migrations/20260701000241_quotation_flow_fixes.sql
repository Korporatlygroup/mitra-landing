-- Quotation flow fixes. Additive: one constraint relaxed, one private helper, five functions re-declared from their latest
-- definitions (000104; send_quote_version from 000232). Grants are kept by "create or replace"; permission checks are unchanged
-- and accepted quotations and sent versions stay immutable.

-- 1. Messages (and "request changes" reasons, which become messages) may have several lines: CR, LF and TAB only.
alter table public.enquiry_messages
  drop constraint enquiry_messages_body_check,
  add constraint enquiry_messages_body_check check (char_length(body) between 1 and 4000 and translate(body, E'\t\r\n', '') !~ '[[:cntrl:]]');

-- 4. A new version may be drafted and sent while negotiating, and again after a declined, withdrawn or expired quotation.
-- "Expired" is also a quotation still marked 'sent' whose current version is past its validity. Never after 'accepted'.
create function private.quote_open_for_draft(p_status public.quote_status, p_version uuid)
returns boolean language sql stable set search_path = '' as $$
  select p_status in ('draft','revision_requested','declined','withdrawn','expired')
    or (p_status = 'sent' and exists (select 1 from public.quotation_versions v where v.id = p_version and v.valid_until <= now()))
$$;
revoke all on function private.quote_open_for_draft(public.quote_status, uuid) from public, anon, authenticated, service_role;

create or replace function public.post_enquiry_message(p_enquiry uuid, p_body text, p_key text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.enquiries; v_org uuid; v_id uuid;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into e from public.enquiries where id=p_enquiry for update;
  if e.id is null or not private.is_enquiry_member(p_enquiry) then perform private.raise_error('not_found'); end if;
  if e.status in ('closed','blocked') then perform private.raise_error('conflict','enquiry_closed'); end if;
  if e.buyer_request_id is not null and exists(select 1 from public.buyer_requests r where r.id=e.buyer_request_id and r.status <> 'open') then
    perform private.raise_error('conflict','request_not_open');
  end if;
  v_org := case when private.has_permission(e.buyer_org_id,'enquiry:write') then e.buyer_org_id
                when private.has_permission(e.seller_org_id,'enquiry:write') then e.seller_org_id end;
  if v_org is null then perform private.raise_error('forbidden'); end if;
  if p_body is null or char_length(btrim(p_body,E' \t\r\n')) not between 1 and 4000 or char_length(p_body) > 4000
     or translate(p_body,E'\t\r\n','') ~ '[[:cntrl:]]'
     or p_key is null or char_length(p_key) not between 8 and 100 then perform private.raise_error('invalid','invalid_message'); end if;
  select id into v_id from public.enquiry_messages where enquiry_id=p_enquiry and sender_user_id=auth.uid() and client_key=p_key;
  if v_id is not null then return v_id; end if;
  perform private.check_rate_limit('message:'||auth.uid(),60,interval '1 hour');
  insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body,client_key)
  values(p_enquiry,auth.uid(),v_org,btrim(p_body,E' \t\r\n'),p_key)
  on conflict(enquiry_id,sender_user_id,client_key) do update set body=public.enquiry_messages.body
  returning id into v_id;
  update public.enquiries set status=case when v_org=e.buyer_org_id then 'awaiting_seller'::public.enquiry_status else 'awaiting_buyer'::public.enquiry_status end,
    updated_at=now(),version=version+1 where id=e.id and status <> 'closed';
  perform private.notify_org(case when v_org=e.buyer_org_id then e.seller_org_id else e.buyer_org_id end,
    'enquiry:write','enquiry.message','enquiry',e.id::text);
  perform private.write_audit('enquiry.message',v_org,'enquiry',e.id::text,jsonb_build_object('message_id',v_id));
  return v_id;
end $$;

create or replace function public.save_quote_draft(p_enquiry uuid,p_draft jsonb,p_expected_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare e public.enquiries; q public.quotations;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into e from public.enquiries where id=p_enquiry for update;
  if e.id is null or not private.is_enquiry_member(p_enquiry) then perform private.raise_error('not_found'); end if;
  if not private.has_permission(e.seller_org_id,'quote:send') then perform private.raise_error('forbidden'); end if;
  if e.status in ('closed','blocked') then perform private.raise_error('conflict','enquiry_closed'); end if;
  if p_draft is null or jsonb_typeof(p_draft) <> 'object' or pg_column_size(p_draft)>30000 then perform private.raise_error('invalid','invalid_quote'); end if;
  select * into q from public.quotations where enquiry_id=p_enquiry for update;
  if q.id is null then
    if p_expected_version <> 0 then perform private.raise_error('conflict','stale_version'); end if;
    insert into public.quotations(enquiry_id,seller_org_id,buyer_org_id,created_by)
    values(e.id,e.seller_org_id,e.buyer_org_id,auth.uid()) returning * into q;
  else
    if q.version <> p_expected_version or not private.quote_open_for_draft(q.status,q.current_version_id) then perform private.raise_error('conflict','stale_version'); end if;
    update public.quotations set version=version+1,updated_at=now() where id=q.id returning * into q;
  end if;
  insert into public.quotation_drafts(quotation_id,seller_org_id,data) values(q.id,e.seller_org_id,p_draft)
  on conflict(quotation_id) do update set data=excluded.data,updated_at=now();
  perform private.write_audit('quote.draft',e.seller_org_id,'quotation',q.id::text,'{}'::jsonb);
  return q.id;
end $$;

create or replace function public.send_quote_version(p_quotation uuid,p_expected_version integer)
returns uuid language plpgsql security definer set search_path = '' as $$
declare q public.quotations; e public.enquiries; d jsonb; li jsonb; v_id uuid; v_subtotal numeric(14,2):=0;
  v_qty numeric(12,3); v_price numeric(12,2); v_line numeric(14,2); v_fee numeric(14,2); v_tax numeric(14,2);
  v_idx integer:=0; v_expiry timestamptz;
  v_book date; v_done date; v_dep text; v_opt text; v_ctext text; v_today date := (now() at time zone 'Asia/Kuala_Lumpur')::date;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into q from public.quotations where id=p_quotation for update;
  if q.id is null or not private.is_enquiry_member(q.enquiry_id) then perform private.raise_error('not_found'); end if;
  if not private.has_permission(q.seller_org_id,'quote:send') then perform private.raise_error('forbidden'); end if;
  if q.version <> p_expected_version or not private.quote_open_for_draft(q.status,q.current_version_id) then perform private.raise_error('conflict','stale_version'); end if;
  select * into e from public.enquiries where id=q.enquiry_id for update;
  if e.status in ('closed','blocked') or (e.buyer_request_id is not null and exists(select 1 from public.buyer_requests r where r.id=e.buyer_request_id and r.status <> 'open')) then
    perform private.raise_error('conflict','enquiry_closed');
  end if;
  select data into d from public.quotation_drafts where quotation_id=q.id;
  if d is null then perform private.raise_error('invalid','invalid_quote'); end if;
  if d->>'currency' <> 'MYR' or char_length(btrim(coalesce(d->>'scope',''))) not between 3 and 2000
     or char_length(btrim(coalesce(d->>'tax_treatment',''))) not between 3 and 500
     or char_length(btrim(coalesce(d->>'delivery_timing',''))) not between 3 and 500
     or jsonb_typeof(d->'lines') <> 'array' or jsonb_array_length(d->'lines') not between 1 and 50
     or coalesce(d->>'delivery_fee','') !~ '^\d{1,10}(\.\d{1,2})?$'
     or coalesce(d->>'tax_amount','') !~ '^\d{1,10}(\.\d{1,2})?$'
     or coalesce(d->>'valid_until','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ]' then
    perform private.raise_error('invalid','invalid_quote');
  end if;
  begin v_expiry:=(d->>'valid_until')::timestamptz; exception when others then perform private.raise_error('invalid','invalid_date'); end;
  if v_expiry <= now()+interval '1 hour' or v_expiry > now()+interval '90 days' then perform private.raise_error('invalid','invalid_date'); end if;
  -- Booking terms (WP4). When the draft carries them they are all validated; the app always sends them, older drafts and API callers may omit them.
  if d ? 'booking_date' then
    begin
      if coalesce(d->>'booking_date','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad'; end if;
      v_book := (d->>'booking_date')::date;
      if coalesce(d->>'completion_by','') <> '' then
        if d->>'completion_by' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad'; end if;
        v_done := (d->>'completion_by')::date;
      end if;
    exception when others then perform private.raise_error('invalid','invalid_date'); end;
    if v_book < v_today or v_book > v_today + 730 or (v_done is not null and (v_done < v_book or v_done > v_book + 730)) then
      perform private.raise_error('invalid','invalid_date');
    end if;
    v_dep := btrim(coalesce(d->>'deposit_terms',''));
    v_opt := coalesce(d->>'cancellation_option','');
    v_ctext := nullif(btrim(coalesce(d->>'cancellation_text','')),'');
    if char_length(v_dep) not between 3 and 500 or v_opt not in ('free_7d','deposit_kept','no_cancel','custom')
       or (v_opt = 'custom' and (v_ctext is null or char_length(v_ctext) not between 3 and 500)) then
      perform private.raise_error('invalid','invalid_terms');
    end if;
    if v_opt <> 'custom' then v_ctext := null; end if;
  end if;
  v_fee:=(d->>'delivery_fee')::numeric; v_tax:=(d->>'tax_amount')::numeric;
  for li in select value from jsonb_array_elements(d->'lines') loop
    if jsonb_typeof(li)<>'object' or char_length(btrim(coalesce(li->>'description',''))) not between 1 and 500
       or char_length(btrim(coalesce(li->>'unit',''))) not between 1 and 40
       or coalesce(li->>'quantity','') !~ '^\d{1,9}(\.\d{1,3})?$'
       or coalesce(li->>'unit_price','') !~ '^\d{1,10}(\.\d{1,2})?$' then perform private.raise_error('invalid','invalid_line'); end if;
    v_qty:=(li->>'quantity')::numeric; v_price:=(li->>'unit_price')::numeric;
    if v_qty<=0 then perform private.raise_error('invalid','invalid_quantity'); end if;
    v_line:=round(v_qty*v_price,2); v_subtotal:=v_subtotal+v_line;
    if v_subtotal+v_fee+v_tax > 999999999999.99 then perform private.raise_error('invalid','amount_too_large'); end if;
    v_idx:=v_idx+1;
  end loop;
  insert into public.quotation_versions(quotation_id,version_number,currency,scope_text,exclusions,tax_treatment,delivery_timing,terms_text,valid_until,subtotal,delivery_fee,tax_amount,total,
    booking_date,completion_by,deposit_terms,cancellation_option,cancellation_text)
  values(q.id,coalesce((select max(version_number)+1 from public.quotation_versions where quotation_id=q.id),1),'MYR',btrim(d->>'scope'),left(d->>'exclusions',2000),btrim(d->>'tax_treatment'),btrim(d->>'delivery_timing'),left(d->>'terms',2000),v_expiry,v_subtotal,v_fee,v_tax,v_subtotal+v_fee+v_tax,
    v_book,v_done,nullif(v_dep,''),nullif(v_opt,''),v_ctext)
  returning id into v_id;
  v_idx:=0;
  for li in select value from jsonb_array_elements(d->'lines') loop
    v_qty:=(li->>'quantity')::numeric; v_price:=(li->>'unit_price')::numeric;
    v_line:=round(v_qty*v_price,2);
    insert into public.quotation_line_items(quote_version_id,description,quantity,unit,unit_price,line_total,sort_order)
    values(v_id,btrim(li->>'description'),v_qty,btrim(li->>'unit'),v_price,v_line,v_idx);
    v_idx:=v_idx+1;
  end loop;
  -- A quotation that lapsed while still 'sent' is marked expired first, so the new version is a real status change (and gets its event).
  update public.quotations set status='expired' where id=q.id and status='sent';
  update public.quotations set status='sent',current_version_id=v_id,version=version+1,updated_at=now() where id=q.id;
  delete from public.quotation_drafts where quotation_id=q.id;
  update public.enquiries set status='awaiting_buyer',version=version+1,updated_at=now() where id=e.id;
  perform private.notify_org(q.buyer_org_id,'enquiry:write','quote.sent','quotation',q.id::text);
  perform private.write_audit('quote.sent',q.seller_org_id,'quotation',q.id::text,jsonb_build_object('version_id',v_id));
  return v_id;
end $$;

-- 6. Every answer to a quotation hands the conversation back to the seller (it no longer says it is waiting for the customer).
create or replace function public.respond_to_quote(p_quotation uuid,p_version uuid,p_action text,p_reason text,p_expected_version integer)
returns text language plpgsql security definer set search_path = '' as $$
declare q public.quotations; v public.quotation_versions; e public.enquiries; v_status public.quote_status;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into q from public.quotations where id=p_quotation for update;
  if q.id is null or not private.is_enquiry_member(q.enquiry_id) then perform private.raise_error('not_found'); end if;
  if not private.has_permission(q.buyer_org_id,'enquiry:write') then perform private.raise_error('forbidden'); end if;
  if q.version <> p_expected_version or q.status <> 'sent' or q.current_version_id is distinct from p_version then
    perform private.raise_error('conflict','stale_version'); end if;
  select * into v from public.quotation_versions where id=p_version and quotation_id=q.id;
  if v.id is null or v.valid_until <= now() then perform private.raise_error('conflict','quote_expired'); end if;
  select * into e from public.enquiries where id=q.enquiry_id for update;
  if e.status in ('closed','blocked') or (e.buyer_request_id is not null and exists(select 1 from public.buyer_requests r where r.id=e.buyer_request_id and r.status <> 'open')) then
    perform private.raise_error('conflict','enquiry_closed'); end if;
  if p_action='request_revision' then
    if char_length(btrim(coalesce(p_reason,''),E' \t\r\n')) not between 3 and 1000 then perform private.raise_error('invalid','reason_required'); end if;
    v_status:='revision_requested';
  elsif p_action='accept' then v_status:='accepted';
  elsif p_action='decline' then v_status:='declined';
  else perform private.raise_error('invalid','invalid_decision'); end if;
  update public.quotations set status=v_status,accepted_version_id=case when v_status='accepted' then v.id else null end,
    version=version+1,updated_at=now() where id=q.id;
  update public.enquiries set status='awaiting_seller',
    version=version+1,updated_at=now() where id=e.id;
  if v_status='revision_requested' then
    insert into public.enquiry_messages(enquiry_id,sender_user_id,sender_org_id,body)
    values(e.id,auth.uid(),q.buyer_org_id,btrim(p_reason,E' \t\r\n'));
  end if;
  perform private.notify_org(q.seller_org_id,'quote:send','quote.'||v_status::text,'quotation',q.id::text);
  perform private.write_audit('quote.'||v_status::text,q.buyer_org_id,'quotation',q.id::text,jsonb_build_object('version_id',v.id));
  return v_status::text;
end $$;

create or replace function public.withdraw_quote(p_quotation uuid,p_expected_version integer)
returns void language plpgsql security definer set search_path = '' as $$
declare q public.quotations;
begin
  if auth.uid() is null then perform private.raise_error('unauthenticated'); end if;
  select * into q from public.quotations where id=p_quotation for update;
  if q.id is null or not private.is_enquiry_member(q.enquiry_id) then perform private.raise_error('not_found'); end if;
  if not private.has_permission(q.seller_org_id,'quote:send') then perform private.raise_error('forbidden'); end if;
  if q.status <> 'sent' or q.version <> p_expected_version then perform private.raise_error('conflict','stale_version'); end if;
  update public.quotations set status='withdrawn',version=version+1,updated_at=now() where id=q.id;
  update public.enquiries set status='awaiting_seller',version=version+1,updated_at=now() where id=q.enquiry_id and status not in ('closed','blocked');
  perform private.notify_org(q.buyer_org_id,'enquiry:write','quote.withdrawn','quotation',q.id::text);
  perform private.write_audit('quote.withdrawn',q.seller_org_id,'quotation',q.id::text,'{}'::jsonb);
end $$;
