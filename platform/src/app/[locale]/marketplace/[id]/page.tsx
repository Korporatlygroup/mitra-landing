import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ProductDetail from '@/components/market/ProductDetail';
import { hreflangLanguages } from '@/lib/alternates';
import { eligibleBuyerOrgs } from '@/lib/buyer-orgs';
import { siteOrigin } from '@/lib/insights';
import { uuidSchema } from '@/lib/schemas';
import { getMarketProduct, mySavedListings } from '@/server/services/market';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: 'mkt' });
  const { supabase } = await getOptionalUser();
  const item = supabase && uuidSchema.safeParse(id).success ? await getMarketProduct(supabase, id) : null;
  const url = `${siteOrigin()}/${locale}/marketplace/${id}`;
  if (!item) return { title: t('title'), robots: { index: false, follow: false } };
  const description = (item.description || t('detail.metaFallback', { name: item.name, supplier: item.supplier.name })).slice(0, 200);
  return { title: `${item.name} · ${item.supplier.name}`, description, robots: { index: true, follow: true }, alternates: { canonical: url, languages: hreflangLanguages(`/marketplace/${id}`) }, openGraph: { type: 'website', url, title: item.name, description } };
}

export default async function MarketplaceItemPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ ask?: string }> }) {
  const { locale, id } = await params;
  const sp = await searchParams;
  if (!uuidSchema.safeParse(id).success) notFound();
  const { supabase, user } = await getOptionalUser();
  if (!supabase) notFound();
  const item = await getMarketProduct(supabase, id);
  if (!item) notFound();
  const [saves, memberships] = await Promise.all([user ? mySavedListings(supabase) : Promise.resolve({ ids: [] as string[], items: [] }), user ? listMyMemberships(supabase, user.id) : Promise.resolve([])]);
  const orgs = eligibleBuyerOrgs(memberships).map((m) => ({ id: m.org.id, name: m.org.name }));
  return <ProductDetail item={item} locale={locale} signedIn={Boolean(user)} saved={saves.ids.includes(id)} savedIds={saves.ids} buyerOrgs={orgs} askOpen={sp.ask === '1' && Boolean(user)} />;
}
