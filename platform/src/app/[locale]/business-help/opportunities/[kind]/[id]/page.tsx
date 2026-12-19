import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { getOptionalUser } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';
import PublicOpportunityPreview, { previewMetadata } from '@/components/gov/PublicOpportunityPreview';
import { siteOrigin } from '@/lib/insights';
import { getPublicOpportunityPreview } from '@/server/public-opportunities';

export async function generateMetadata({ params }: { params: Promise<{ kind: string; id: string }> }) {
  const { kind, id } = await params;
  const preview = await getPublicOpportunityPreview(kind, id);
  return preview ? previewMetadata(preview, siteOrigin()) : {};
}

type Item = { kind: string; external_id: string; title: string; provider: string | null; summary: string | null;
  country: string | null; area: string | null; starts_on: string | null; ends_on: string | null; closes_at: string | null;
  sectors: string[]; venue: string | null; published_on: string | null; requirements: string | null; source_url: string | null };
type Action = { kind: string; external_id: string; action_id: string; label: string; href: string };
const copy = {
  en: { back: 'All opportunities', provider: 'Provider', dates: 'Dates', deadline: 'Deadline', place: 'Location', sectors: 'Sectors', requirements: 'Requirements', source: 'Official source', actions: 'Official actions', noAction: 'No approved action link is available. Check the official provider for current instructions.' },
  ms: { back: 'Semua peluang', provider: 'Penyedia', dates: 'Tarikh', deadline: 'Tarikh tutup', place: 'Lokasi', sectors: 'Sektor', requirements: 'Syarat', source: 'Sumber rasmi', actions: 'Tindakan rasmi', noAction: 'Tiada pautan tindakan yang diluluskan. Semak arahan terkini dengan penyedia rasmi.' },
  ta: { back: 'அனைத்து வாய்ப்புகள்', provider: 'வழங்குநர்', dates: 'தேதிகள்', deadline: 'கடைசி நாள்', place: 'இடம்', sectors: 'துறைகள்', requirements: 'தேவைகள்', source: 'அதிகாரப்பூர்வ ஆதாரம்', actions: 'அதிகாரப்பூர்வ இணைப்புகள்', noAction: 'அங்கீகரிக்கப்பட்ட இணைப்பு இல்லை. தற்போதைய வழிமுறைகளை அதிகாரப்பூர்வ வழங்குநரிடம் சரிபார்க்கவும்.' },
};

/** A detail view of the same reviewed projection used by the list, never of raw research payload. */
export default async function OpportunityDetail({ params }: { params: Promise<{ locale: string; kind: string; id: string }> }) {
  const { locale, kind, id } = await params;
  if (!['event', 'tender', 'resource', 'announcement'].includes(kind) || id.length > 160) notFound();
  const text = copy[locale as keyof typeof copy] ?? copy.en;
  const { supabase, user } = await getOptionalUser();
  if (!supabase || !user) {
    // Signed out: the approved public fields and the way in (returning to this exact address), never the members' record.
    const preview = await getPublicOpportunityPreview(kind, id);
    if (!preview) notFound();
    return <PublicOpportunityPreview locale={locale} item={preview} next={`/${locale}/business-help/opportunities/${kind}/${id}`} />;
  }
  const [{ data, error }, actionResult] = await Promise.all([
    supabase.rpc('get_reviewed_opportunity_detail', { p_kind: kind, p_id: id }),
    supabase.rpc('list_reviewed_opportunity_actions'),
  ]);
  if (error) throw new Error('Unable to load reviewed opportunity');
  const item = data as Item | null;
  if (!item) notFound();
  const actions = ((actionResult.data ?? []) as Action[]).filter(a => a.kind === kind && a.external_id === id);
  return <>
    <p><Link href="/business-help/opportunities" locale={locale}>← {text.back}</Link></p>
    <PageHeader title={item.title} sub={kind} />
    <article className="acard" style={{ maxWidth: 900 }}>
      {item.provider && <p><strong>{text.provider}:</strong> {item.provider}</p>}
      {item.summary && <p>{item.summary}</p>}
      {item.requirements && item.requirements !== item.summary && <p><strong>{text.requirements}:</strong> {item.requirements}</p>}
      {(item.area || item.country || item.venue) && <p><strong>{text.place}:</strong> {[item.venue, item.area, item.country].filter(Boolean).join(', ')}</p>}
      {item.starts_on && <p><strong>{text.dates}:</strong> {item.starts_on}{item.ends_on && ` – ${item.ends_on}`}</p>}
      {item.published_on && <p><strong>{text.dates}:</strong> {item.published_on}</p>}
      {item.closes_at && <p><strong>{text.deadline}:</strong> {new Date(item.closes_at).toLocaleString(locale, { timeZone: 'Asia/Kuala_Lumpur' })}</p>}
      {item.sectors?.length > 0 && <p><strong>{text.sectors}:</strong> {item.sectors.join(', ')}</p>}
      {item.source_url?.startsWith('https://') && <p><a href={item.source_url} target="_blank" rel="noopener noreferrer">{text.source} · {new URL(item.source_url).hostname}</a></p>}
      <h2>{text.actions}</h2>
      {actions.length ? <ul>{actions.map(a => <li key={a.action_id}><a href={a.href} target="_blank" rel="noopener noreferrer">{a.label} · {new URL(a.href).hostname}</a></li>)}</ul> : <p>{text.noAction}</p>}
    </article>
  </>;
}
