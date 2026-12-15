import { Link } from '@/i18n/navigation';
import { getOptionalUser } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';
import { getWorkspace } from '@/server/workspace';
import { getMatchProfile } from '@/server/services/gov';
import { opportunityRelevance } from '@/lib/opportunity-relevance';

type Item = { kind: string; external_id: string; title: string; provider: string | null; summary: string | null;
  country: string | null; area: string | null; starts_on: string | null; ends_on: string | null; closes_at: string | null; sectors: string[];
  venue: string | null; calendar_state: string | null; published_on: string | null };
type Action = { kind: string; external_id: string; action_id: string; role: string; label: string; href: string };
const labels = {
  en: { title: 'Business opportunities', subtitle: 'Reviewed events, tenders and business resources', all: 'All', event: 'Trade & events', tender: 'Government tenders', resource: 'Business resources', announcement: 'Announcements', search: 'Search', empty: 'No reviewed opportunities match these filters.', signIn: 'Sign in to explore reviewed opportunities', signInAction: 'Sign in', provider: 'Organiser or provider', country: 'Country', sector: 'Sector', deadline: 'Closes', deadlineFilter: 'Deadline', dates: 'Dates', any: 'Any', next30: 'Next 30 days', loadError: 'Unable to load opportunities.', venueTba: 'Venue TBA', scheduled: 'Scheduled', pending: 'Details pending', reference: 'Reference', tenderNote: 'Submit bids through the official procurement portal. INOK does not receive tenders.' },
  ms: { title: 'Peluang perniagaan', subtitle: 'Acara, tender dan sumber perniagaan yang telah disemak', all: 'Semua', event: 'Perdagangan & acara', tender: 'Tender kerajaan', resource: 'Sumber perniagaan', announcement: 'Pengumuman', search: 'Cari', empty: 'Tiada peluang yang telah disemak sepadan dengan tapisan ini.', signIn: 'Log masuk untuk melihat peluang yang telah disemak', signInAction: 'Log masuk', provider: 'Penganjur atau penyedia', country: 'Negara', sector: 'Sektor', deadline: 'Tutup', deadlineFilter: 'Tarikh tutup', dates: 'Tarikh', any: 'Semua', next30: '30 hari akan datang', loadError: 'Peluang tidak dapat dimuatkan.', venueTba: 'Tempat akan diumumkan', scheduled: 'Dijadualkan', pending: 'Butiran belum lengkap', reference: 'Rujukan', tenderNote: 'Hantar bidaan melalui portal perolehan rasmi. INOK tidak menerima tender.' },
  ta: { title: 'வணிக வாய்ப்புகள்', subtitle: 'சரிபார்க்கப்பட்ட நிகழ்வுகள், ஒப்பந்தங்கள் மற்றும் வணிக வளங்கள்', all: 'அனைத்தும்', event: 'வர்த்தகம் & நிகழ்வுகள்', tender: 'அரசு ஒப்பந்தங்கள்', resource: 'வணிக வளங்கள்', announcement: 'அறிவிப்புகள்', search: 'தேடுக', empty: 'இந்தத் தேடலுக்குப் பொருந்தும் சரிபார்க்கப்பட்ட வாய்ப்புகள் இல்லை.', signIn: 'சரிபார்க்கப்பட்ட வாய்ப்புகளைப் பார்க்க உள்நுழையவும்', signInAction: 'உள்நுழைக', provider: 'ஏற்பாட்டாளர் அல்லது வழங்குநர்', country: 'நாடு', sector: 'துறை', deadline: 'முடிவு', deadlineFilter: 'கடைசி நாள்', dates: 'தேதிகள்', any: 'ஏதேனும்', next30: 'அடுத்த 30 நாட்கள்', loadError: 'வாய்ப்புகளை ஏற்ற முடியவில்லை.', venueTba: 'இடம் பின்னர் அறிவிக்கப்படும்', scheduled: 'திட்டமிடப்பட்டது', pending: 'விவரங்கள் நிலுவையில்', reference: 'குறிப்பு', tenderNote: 'அதிகாரப்பூர்வ கொள்முதல் தளம் வழியாக ஏலம் சமர்ப்பிக்கவும். INOK ஏலங்களைப் பெறாது.' },
};
const kinds = ['all', 'event', 'tender', 'resource', 'announcement'] as const;
const personalCopy = {
  en: { label: 'For your business', note: 'Relevant to your profile. Confirm eligibility and availability with the provider.' },
  ms: { label: 'Untuk perniagaan anda', note: 'Relevan dengan profil anda. Semak kelayakan dan ketersediaan dengan penyedia.' },
  ta: { label: 'உங்கள் வணிகத்திற்கு', note: 'உங்கள் சுயவிவரத்திற்குப் பொருத்தமானது. தகுதி மற்றும் கிடைப்பை வழங்குநரிடம் சரிபார்க்கவும்.' },
};
const sectionCopy = {
  en: { assistance: 'Government assistance', international: 'International trade', training: 'Training & development', news: 'News & business insights' },
  ms: { assistance: 'Bantuan kerajaan', international: 'Perdagangan antarabangsa', training: 'Latihan & pembangunan', news: 'Berita & pandangan perniagaan' },
  ta: { assistance: 'அரசு உதவி', international: 'சர்வதேச வர்த்தகம்', training: 'பயிற்சி மற்றும் மேம்பாடு', news: 'செய்திகள் மற்றும் வணிகத் தகவல்கள்' },
};
export default async function OpportunityPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const text = labels[locale as keyof typeof labels] ?? labels.en;
  const sp = await searchParams;
  const kind = typeof sp.kind === 'string' && kinds.includes(sp.kind as typeof kinds[number]) ? sp.kind : 'all';
  const q = typeof sp.q === 'string' ? sp.q.trim().slice(0, 80) : '';
  const country = typeof sp.country === 'string' && /^[A-Z]{2}$/.test(sp.country) ? sp.country : '';
  const sector = typeof sp.sector === 'string' ? sp.sector.trim().slice(0, 60).toLowerCase() : '';
  const provider = typeof sp.provider === 'string' ? sp.provider.trim().slice(0, 60).toLowerCase() : '';
  const within = typeof sp.within === 'string' && sp.within === '30' ? 30 : 0;
  const forYou = sp.forYou === '1';
  const international = sp.international === '1';
  const { supabase, user } = await getOptionalUser();
  if (!user || !supabase) return <><PageHeader title={text.title} sub={text.subtitle} /><p>{text.signIn}</p><Link href="/login" locale={locale}>{text.signInAction}</Link></>;
  const [{ data, error }, actionResult] = await Promise.all([
    supabase.rpc('list_reviewed_opportunities', { p_kind: kind === 'all' ? null : kind, p_query: q || null, p_within_days: within || null }),
    supabase.rpc('list_reviewed_opportunity_actions'),
  ]);
  const ws = await getWorkspace();
  const profileResult = ws?.org && ws.kind === 'business' ? await getMatchProfile(supabase, ws.org.id) : null;
  const profile = profileResult?.ok ? profileResult.data : null;
  const allRows = (data ?? []) as Item[];
  const countryOptions = [...new Set(allRows.map(row => row.country).filter((value): value is string => typeof value === 'string' && /^[A-Z]{2}$/.test(value)))].sort();
  const rows = allRows.filter(row =>
    (!country || row.country === country) && (!sector || row.sectors.some(s => s.toLowerCase().includes(sector)))
    && (!provider || row.provider?.toLowerCase().includes(provider)) && (!international || Boolean(row.country && row.country !== 'MY')))
    .filter(row => !forYou || profile && opportunityRelevance(row, profile).score > 0)
    .sort((a, b) => profile ? opportunityRelevance(b, profile).score - opportunityRelevance(a, profile).score : 0);
  const actions = (actionResult.data ?? []) as Action[];
  const url = (k: string) => `/business-help/opportunities?kind=${encodeURIComponent(k)}${q ? `&q=${encodeURIComponent(q)}` : ''}${country ? `&country=${country}` : ''}${sector ? `&sector=${encodeURIComponent(sector)}` : ''}${provider ? `&provider=${encodeURIComponent(provider)}` : ''}${within ? '&within=30' : ''}${forYou ? '&forYou=1' : ''}${international ? '&international=1' : ''}`;
  return <>
    <PageHeader title={text.title} sub={text.subtitle} />
    <nav className="fchip-row" aria-label="Business information sections">
      <Link href="/business-help" locale={locale} className="fchip">{sectionCopy[locale as keyof typeof sectionCopy]?.assistance ?? sectionCopy.en.assistance}</Link>
      <Link href="/business-help?kind=training" locale={locale} className="fchip">{sectionCopy[locale as keyof typeof sectionCopy]?.training ?? sectionCopy.en.training}</Link>
      <Link href="/business-help/opportunities?international=1" locale={locale} className="fchip">{sectionCopy[locale as keyof typeof sectionCopy]?.international ?? sectionCopy.en.international}</Link>
      <Link href="/news" locale={locale} className="fchip">{sectionCopy[locale as keyof typeof sectionCopy]?.news ?? sectionCopy.en.news}</Link>
    </nav>
    <nav className="fchip-row" aria-label={text.title}>{kinds.map(k => <Link key={k} href={url(k)} locale={locale} className="fchip" aria-current={kind === k ? 'page' : undefined}>{text[k]}</Link>)}</nav>
    {profile && <p><Link href={`/business-help/opportunities?kind=${kind}&forYou=${forYou ? '0' : '1'}`} locale={locale}>{personalCopy[locale as keyof typeof personalCopy]?.label ?? personalCopy.en.label}</Link> · {personalCopy[locale as keyof typeof personalCopy]?.note ?? personalCopy.en.note}</p>}
    <form method="get" className="acard" style={{ marginBlock: 20, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
      <input type="hidden" name="kind" value={kind} /><label>{text.search}<input name="q" defaultValue={q} maxLength={80} /></label>
      {forYou && <input type="hidden" name="forYou" value="1"/>}
      {international && <input type="hidden" name="international" value="1"/>}
      <label>{text.country}<select name="country" defaultValue={country}><option value="">{text.all}</option>{countryOptions.map(code => <option key={code} value={code}>{new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code}</option>)}</select></label>
      <label>{text.sector}<input name="sector" defaultValue={sector} maxLength={60}/></label>
      <label>{text.provider}<input name="provider" defaultValue={provider} maxLength={60}/></label>
      <label>{text.deadlineFilter}<select name="within" defaultValue={within || ''}><option value="">{text.any}</option><option value="30">{text.next30}</option></select></label>
      <button className="btn btn-primary" type="submit">{text.search}</button>
    </form>
    {error ? <p role="alert">{text.loadError}</p> : rows.length === 0 ? <p>{text.empty}</p> :
      <ul className="xgrid xgrid-3" style={{ listStyle: 'none', padding: 0 }}>{rows.map(row => <li key={`${row.kind}:${row.external_id}`} className="acard">
        <p className="eyebrow">{text[row.kind as keyof typeof text] ?? row.kind}</p><h2><Link href={`/business-help/opportunities/${encodeURIComponent(row.kind)}/${encodeURIComponent(row.external_id)}`} locale={locale}>{row.title}</Link></h2>
        {row.provider && <p>{text.provider}: {row.provider}</p>}{row.summary && <p>{row.summary}</p>}
        {row.starts_on && <p>{text.dates}: {row.starts_on} – {row.ends_on} · {row.area}, {row.country}</p>}
        {row.kind === 'event' && <p>{row.venue || text.venueTba} · {row.calendar_state === 'scheduled' ? text.scheduled : text.pending}</p>}
        {row.closes_at && <p>{text.deadline}: {new Date(row.closes_at).toLocaleString(locale, { timeZone: 'Asia/Kuala_Lumpur' })}</p>}
        {row.kind === 'tender' && <p>{text.reference}: {row.external_id}</p>}
        {row.published_on && <p>{text.dates}: {row.published_on}</p>}
        {row.kind === 'tender' && <p>{text.tenderNote}</p>}
        {actions.filter(a => a.kind === row.kind && a.external_id === row.external_id).map(a => <p key={a.action_id}>
          <a href={a.href} rel="noopener noreferrer" target="_blank">{a.label} · {new URL(a.href).hostname}</a>
        </p>)}
      </li>)}</ul>}
  </>;
}
