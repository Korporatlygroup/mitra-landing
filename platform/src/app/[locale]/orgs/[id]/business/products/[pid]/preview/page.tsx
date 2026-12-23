import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ProductDetail from '@/components/market/ProductDetail';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import type { MarketDetail } from '@/lib/market';
import { uuidSchema } from '@/lib/schemas';
import { requireBusinessContext } from '@/server/business-context';
import { getOrgProduct } from '@/server/services/biz-products';
import { getOwnerListing } from '@/server/services/directory';
import { ownerMedia } from '@/server/services/listing-media';
import { getBusinessProfile, getVerificationSummary, listCategories } from '@/server/services/verification';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return { ...(await pageTitle((await params).locale, 'mkt.preview.title')), robots: { index: false, follow: false } };
}

/** The saved item exactly as a buyer would see it. Only the owner's team can open it, and nothing here is public until INOK approves the item. */
export default async function ProductPreviewPage({ params }: { params: Promise<{ locale: string; id: string; pid: string }> }) {
  const { locale, id, pid } = await params;
  if (!uuidSchema.safeParse(pid).success) notFound();
  const ctx = await requireBusinessContext(locale, id, `/products/${pid}/preview`);
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale, namespace: 'mkt' });
  const [product, profile, listing, claims, categories, media] = await Promise.all([getOrgProduct(db, id, pid), getBusinessProfile(db, id), getOwnerListing(db, id), getVerificationSummary(db, id), listCategories(db), ownerMedia(db, id)]);
  if (!product || !profile) notFound();
  const photos = [...(product.biz_product_media ?? [])].sort((a, b) => Number(b.is_cover) - Number(a.is_cover) || a.sort - b.sort);
  const logo = media.find((m) => m.kind === 'logo' && m.state === 'live')?.id ?? null;
  const cat = categories.find((c) => c.id === product.category_id) ?? null;
  const item: MarketDetail = {
    id: product.id,
    kind: product.kind,
    name: product.name,
    summary: '',
    price_cents: product.price_cents,
    price_from: product.price_from,
    ask_for_quote: product.ask_for_quote,
    unit: product.unit,
    min_order: product.min_order,
    availability: product.availability,
    lead_time_days: product.lead_time_days,
    halal_status: product.halal_status === 'not_specified' ? null : product.halal_status,
    category: cat,
    category_other: product.category_other,
    cover: photos[0]?.id ?? null,
    cover_alt: photos[0]?.alt_text ?? null,
    media_count: photos.length,
    supplier: { slug: listing?.slug ?? '', name: profile.business_name, state: profile.state, district: profile.district, country: profile.country, verified: claims.some((c) => c.status === 'approved' && c.decided_at), logo },
    description: product.description,
    specs: product.specs ?? [],
    delivery_note: product.delivery_note,
    updated_at: product.updated_at,
    media: photos.map((m) => ({ id: m.id, alt: m.alt_text, cover: m.is_cover })),
    supplier_detail: { headline: (listing?.draft?.headline as string | undefined) ?? null, accepting_requests: listing?.accepting_requests ?? true, serves_nationwide: false },
    related: [],
  };
  return (
    <ProductDetail
      item={item}
      locale={locale}
      signedIn
      saved={false}
      buyerOrgs={[]}
      preview={{
        banner: (
          <div className="mk-preview-banner" role="note">
            <p>
              <strong>{t('preview.banner')}</strong> {t(`preview.status.${product.status}`)}
            </p>
            <Link href={`/orgs/${id}/business/products?edit=${product.id}`} className="btn btn-secondary btn-sm">
              {t('preview.back')}
            </Link>
          </div>
        ),
      }}
    />
  );
}
