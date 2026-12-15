-- Business owners may send verification documents for review while the malware scan is still outstanding.
-- submit_claim now accepts 'pending' and 'failed' (not yet scanned) documents; 'infected' and removed ones are still refused.
-- Deliberately unchanged: decide_claim (approval needs every attached document clean) and get_document_access (only clean
-- files are ever served). Without a scanner every upload is unscanned, so the 50-documents-per-organisation limit is what
-- bounds unscanned storage; it is now serialised per organisation. CREATE OR REPLACE keeps the existing grants.

create or replace function public.submit_claim(p_org uuid, p_type public.claim_type, p_document_ids uuid[], p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_claim public.verification_claims;
  v_snapshot jsonb;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_ids uuid[] := coalesce(p_document_ids, array[]::uuid[]);
  v_version integer;
  v_valid integer;
begin
  if v_user is null then perform private.raise_error('unauthenticated'); end if;
  if not private.has_permission(p_org, 'verification:submit') then perform private.raise_error('forbidden'); end if;
  perform private.require_consent();
  perform private.check_rate_limit('submitclaim:' || v_user, 30, interval '1 hour');
  if v_note is not null and (char_length(v_note) > 1000 or v_note ~ '[\x01-\x08\x0b\x0c\x0e-\x1f]') then
    perform private.raise_error('invalid', 'invalid_note');
  end if;
  if cardinality(v_ids) < 1 or cardinality(v_ids) > 5 then perform private.raise_error('invalid', 'document_count'); end if;

  perform private.ensure_claim(p_org, p_type, v_user);
  select * into v_claim from public.verification_claims c where c.org_id = p_org and c.claim_type = p_type for update;
  if v_claim.status not in ('draft', 'needs_info', 'rejected', 'stale', 'withdrawn') then
    perform private.raise_error('conflict', 'claim_not_resubmittable');
  end if;

  v_snapshot := private.claim_snapshot(p_org, p_type);
  if v_snapshot is null then perform private.raise_error('conflict', 'details_incomplete'); end if;

  select count(*) into v_valid from public.verification_documents d
  where d.id = any (v_ids) and d.org_id = p_org and d.claim_id = v_claim.id and d.removed_at is null and d.scan_status <> 'infected';
  if v_valid <> cardinality(array(select distinct x from unnest(v_ids) x)) then
    perform private.raise_error('conflict', 'documents_not_ready');
  end if;

  v_version := v_claim.version + 1;
  insert into public.verification_claim_documents (claim_id, version, document_id)
  select v_claim.id, v_version, d from unnest(v_ids) d group by d;

  update public.verification_claims set
    status = 'submitted', version = v_version, snapshot = v_snapshot, owner_note = v_note,
    submitted_at = now(), submitted_by = v_user, reviewer_id = null, decided_at = null, decided_by = null,
    decision_reason = null, updated_at = now()
  where id = v_claim.id;

  perform private.add_event(v_claim.id, p_org, v_user, case when v_claim.version = 0 then 'submitted' else 'resubmitted' end,
    jsonb_build_object('version', v_version, 'documents', cardinality(v_ids)));
  perform private.write_audit('verification.submitted', p_org, 'verification_claim', v_claim.id::text,
    jsonb_build_object('claim_type', p_type, 'version', v_version));
  return jsonb_build_object('claim_id', v_claim.id, 'version', v_version);
end;
$$;

create or replace function public.service_register_document(
  p_org uuid, p_user uuid, p_claim_type public.claim_type, p_doc_type public.doc_type, p_display_name text,
  p_mime text, p_size bigint, p_sha256 text, p_storage_path text, p_scan_status public.scan_status, p_scan_engine text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claim uuid;
  v_id uuid;
  v_name text := btrim(coalesce(p_display_name, ''));
begin
  -- Defence in depth: the server already authorised the user, the database re-checks the same rule.
  if not exists (
    select 1 from public.memberships m
    join public.organisations o on o.id = m.org_id and o.status = 'active' and o.type = 'business'
    join public.role_permissions rp on rp.role = m.role and rp.permission = 'verification:submit'
    where m.org_id = p_org and m.user_id = p_user and m.status = 'active'
  ) then
    perform private.raise_error('forbidden');
  end if;
  if (p_claim_type = 'business_registration' and p_doc_type not in ('ssm_certificate', 'ssm_form', 'business_licence'))
     or (p_claim_type = 'business_location' and p_doc_type not in ('address_proof', 'business_licence', 'ssm_certificate'))
     or (p_claim_type = 'representative_authority' and p_doc_type not in ('authorisation_letter', 'ssm_form', 'other')) then
    perform private.raise_error('invalid', 'invalid_doc_type');
  end if;
  if p_scan_status = 'infected' then perform private.raise_error('invalid', 'infected_not_stored'); end if;
  -- One upload at a time per organisation, so parallel uploads cannot pass the limit together.
  perform pg_advisory_xact_lock(hashtextextended('verification_documents:' || p_org, 0));
  if (select count(*) from public.verification_documents d where d.org_id = p_org and d.removed_at is null) >= 50 then
    perform private.raise_error('conflict', 'document_limit_reached');
  end if;
  if char_length(v_name) < 1 or v_name ~ '[[:cntrl:]]' then perform private.raise_error('invalid', 'invalid_name'); end if;

  v_claim := private.ensure_claim(p_org, p_claim_type, p_user);
  insert into public.verification_documents (org_id, claim_id, doc_type, display_name, mime_type, size_bytes, sha256,
    storage_path, scan_status, scan_engine, scanned_at, uploaded_by)
  values (p_org, v_claim, p_doc_type, left(v_name, 120), p_mime, p_size, p_sha256, p_storage_path, p_scan_status, p_scan_engine,
    case when p_scan_status in ('clean', 'failed') then now() end, p_user)
  returning id into v_id;

  perform private.add_event(v_claim, p_org, p_user, 'document_uploaded',
    jsonb_build_object('document_id', v_id, 'doc_type', p_doc_type, 'scan_status', p_scan_status));
  return v_id;
end;
$$;
