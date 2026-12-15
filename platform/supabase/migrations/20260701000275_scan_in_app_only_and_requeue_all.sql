-- Release B follow-up.
-- 1. Scan results are told in the app only: the sweep works through files that existing users uploaded long ago, and must not
--    start emailing them (otherwise the same as migration 246).
create or replace function private.enqueue_notification_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind like 'gov.%' or new.kind in ('news_reminder', 'news_match') then return new; end if;
  if new.kind ~ '^(verification|supplier|product)\.(file_rejected|file_replace|scan_delayed|scan_stuck)$' then return new; end if;
  insert into private.notification_email_queue (notification_id, status, last_error)
  select new.id,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'skipped' else 'pending' end,
         case when exists (select 1 from public.email_preferences p where p.user_id = new.user_id and not p.transactional) then 'opted_out' end
  on conflict (notification_id) do nothing;
  return new;
end;
$$;

-- 2. "Scan now" without a claim (p_claim null) also restarts supplier documents, product images and documents not yet sent,
--    so nothing that gave up is stuck. With a claim it is unchanged.
create or replace function public.service_requeue_scans(p_claim uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t text;
  v_count integer := 0;
  v_rows integer;
begin
  if p_claim is not null then
    update public.verification_documents d set scan_attempts = 0, scan_next_at = now()
    from public.verification_claim_documents j
    where j.document_id = d.id and j.claim_id = p_claim and d.removed_at is null
      and d.scan_status in ('pending', 'failed') and coalesce(d.scan_reason, 'unavailable') = 'unavailable';
    get diagnostics v_count = row_count;
    return v_count;
  end if;
  foreach t in array array['verification_documents', 'supplier_documents', 'product_media'] loop
    execute format($f$update public.%I set scan_attempts = 0, scan_next_at = now()
      where removed_at is null and scan_status in ('pending', 'failed') and coalesce(scan_reason, 'unavailable') = 'unavailable'$f$, t);
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;
