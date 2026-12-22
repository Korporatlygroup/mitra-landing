import { redirect } from 'next/navigation';

const KINDS = ['event', 'tender', 'resource', 'announcement'];

/** The old list of events, tenders and resources is now part of the one opportunity workspace; old links keep their meaning. */
export default async function OpportunitiesRedirect({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string).slice(0, 80) : '');
  const qs = new URLSearchParams();
  if (KINDS.includes(one('kind'))) qs.set('cat', one('kind'));
  if (one('international') === '1') qs.set('cat', 'international');
  for (const k of ['q', 'country', 'within', 'provider']) if (one(k)) qs.set(k, one(k));
  if (one('forYou') === '1') qs.set('tab', 'recommended');
  redirect(`/${locale}/business-help${qs.size ? `?${qs}` : ''}`);
}
