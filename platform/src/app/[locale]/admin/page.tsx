import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import PageHeader from '@/components/shared/PageHeader';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { auditOutcome, humanizeCode } from '@/lib/admin-display';
import { pageTitle } from '@/lib/metadata';
import { adminListProducts } from '@/server/services/biz-products';
import { listOrderIssues } from '@/server/services/deals';
import { listDuplicateFlags, listListingQueue, listOpenReports } from '@/server/services/directory';
import { adminListNews } from '@/server/services/news';
import { adminListPrivacyRequests } from '@/server/services/privacy';
import { listAudit } from '@/server/services/audit';
import { must } from '@/server/services/result';
import { queueCounts } from '@/server/services/verification';
import { requireSession } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'adm2.overviewTitle');
}

/** A queue the signed-in role cannot read (or that failed to load) shows a dash, never "0 waiting". */
async function count(read: () => Promise<number | null>): Promise<number | null> {
  try {
    return await read();
  } catch {
    return null;
  }
}

/**
 * Operational overview: only what the database can count today (queues with waiting work, the latest recorded events, the
 * government assistance switches). No targets, trends or scores are invented. Every card links straight to its queue.
 */
export default async function AdminHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSession({ locale, path: '/admin' });
  if (!s.memberships.some((m) => m.org.type === 'mitra')) notFound();
  const t = await getTranslations({ locale });
  const ta = await getTranslations({ locale, namespace: 'adminUx' });
  const fmt = await getFormatter({ locale });
  const db = s.supabase;

  const [verification, listings, products, proposals, news, reports, reviews, duplicates, requests, issues, audit, switches] = await Promise.all([
    count(async () => {
      const c = await queueCounts(db);
      return (c.submitted ?? 0) + (c.in_review ?? 0);
    }),
    count(async () => (await listListingQueue(db, 'pending')).length),
    count(async () => {
      const r = await adminListProducts(db, 'in_review');
      return r.ok ? r.data.length : null;
    }),
    count(async () => {
      const r = await db.from('gov_change_proposals').select('id', { count: 'exact', head: true }).in('status', ['pending', 'needs_info']);
      return r.error ? null : (r.count ?? 0);
    }),
    count(async () => {
      const r = await adminListNews(db);
      return r.ok ? r.data.filter((p) => p.status === 'draft' || p.status === 'in_review').length : null;
    }),
    count(async () => (await listOpenReports(db)).length),
    count(async () => {
      const r = await db.from('business_reviews').select('id', { count: 'exact', head: true }).in('status', ['pending', 'flagged']);
      return r.error ? null : (r.count ?? 0);
    }),
    count(async () => {
      const r = await listDuplicateFlags(db, 'open');
      return r.ok ? r.data.length : null;
    }),
    count(async () => {
      const [a, b] = await Promise.all([adminListPrivacyRequests(db, 'open'), adminListPrivacyRequests(db, 'in_progress')]);
      return a.ok && b.ok ? a.data.length + b.data.length : null;
    }),
    count(async () => {
      const r = await listOrderIssues(db);
      return r.ok ? r.data.length : null;
    }),
    listAudit(db).then((rows) => rows.slice(0, 6)).catch(() => []),
    db.from('gov_settings').select('key, enabled'),
  ]);
  const sw = new Map((must(switches) ?? []).map((r: { key: string; enabled: boolean }) => [r.key, r.enabled]));

  const queues: { key: string; href: string; label: string; icon: 'shield' | 'store' | 'box' | 'target' | 'news' | 'flag' | 'star' | 'users' | 'lock' | 'file'; n: number | null }[] = [
    { key: 'verification', href: '/admin/verification', label: t('adm2.tileVerification'), icon: 'shield', n: verification },
    { key: 'listings', href: '/admin/listings', label: t('adm2.tileListings'), icon: 'store', n: listings },
    { key: 'proposals', href: '/admin/business-help', label: t('adm2.tileProposals'), icon: 'target', n: proposals },
    { key: 'products', href: '/admin/products', label: t('adm2.tileProducts'), icon: 'box', n: products },
    { key: 'news', href: '/admin/news', label: ta('dash.tileNews'), icon: 'news', n: news },
    { key: 'reports', href: '/admin/reports', label: ta('dash.tileReports'), icon: 'flag', n: reports },
    { key: 'reviews', href: '/admin/reviews', label: ta('dash.tileReviews'), icon: 'star', n: reviews },
    { key: 'duplicates', href: '/admin/duplicates', label: ta('dash.tileDuplicates'), icon: 'users', n: duplicates },
    { key: 'requests', href: '/admin/privacy-requests', label: ta('dash.tileRequests'), icon: 'lock', n: requests },
    { key: 'issues', href: '/admin/issues', label: ta('dash.tileIssues'), icon: 'file', n: issues },
  ];
  const waiting = queues.reduce((sum, q) => sum + (q.n ?? 0), 0);

  const actorIds = [...new Set(audit.map((r) => r.actor_user_id).filter((x): x is string => Boolean(x)))];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data } = await db.from('profiles').select('id, display_name').in('id', actorIds);
    for (const p of data ?? []) if (p.display_name) names.set(p.id as string, p.display_name as string);
  }
  const tl = await getTranslations({ locale, namespace: 'adminUx.audit' });
  const eventLabel = (code: string) => (tl.has(`events.${code.replace(/\./g, '_')}`) ? tl(`events.${code.replace(/\./g, '_')}`) : humanizeCode(code));

  return (
    <>
      <PageHeader title={t('adm2.overviewTitle')} sub={waiting > 0 ? ta('dash.sumWaiting', { n: waiting }) : ta('dash.sumClear')} />

      <section aria-labelledby="dash-q" className="adm-dash">
        <h2 id="dash-q" className="sr">
          {ta('dash.queues')}
        </h2>
        <ul className="adm-queues">
          {queues.map((q) => (
            <li key={q.key}>
              <Link href={q.href} className={`adm-q${q.n ? ' has-work' : ''}`} data-queue={q.key}>
                <span className="adm-q-ic" aria-hidden="true">
                  <Icon name={q.icon} size={20} />
                </span>
                <span className="adm-q-n">{q.n === null ? '—' : q.n}</span>
                <span className="adm-q-l">{q.label}</span>
                <span className="adm-q-go">{q.n === null ? ta('dash.noAccess') : q.n ? ta('dash.openQueue') : ta('dash.nothing')}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="adm-dash-cols">
        <section className="acard" aria-labelledby="dash-act">
          <div className="adm-sec-h">
            <h2 id="dash-act">{ta('dash.recent')}</h2>
            <Link href="/admin/audit" className="dcard-go">
              {ta('dash.allActivity')}
            </Link>
          </div>
          {audit.length === 0 ? (
            <p className="adm-muted">{ta('dash.noActivity')}</p>
          ) : (
            <ul className="adm-feed">
              {audit.map((r) => (
                <li key={r.id} data-outcome={auditOutcome(r.action)}>
                  <span className="adm-feed-dot" aria-hidden="true" />
                  <span>
                    <strong>{eventLabel(r.action)}</strong>
                    <small>
                      {r.actor_user_id ? (names.get(r.actor_user_id) ?? tl('unknownActor')) : tl('system')} · {fmt.dateTime(new Date(r.at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC
                    </small>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="acard" aria-labelledby="adm-sw">
          <div className="adm-sec-h">
            <h2 id="adm-sw">{t('adm2.switches')}</h2>
            <Link href="/admin/business-help" className="dcard-go">
              {t('adm2.manage')}
            </Link>
          </div>
          <ul className="adm-switches">
            {([['publishing_enabled', 'swPublishing'], ['monitoring_enabled', 'swMonitoring'], ['notifications_enabled', 'swNotifications']] as const).map(([k, label]) => (
              <li key={k}>
                <span>{t(`adm2.${label}`)}</span>
                <span className={`chip-x ${sw.get(k) ? 'green' : ''}`}>{sw.get(k) ? t('adm2.on') : t('adm2.off')}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
