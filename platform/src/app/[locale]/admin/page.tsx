import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { adminListProducts } from '@/server/services/biz-products';
import { listListingQueue } from '@/server/services/directory';
import { adminListNews } from '@/server/services/news';
import { must, type Result } from '@/server/services/result';
import { queueCounts } from '@/server/services/verification';
import { requireSession } from '@/server/session';
import { notFound } from 'next/navigation';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'adm2.overviewTitle');
}

export default async function AdminHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSession({ locale, path: '/admin' });
  if (!s.memberships.some((m) => m.org.type === 'mitra')) notFound();
  const t = await getTranslations({ locale });
  const [verif, listings, products, news, proposals, switches] = await Promise.all([
    queueCounts(s.supabase),
    listListingQueue(s.supabase, 'pending'),
    adminListProducts(s.supabase, 'in_review'),
    adminListNews(s.supabase),
    s.supabase.from('gov_change_proposals').select('id', { count: 'exact', head: true }).in('status', ['pending', 'needs_info']),
    s.supabase.from('gov_settings').select('key, enabled'),
  ]);
  // A failed read is an error, never "0 waiting". A role without the permission sees a dash for that queue.
  const count = <T,>(r: Result<T[]>, n: (rows: T[]) => number) => {
    if (r.ok) return n(r.data);
    // These RPCs answer "not_found" to a role without the permission.
    if (r.errorKey === 'not_found' || r.errorKey === 'forbidden') return '—';
    throw new Error(`admin queue read failed: ${r.errorKey}`);
  };
  must(proposals);
  const sw = new Map((must(switches) ?? []).map((r: { key: string; enabled: boolean }) => [r.key, r.enabled]));
  const tiles = [
    { href: '/admin/verification', label: t('adm2.tileVerification'), n: (verif.submitted ?? 0) + (verif.in_review ?? 0) },
    { href: '/admin/listings', label: t('adm2.tileListings'), n: listings.length },
    { href: '/admin/products', label: t('adm2.tileProducts'), n: count(products, (rows) => rows.length) },
    { href: '/admin/business-help', label: t('adm2.tileProposals'), n: proposals.count ?? 0 },
    { href: '/admin/news', label: t('adm2.tileNews'), n: count(news, (rows) => rows.filter((p) => p.status === 'draft').length) },
  ];
  return (
    <>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <div>
          <PageHeader title={t('adm2.overviewTitle')} sub={t('adm2.overviewSub')} />
        </div>
      </div>
      <div className="tiles">
        {tiles.map((x) => (
          <Link key={x.href} href={x.href} className="tile">
            <span className="mut" style={{ fontWeight: 700, fontSize: '0.875rem' }}>
              {x.label}
            </span>
            <span className="tile-n">{x.n}</span>
            <span style={{ color: 'var(--brand)', fontWeight: 700, fontSize: '0.875rem' }}>{t('adm2.open')}</span>
          </Link>
        ))}
      </div>
      <section className="acard" aria-labelledby="adm-sw">
        <h2 id="adm-sw" style={{ margin: 0, fontSize: '1.0625rem' }}>
          {t('adm2.switches')}
        </h2>
        <p style={{ margin: 0, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {([['publishing_enabled', 'swPublishing'], ['monitoring_enabled', 'swMonitoring'], ['notifications_enabled', 'swNotifications']] as const).map(([k, label]) => (
            <span key={k} className={`chip-x ${sw.get(k) ? 'green' : ''}`}>
              {t(`adm2.${label}`)}: {sw.get(k) ? t('adm2.on') : t('adm2.off')}
            </span>
          ))}
        </p>
        <Link href="/admin/business-help" className="dcard-go">
          {t('adm2.manage')}
        </Link>
      </section>
    </>
  );
}
