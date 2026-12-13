-- Government assistance researched on 14 December 2026 from official pages. NOT a migration: nothing runs it automatically.
-- Run it once, on purpose, in the SQL editor of the environment you want to review it in (after a backup).
--
-- What it does: adds agencies and disabled manual-entry sources, queues each programme as a PENDING proposal and saves the
-- news items as DRAFTS. Nothing is published or marked verified. A person with publishing rights must open the official page,
-- compare it and approve each proposal; an editor must review and publish each news draft.
-- It is safe to run again: a programme or article that already exists is skipped (so no "last checked" date is refreshed).
-- To undo before approval: reject the proposals in the admin screen and archive the drafts.
do $import$
declare
  d jsonb := $json$
{
  "checked_on": "2026-12-14",
  "agencies": [
    {"code": "TEKUN", "name": "TEKUN Nasional", "domain": "tekun.gov.my", "hosts": ["tekun.gov.my", "www.tekun.gov.my", "kuskop.gov.my", "www.kuskop.gov.my"]},
    {"code": "BSN", "name": "Bank Simpanan Nasional (BSN)", "domain": "bsn.com.my", "hosts": ["bsn.com.my", "www.bsn.com.my"]},
    {"code": "AIM", "name": "Amanah Ikhtiar Malaysia (AIM)", "domain": "aim.gov.my", "hosts": ["aim.gov.my", "www.aim.gov.my", "kuskop.gov.my", "www.kuskop.gov.my"]},
    {"code": "SKM", "name": "Malaysia Co-operative Societies Commission (SKM)", "domain": "skm.gov.my", "hosts": ["skm.gov.my", "www.skm.gov.my", "apponline.skm.gov.my", "kuskop.gov.my", "www.kuskop.gov.my"]},
    {"code": "KKDW", "name": "Ministry of Rural and Regional Development (KKDW)", "domain": "rurallink.gov.my", "hosts": ["rurallink.gov.my", "www.rurallink.gov.my"]},
    {"code": "JPW", "name": "Women's Development Department (JPW), KPWKM", "domain": "jpw.gov.my", "hosts": ["jpw.gov.my", "www.jpw.gov.my"]},
    {"code": "BPMB", "name": "Bank Pembangunan Malaysia Berhad (BPMB)", "domain": "bpmb.com.my", "hosts": ["bpmb.com.my", "www.bpmb.com.my", "belanjawan.mof.gov.my"]},
    {"code": "MOF", "name": "Ministry of Finance Malaysia", "domain": "mof.gov.my", "hosts": ["mof.gov.my", "www.mof.gov.my", "belanjawan.mof.gov.my"]}
  ],
  "programmes": [
    {"agency": "KKDW", "key": "spklb-2026", "candidate": {
      "name": "Rural Entrepreneurship Empowerment Scheme (SPKLB) 2026",
      "info_url": "https://www.rurallink.gov.my/program-skim-pemerkasaan-keusahawanan-luar-bandar-spklb/",
      "description": "Full grant of RM3,000 to RM10,000 from KKDW for rural Bumiputera entrepreneurs, for equipment or machinery, premises renovation, or working capital and raw materials. One-off. Applications go through the implementing agencies (for example MARA, FELCRA, RISDA, KEMAS, KEDA) with the official form. No application dates were published.",
      "funding_type": "grant", "opportunity_type": "grant", "application_status": "unknown", "application_channel": "form",
      "amount_min": "3000", "amount_max": "10000", "currency": "MYR", "repayment_required": false, "beneficiary_type": "entrepreneur",
      "funding_purposes": ["equipment", "machinery", "renovation", "working_capital"],
      "documents": ["Identity card", "SSM registration", "Three months of financial statements", "Premises licence", "Business plan", "Quotations"],
      "rules": [
        {"field": "citizenship", "op": "eq", "value": "malaysian", "quote": "Warganegara Malaysia"},
        {"field": "community", "op": "in", "value": ["bumiputera"], "quote": "Bumiputera (Melayu, Orang Asli Semenanjung, Masyarakat Peribumi Sabah / Sarawak)"},
        {"field": "age_min", "op": "gte", "value": 21, "quote": "Berumur 21 tahun dan ke atas"},
        {"field": "registration", "op": "in", "value": ["registered"], "quote": "Perniagaan perlu berdaftar dengan Suruhanjaya Syarikat Malaysia (SSM) di Semenanjung Malaysia atau Ordinan Perniagaan di Sabah dan Sarawak"},
        {"field": "years_operating_min", "op": "gte", "value": 1, "quote": "Perniagaan telah beroperasi sekurang-kurangnya satu (1) tahun dan menjalankan perniagaan sepenuh masa"},
        {"field": "annual_turnover_max", "op": "lte", "value": 150000, "quote": "Jumlah jualan kasar tahunan adalah RM150,000 dan ke bawah"},
        {"field": "note", "op": "note", "quote": "Perniagaan beroperasi dan mempunyai alamat berdaftar di luar bandar"},
        {"field": "note", "op": "note", "quote": "Pemohon tidak disenaraihitam oleh mana-mana institusi kewangan/ KKDW"}
      ],
      "review_notes": [
        "Checked 2026-12-14. Guideline PDF 2026: https://www.rurallink.gov.my/wp-content/uploads/2026/02/LAMPIRAN-2-GARIS-PANDUAN-SKIM-PEMERKASAAN-KEUSAHAWANAN-LUAR-BANDAR-GP-SPKLB-TAHUN-2026.pdf",
        "The web page also mentions annual sales below RM200,000 and RM3,000 to RM5,000 (Re-Start). The guideline figures are used here. Confirm with KKDW.",
        "Intake dates not published. Do not mark open without confirmation."
      ]
    }},
    {"agency": "KKDW", "key": "rizq-desa-2026", "candidate": {
      "name": "Program Rizq Desa 2026",
      "info_url": "https://www.rurallink.gov.my/program-rizq-desa-2026/",
      "description": "KKDW rural entrepreneur programme. The official page says to apply online only at usahawandesa.com. Amounts, eligibility and dates are not published as text.",
      "funding_type": "other", "application_status": "unknown", "application_channel": "online", "beneficiary_type": "entrepreneur", "category": "entrepreneurship",
      "review_notes": ["Checked 2026-12-14. Details appear only in images on the official page: read them there and complete the record before approving."]
    }},
    {"agency": "TEKUN", "key": "skim-usahawan-wanita", "candidate": {
      "name": "TEKUN Women Entrepreneur Financing Scheme (Skim Pembiayaan Usahawan Wanita)",
      "info_url": "https://www.kuskop.gov.my/hebatkanperniagaanmalaysia/tekun_pembiayaan.php",
      "description": "Financing of up to RM30,000 at a 4% profit rate for up to 3 years, for women entrepreneurs who already have TEMAN TEKUN group financing.",
      "funding_type": "financing", "opportunity_type": "government_financing", "application_status": "unknown", "application_channel": "enquiry",
      "amount_max": "30000", "currency": "MYR", "repayment_required": true, "financing_rate": "4% profit rate, up to 3 years", "beneficiary_type": "entrepreneur",
      "restricted_to": ["women"],
      "rules": [{"field": "note", "op": "note", "quote": "Usahawan wanita sedia ada yang telah membuat pembiayaan Skim Pembiayaan TEMAN"}],
      "review_notes": ["Checked 2026-12-14 on the KUSKOP 2026 programme list. No application dates published."]
    }},
    {"agency": "BSN", "key": "micro-madani-wanita", "candidate": {
      "name": "BSN Micro Madani Wanita",
      "info_url": "https://www.bsn.com.my/BusinessBanking/Products/MadaniWanita?lang=ms-MY",
      "description": "BSN micro financing from RM2,000 to RM100,000 over 1 to 7 years for micro businesses at least 51% owned and run by Malaysian women, for working capital, assets and renovation. A Shariah version (Madani Wanita-i) is also offered.",
      "funding_type": "financing", "opportunity_type": "bank_financing", "application_status": "unknown", "application_channel": "online",
      "amount_min": "2000", "amount_max": "100000", "currency": "MYR", "repayment_required": true, "financing_rate": "Flat rate 3.50% to 4.00% a year", "beneficiary_type": "entrepreneur",
      "funding_purposes": ["working_capital", "equipment", "renovation"], "restricted_to": ["women"],
      "documents": ["Identity card of owner, partners or directors", "SSM registration or local authority licence", "Six months of bank statements"],
      "rules": [
        {"field": "citizenship", "op": "eq", "value": "malaysian", "quote": "Dimiliki oleh warganegara Malaysia."},
        {"field": "registration", "op": "in", "value": ["licensed_or_registered"], "quote": "Perniagaan berdaftar dengan Suruhanjaya Syarikat Malaysia (SSM)/ Pihak Berkuasa Tempatan (PBT)/ Agensi/ Badan Profesional (terpakai hanya untuk profesional)."},
        {"field": "note", "op": "note", "quote": "sekurang-kurangnya 51% dimiliki dan dikendalikan oleh wanita warganegara Malaysia"},
        {"field": "note", "op": "note", "quote": "Perniagaan telah beroperasi sekurang-kurangnya 6 bulan (berdasarkan kategori dan jenis perusahaan)."}
      ],
      "review_notes": ["Checked 2026-12-14. No closing date published. Budget 2027 lists a Mikro MADANI Wanita fund of RM100 million at 4%, over 7 years."]
    }},
    {"agency": "AIM", "key": "skim-ikhtiar-spi", "candidate": {
      "name": "AIM Ikhtiar Financing Scheme (SPI)",
      "info_url": "https://www.kuskop.gov.my/hebatkanperniagaanmalaysia/aim_pembiayaan.php",
      "description": "Amanah Ikhtiar Malaysia microfinancing of up to RM30,000 at 10% for up to 3 years for women entrepreneurs in the listed communities and B40 households.",
      "funding_type": "financing", "opportunity_type": "government_financing", "application_status": "unknown", "application_channel": "enquiry",
      "amount_max": "30000", "currency": "MYR", "repayment_required": true, "financing_rate": "10%, up to 3 years", "beneficiary_type": "entrepreneur",
      "restricted_to": ["women"],
      "rules": [{"field": "note", "op": "note", "quote": "Usahawan Wanita Melayu, India, Cina, Bumiputera Sabah dan Sarawak, Orang Asli, Orang Siam dan Keluarga B40"}],
      "review_notes": ["Checked 2026-12-14 on the KUSKOP 2026 programme list. No application dates published."]
    }},
    {"agency": "AIM", "key": "penn-indian-women", "candidate": {
      "name": "AIM PENN 2.0 financing for Indian women entrepreneurs",
      "info_url": "https://www.kuskop.gov.my/hebatkanperniagaanmalaysia/aim_pembiayaan.php",
      "description": "Amanah Ikhtiar Malaysia financing of up to RM30,000 at 10% for up to 3 years for Indian women entrepreneurs from B40 households. Budget 2027 announces a PENN 3.0 with RM50 million.",
      "funding_type": "financing", "opportunity_type": "government_financing", "application_status": "unknown", "application_channel": "enquiry",
      "amount_max": "30000", "currency": "MYR", "repayment_required": true, "financing_rate": "10%, up to 3 years", "beneficiary_type": "entrepreneur",
      "restricted_to": ["women"],
      "rules": [
        {"field": "community", "op": "in", "value": ["indian"], "quote": "Usahawan Wanita India B40"},
        {"field": "note", "op": "note", "quote": "Usahawan Wanita India B40"}
      ],
      "review_notes": [
        "Checked 2026-12-14. May duplicate an AIM record for Indian women already published: if so, reject this and edit that record with this official page.",
        "The KUSKOP 2026 page says PENN 2.0; the Budget 2027 speech annex says PENN 3.0."
      ]
    }},
    {"agency": "SKM", "key": "development-grant", "candidate": {
      "name": "SKM Cooperative Development Grant",
      "info_url": "https://www.skm.gov.my/en/services/development-grant",
      "application_url": "https://apponline.skm.gov.my/",
      "description": "Grant for registered co-operatives to improve or start business activities: premises renovation, automated or computerised equipment, farm machinery (matching grant) and site development. No fixed amount or application period is published. Applications are made online through the SKM system.",
      "funding_type": "grant", "opportunity_type": "grant", "application_status": "unknown", "application_channel": "online", "repayment_required": false, "beneficiary_type": "organisation",
      "funding_purposes": ["renovation", "equipment", "machinery"],
      "rules": [
        {"field": "note", "op": "note", "quote": "The cooperative must be registered under the Cooperative Act 1993 (new/existing) and supervised by the Malaysia Co-operative Societies Commission (SKM)"},
        {"field": "note", "op": "note", "quote": "The cooperative's by-laws (UUK) must allow the cooperative to engage in business activities in the specified economic sectors"}
      ],
      "review_notes": ["Checked 2026-12-14. Page shows last update 3 December 2026. No deadline published."]
    }},
    {"agency": "SKM", "key": "bakti-madani-indian-coop", "candidate": {
      "name": "Indian Community Co-operative Programme (Bakti Madani)",
      "info_url": "https://www.kuskop.gov.my/hebatkanperniagaanmalaysia/skm_pembiayaan.php",
      "description": "SKM assistance for Indian community co-operatives, listed with a grant of up to RM30,000. Application dates are not published.",
      "funding_type": "grant", "opportunity_type": "grant", "application_status": "unknown", "application_channel": "enquiry",
      "amount_max": "30000", "currency": "MYR", "repayment_required": false, "beneficiary_type": "organisation",
      "rules": [{"field": "note", "op": "note", "quote": "Koperasi masyarakat India"}],
      "review_notes": ["Checked 2026-12-14. The same entry also shows a size of up to RM100,000 and up to 2 years, which is unclear for a grant. Confirm with SKM."]
    }},
    {"agency": "JPW", "key": "kirana-2026", "candidate": {
      "name": "KIRANA income generation skills programme 2026",
      "info_url": "https://www.jpw.gov.my/index.php/en/component/content/article/wanita-selamat-bangkit-bertindak-hentikan-penderaan-seksual?catid=15%3Aprogram-terkini&Itemid=299",
      "description": "Free skills, business exposure and mentoring for women who want to start or grow a business (30 places). Applications closed on 31 May 2026.",
      "funding_type": "training", "opportunity_type": "training", "application_status": "closed", "application_channel": "online", "closes_on": "2026-05-31",
      "beneficiary_type": "entrepreneur", "restricted_to": ["women"], "funding_purposes": ["training"],
      "review_notes": ["Checked 2026-12-14. Closed round, kept so members can see it and watch for the next one."]
    }},
    {"agency": "JPW", "key": "kasihnita-2026", "candidate": {
      "name": "KasihnITa single mothers programme 2026",
      "info_url": "https://www.jpw.gov.my/index.php/ms/about/program-kasih-ibu-tunggal-kasihnita",
      "description": "JPW training for single mothers in legal knowledge, financial management and personal development, with legal aid for participants. It is not a grant. Phase 1 registration closed on 20 April 2026.",
      "funding_type": "training", "opportunity_type": "training", "application_status": "closed", "closes_on": "2026-04-20",
      "beneficiary_type": "entrepreneur", "restricted_to": ["women", "other_group"], "funding_purposes": ["training"],
      "review_notes": ["Checked 2026-12-14. Closing date from https://www.jpw.gov.my/index.php/ms/kemahiran-perundangan"]
    }},
    {"agency": "MOF", "key": "geran-sejahtera-madani-2027", "candidate": {
      "name": "Geran Sejahtera MADANI (announced in Budget 2027)",
      "info_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
      "description": "ANNOUNCED in Budget 2027 on 9 October 2026, not confirmed as accepting applications: grants of up to RM5,000 for 40,000 recipients (micro traders, particularly women, rural entrepreneurs and vulnerable groups) for business equipment, skills training and agricultural disaster assistance. The speech does not name the agency that will run it or how to apply.",
      "funding_type": "grant", "opportunity_type": "grant", "application_status": "unknown", "application_channel": "unknown",
      "amount_max": "5000", "currency": "MYR", "repayment_required": false, "beneficiary_type": "entrepreneur", "published_on": "2026-10-09",
      "funding_purposes": ["equipment", "training"],
      "review_notes": ["Checked 2026-12-14. Do not mark open until the running agency publishes how to apply. Replace this record with the agency's page when it exists."]
    }},
    {"agency": "BPMB", "key": "mysmelady-3", "candidate": {
      "name": "MySMELady 3.0 (announced in Budget 2027)",
      "info_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
      "description": "ANNOUNCED in Budget 2027, not confirmed as accepting applications: Bank Pembangunan financing of up to RM3 million over up to 10 years for women-owned micro, small and medium businesses, with a 1% rate subsidy for the first 5 years.",
      "funding_type": "financing", "opportunity_type": "bank_financing", "application_status": "unknown", "application_channel": "enquiry",
      "amount_max": "3000000", "currency": "MYR", "repayment_required": true, "financing_rate": "Prevailing rate with a 1% subsidy for the first 5 years", "beneficiary_type": "entrepreneur",
      "restricted_to": ["women"], "published_on": "2026-10-09",
      "review_notes": ["Checked 2026-12-14 (speech annex, page 141). Confirm terms and intake on Bank Pembangunan's own page before approving."]
    }}
  ],
  "news": [
    {"category": "financing", "published_on": "2026-10-09", "publisher": "Ministry of Finance Malaysia",
     "source_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
     "title": "Budget 2027: microfinancing to rise to RM6.6 billion",
     "summary": "Announced on 9 October 2026 for 2027: AIM RM3 billion, a larger TEKUN fund, BSN RM1.7 billion and RM150 million for Indian entrepreneurs through TEKUN and AIM. These are allocations, not open applications.",
     "body": "The Budget 2027 speech, delivered on 9 October 2026, says microfinancing will increase to RM6.6 billion in 2027.\n\n- Amanah Ikhtiar Malaysia: RM3 billion to support 360,000 entrepreneurs.\n- TEKUN: financing fund of RM1.3 billion, with a focus on Bumiputera entrepreneurs.\n- Financing for the Indian community under TEKUN and AIM: RM150 million.\n- BSN: RM1.7 billion, with allocations for youths, gig workers, hawkers and vulnerable groups.\n\nAn announcement is not an open application. Check each agency's own page for dates and conditions. Approval is decided by the agency."},
    {"category": "grants", "published_on": "2026-10-09", "publisher": "Ministry of Finance Malaysia",
     "source_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
     "title": "Budget 2027 announces equipment grants of up to RM5,000",
     "summary": "Geran Sejahtera MADANI, RM200 million for 40,000 recipients, was announced on 9 October 2026. The speech does not say yet who runs it or how to apply.",
     "body": "The Budget 2027 speech announces Geran Sejahtera MADANI: RM200 million to help 40,000 recipients, particularly women, get equipment and training. The budget annex puts the grant at up to RM5,000 and also names micro traders, rural entrepreneurs and vulnerable groups.\n\nThe speech does not name the implementing agency, an application method or dates. Do not pay anyone who offers to apply for you. Watch the official agency announcements."},
    {"category": "financing", "published_on": "2026-10-09", "publisher": "Ministry of Finance Malaysia",
     "source_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
     "title": "Budget 2027: financing lines for women entrepreneurs",
     "summary": "The budget annex lists 2027 financing for women through TEKUN, BSN, Bank Pembangunan and AIM. Terms differ and intake dates are not in the budget documents.",
     "body": "Listed in the Budget 2027 speech annex for 2027:\n\n- TEKUN Women Entrepreneur Financing Scheme: RM50 million fund, up to RM30,000, 4% a year, up to 3 years.\n- BSN Mikro MADANI Wanita: RM100 million fund, up to RM100,000, 4%, up to 7 years.\n- MySMELady 3.0 (Bank Pembangunan): RM100 million fund, up to RM3 million, up to 10 years.\n- Amanah Ikhtiar Malaysia schemes: up to RM30,000, 10% a year, up to 3 years.\n\nThese are financing that must be repaid, not grants. Confirm the current terms and whether applications are open with each provider."},
    {"category": "ai_digital", "published_on": "2026-10-09", "publisher": "Ministry of Finance Malaysia",
     "source_url": "https://belanjawan.mof.gov.my/pdf/belanjawan2027/ucapan/bs27.pdf",
     "title": "Budget 2027: help for halal certification and AI adoption",
     "summary": "Announced for 2027: matching grants of up to RM5,000 for first-time halal certification, and an MDEC fund of RM30 million to help 4,000 businesses adopt AI.",
     "body": "The Budget 2027 speech of 9 October 2026 announces:\n\n- Matching grants of up to RM5,000 for micro, small and medium businesses seeking halal certification for the first time.\n- An MDEC fund of RM30 million to help 4,000 micro, small and medium businesses adopt AI and automate their operations.\n\nThe speech does not give application dates. Check the implementing agency before you plan spending around either measure."},
    {"category": "grants", "published_on": null, "publisher": "Ministry of Rural and Regional Development (KKDW)",
     "source_url": "https://www.rurallink.gov.my/program-skim-pemerkasaan-keusahawanan-luar-bandar-spklb/",
     "title": "Rural entrepreneurs: KKDW's SPKLB grant guideline for 2026",
     "summary": "KKDW's 2026 guideline offers a one-off grant of RM3,000 to RM10,000 to eligible rural Bumiputera entrepreneurs, applied through implementing agencies. No intake dates are published.",
     "body": "The 2026 guideline for the Rural Entrepreneurship Empowerment Scheme (SPKLB) describes a one-off grant of RM3,000 to RM10,000 for equipment, premises renovation or working capital.\n\nAmong the conditions: Malaysian Bumiputera aged 21 or over, a registered business in a rural area operating full time for at least a year, and annual gross sales of RM150,000 or less. The ministry's web page states some figures differently, so confirm with the implementing agency (for example MARA, FELCRA, RISDA or KEMAS).\n\nNo application period is published. Checked on 14 December 2026."}
  ]
}
$json$;
  a jsonb; p jsonb; n jsonb; v_agency uuid; v_source uuid; v_result text;
begin
  for a in select * from jsonb_array_elements(d -> 'agencies') loop
    insert into public.gov_agencies (code, name, domain) values (a ->> 'code', a ->> 'name', a ->> 'domain') on conflict (code) do nothing;
  end loop;

  for p in select * from jsonb_array_elements(d -> 'programmes') loop
    select x -> 'hosts' into a from jsonb_array_elements(d -> 'agencies') x where x ->> 'code' = p ->> 'agency';
    select id into v_agency from public.gov_agencies where code = p ->> 'agency';
    insert into public.gov_sources (agency_id, name, source_type, adapter, allowed_hosts, allowed_method, usage_restrictions, enabled)
    values (v_agency, 'INOK research (official pages, checked ' || (d ->> 'checked_on') || ')', 'manual', 'manual',
      array(select jsonb_array_elements_text(a)), 'manual_entry', 'Entered by a person from public official pages. Nothing is fetched automatically.', false)
    on conflict (agency_id, name) do nothing;
    select id into v_source from public.gov_sources where agency_id = v_agency and name = 'INOK research (official pages, checked ' || (d ->> 'checked_on') || ')';
    if exists (select 1 from public.gov_programmes g where g.source_id = v_source and g.external_key = p ->> 'key')
       or exists (select 1 from public.gov_change_proposals c where c.source_id = v_source and c.external_key = p ->> 'key') then
      v_result := 'skipped';
    else
      v_result := public.gov_submit_candidate(v_source, null, p ->> 'key', p -> 'candidate');
    end if;
    raise notice '%: %', p ->> 'key', v_result;
    if v_result not in ('queued', 'skipped') then raise exception 'Candidate % was not queued: %', p ->> 'key', v_result; end if;
  end loop;

  for n in select * from jsonb_array_elements(d -> 'news') loop
    insert into public.news_posts (title, summary, body, category, language, status, source_url, publisher, source_published_on, retrieved_on)
    select n ->> 'title', n ->> 'summary', n ->> 'body', n ->> 'category', 'en', 'draft', n ->> 'source_url', n ->> 'publisher',
      (n ->> 'published_on')::date, (d ->> 'checked_on')::date
    where not exists (select 1 from public.news_posts x where x.title = n ->> 'title');
  end loop;
end
$import$;
