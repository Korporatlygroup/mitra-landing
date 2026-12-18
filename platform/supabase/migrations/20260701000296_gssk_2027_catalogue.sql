-- GSSK 2027 catalogue intake.
-- The MOTAC announcement is authoritative for the dates, ceiling and application route.
-- The 2027 guidelines and appendices were retrieved from the MOTAC-linked Google Drive folder.
-- This creates one deduplicated pending proposal for the existing two-person review flow.

do $$
declare
  v_agency uuid;
  v_source uuid;
  v_candidate jsonb := jsonb_build_object(
    'name', 'Geran Sokongan Sektor Kebudayaan (GSSK) 2027',
    'description', 'Cultural Sector Support Grant 2027 provides partial financial support for eligible arts, culture, heritage and creative-industry programmes and events in Malaysia. It is not intended to cover the full cost of an event.',
    'funding_type', 'grant',
    'amount_max', '300000',
    'currency', 'MYR',
    'application_channel', 'online',
    'application_url', 'https://e-insentif.motac.gov.my/',
    'info_url', 'https://www.motac.gov.my/pengumuman/geran-sokongan-sektor-kebudayaan-gssk-2027/',
    'opens_on', '2026-12-17',
    'closes_on', '2027-05-31',
    'application_status', 'open',
    'documents', jsonb_build_array(
      'Latest GSSK 2027 guidelines and supporting documents from MOTAC',
      'Valid registration and supporting corporate, organisation or cooperative information as applicable',
      'Malay-language proposal paper describing the programme, budget, objectives, audience, promotion and expected impact',
      'Evidence of venue or local-authority approval where applicable',
      'One printed copy submitted to the MOTAC secretariat within 10 days after the online application'
    ),
    'terms', jsonb_build_array(
      'Responsible department: Bahagian Dasar Kebudayaan, Ministry of Tourism, Arts and Culture Malaysia (MOTAC)',
      'Programme implementation period: 17 January 2027 to 15 October 2027',
      'Eligible applicants: active registered arts, culture and heritage NGOs or associations; registered non-profit organisations; registered cooperatives whose objectives include arts, culture or heritage; experienced private companies established for at least one year whose constitution includes arts, culture or heritage; and other government-registered entities endorsed by MOTAC',
      'Not eligible: government ministries, departments, statutory bodies or agencies; federal or state GLCs and government-owned companies; MAKUM; unregistered organisations; political or religious organisations; individuals; entities with outstanding MOTAC-related debts; and government-blacklisted entities',
      'Eligible activities are physical or digital programmes held in Malaysia during 2027, including exhibitions or expos, festivals or carnivals, performances, competitions, conferences, seminars, workshops, symposiums, colloquia and other MOTAC-endorsed equivalents',
      'Activities must align with arts, culture and heritage, including language and literature, gastronomy, martial arts, festivals, crafts, traditional clothing, visual arts, digital or immersive media, music, dance, theatre, design and related local heritage fields',
      'Funding is partial support and does not cover the full cost of the programme or event',
      'The applicant must have working capital covering at least 5% of total event or programme cost',
      'Each entity may receive consideration for up to two applications; a second application is considered only after the first programme report is complete and must have different content',
      'Applications for programmes already in progress or completed are not considered',
      'Programmes must not include unlawful, extremist, hateful, discriminatory, political-party, sexual, tobacco, vaping, drug, gambling or alcohol-related content, or content contrary to public order or national interests',
      'A programme must not begin before MOTAC issues the Surat Setuju Terima (SST)',
      'Applications are subject to the remaining allocation',
      'The proposal must be in Bahasa Melayu; MOTAC may contact applicants for a presentation if required'
    ),
    'rules', jsonb_build_array(),
    'review_notes', jsonb_build_array(
      'Confirmed from MOTAC announcement dated 10 December 2026: name, agency, department, dates, ceiling, partial-support nature and portal.',
      '2027 guidelines and appendices were retrieved from the MOTAC-linked Google Drive folder on 18 December 2026; eligibility and conditions below are transcribed from the 2027 documents, not carried over from 2026.'
    ),
    'extraction_status', 'complete',
    'category', 'grants_funding',
    'beneficiary_type', 'organisation',
    'sectors', jsonb_build_array('arts', 'culture', 'heritage', 'creative_industries'),
    'states', jsonb_build_array('Malaysia'),
    'opportunity_type', 'grant',
    'funding_purposes', jsonb_build_array(),
    'provider_country', 'Malaysia',
    'eligible_countries', jsonb_build_array('Malaysia')
  );
  v_hash text;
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

  v_hash := encode(extensions.digest(convert_to((private.gov_canonical(v_candidate))::text, 'utf8'), 'sha256'), 'hex');

  insert into public.gov_change_proposals
    (source_id, external_key, kind, candidate, candidate_sha256, diff, flags, status)
  select v_source, 'gssk-2027', 'new', v_candidate, v_hash,
    jsonb_build_object('programme', jsonb_build_object('old', null, 'new', v_candidate)),
    array['manual', 'eligibility_manual_review'], 'pending'
  where not exists (
    select 1 from public.gov_change_proposals p
    where p.source_id = v_source and p.external_key = 'gssk-2027' and p.status in ('pending', 'needs_info', 'approved')
  );
end;
$$;
