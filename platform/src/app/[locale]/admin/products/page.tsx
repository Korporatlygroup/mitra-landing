import { getTranslations } from 'next-intl/server';
import ProductReview from '@/components/admin/ProductReview';
import { catLabel } from '@/lib/category';
import { priceLabel } from '@/lib/market';
import { pageTitle } from '@/lib/metadata';
import { adminListProducts } from '@/server/services/biz-products';
import { getRolePermissions } from '@/server/services/orgs';
import { requireSession } from '@/server/session';
import PageHeader from '@/components/shared/PageHeader';
import TabsNav from '@/components/shared/TabsNav';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'adm2.products.title');
}

export default async function AdminProductsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const s = await requireSession({ locale, path: '/admin/products' });
  const t = await getTranslations({ locale });
  const tm = await getTranslations({ locale, namespace: 'mkt' });
  const tb = await getTranslations({ locale, namespace: 'biz2.products' });
  const mine = s.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(s.supabase, mine.role) : new Set<string>();
  if (!perms.has('listing:review')) {
    return (
      <>
        <PageHeader title={t('adm2.products.title')} />
        <p className="message message-error" role="alert">
          {t('adm2.products.noAccess')}
        </p>
      </>
    );
  }
  // Items publish without review, so the queue is usually empty: open on the live items unless something is waiting.
  let live = sp.status === 'live';
  let res = await adminListProducts(s.supabase, live ? 'live' : 'in_review');
  if (res.ok && !sp.status && res.data.length === 0) {
    live = true;
    res = await adminListProducts(s.supabase, 'live');
  }
  if (!res.ok) throw new Error(`admin products read failed: ${res.errorKey}`);
  const items = res.data.map((p) => ({ ...p, categoryText: [p.category ? catLabel(locale, p.category, p.category_other) : null, p.halal_status && p.halal_status !== 'not_specified' ? t(`uiDir.halalChip.${p.halal_status}`) : null].filter(Boolean).join(' · '), statusLabel: p.status === 'in_review' ? t('claimStatus.in_review') : p.status === 'live' ? t('adm2.products.filterLive') : p.status, priceText: p.kind === 'project' ? tm('kindName.project') : priceLabel(p, locale, tm, tb).text, kindText: tm(`kindName.${p.kind}`), availText: p.availability ? tm(`avail.${p.availability}`) : '' }));
  return (
    <>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <PageHeader title={t('adm2.products.title')} sub={t('adm2.products.sub')} />
        </div>
      </div>
      <TabsNav label={t('adm2.products.title')} items={[{ href: '/admin/products?status=in_review', label: t('adm2.products.filterAll'), active: !live }, { href: '/admin/products?status=live', label: t('adm2.products.filterLive'), active: live }]} />
      {items.length === 0 ? <div className="empty"><strong>{t('adm2.products.none')}</strong></div> : <ProductReview items={items} />}
    </>
  );
}
