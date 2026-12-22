-- GSSK 2027 catalogue intake.
-- The MOTAC announcement is authoritative for the dates, ceiling and application route.
-- The 2027 guidelines and appendices were retrieved from the MOTAC-linked Google Drive folder.
-- This creates one deduplicated pending proposal for the existing two-person review flow.

do $$
declare
  v_agency uuid;
  v_source uuid;
begin
  insert into public.gov_agencies (code, name, domain)
  values ('MOTAC', 'Ministry of Tourism, Arts and Culture Malaysia (MOTAC)', 'motac.gov.my')
  on conflict (code) do update set name = excluded.name
  returning id into v_agency;

  if v_agency is null then
    select id into v_agency from public.gov_agencies where code = 'MOTAC';
  end if;

  insert into public.gov_sources (agency_id, name, source_type, adapter, allowed_hosts, approved_urls, allowed_method, usage_restrictions, owner_contact)
  values (
    v_agency,
    'MOTAC GSSK 2027 announcement',
    'manual',
    'motac_gssk_2027',
    array['www.motac.gov.my', 'e-insentif.motac.gov.my', 'qr.generatorqr.com'],
    array['https://www.motac.gov.my/pengumuman/geran-sokongan-sektor-kebudayaan-gssk-2027/'],
    'manual_entry',
    'Use only official MOTAC material; do not infer 2027 eligibility from prior-year guidelines.',
    'gssk@motac.gov.my'
  )
  on conflict (agency_id, name) do update set approved_urls = excluded.approved_urls, owner_contact = excluded.owner_contact
  returning id into v_source;

  if v_source is null then
    select id into v_source from public.gov_sources where agency_id = v_agency and name = 'MOTAC GSSK 2027 announcement';
  end if;

end;
$$;
