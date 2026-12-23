import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { confirmProgrammeAction, setProgrammeStateAction, setSettingAction } from './actions';
import AdminHelpNav from './AdminHelpNav';
import ActionForm from '@/components/ActionForm';
import { AdminPager, AdminSearch } from '@/components/admin/AdminListControls';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import StatusBadge, { type BadgeTone } from '@/components/shared/StatusBadge';
import { Link } from '@/i18n/navigation';
import { adminListState, adminSlice } from '@/lib/admin-list';
import { safeHttpsUrl } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import { requireGovAdmin } from '@/server/gov-admin-context';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.admin.title');
}

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();
// Closing dates are Malaysia dates.
const day = (offset: number) => new Date(Date.now() + (8 + offset * 24) * 3600_000).toISOString().slice(0, 10);
const olderThanHours = (iso: string | null, h: number) => !iso || Date.parse(iso) < Date.now() - h * 3600_000;

interface SourceRow { id: string; name: string; health: string; enabled: boolean; last_checked_at: string | null; last_success_at: string | null; next_check_at: string | null; consecutive_failures: number; freshness_hours: number }
interface ProposalRow { id: string; kind: string; external_key: string; flags: string[]; created_at: string; candidate: { name?: string } }
interface ProgRow { id: string; source_id: string; name: string | null; publication_state: string; application_status: string; verification_status: string; current_version_id: string | null; last_checked_at: string | null; closes_on: string | null }

/** Operations overview: switches, source health, review queue, programmes. All numbers come from real rows (RLS limits them to staff). */
export default async function GovAdminHome({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const list = adminListState(await searchParams);
  const ctx = await requireGovAdmin(locale, '/admin/business-help');
  const t = await getTranslations({ locale, namespace: 'gov' });
  const fmt = await getFormatter({ locale });
  if (!ctx.canView) notFound();
  const db = ctx.session.supabase;
  const when = (d: string | null) => (d ? fmt.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC' : '—');
  const since = hoursAgo(24);

  const [settings, sources, proposals, progs, checks, dead, pageChanges] = await Promise.all([
    db.from('gov_settings').select('key, enabled').order('key'),
    db.from('gov_sources').select('id, name, health, enabled, last_checked_at, last_success_at, next_check_at, consecutive_failures, freshness_hours').order('name'),
    db.from('gov_change_proposals').select('id, kind, external_key, flags, created_at, candidate').in('status', ['pending', 'needs_info']).order('created_at').limit(50),
    db.from('gov_programmes').select('id, source_id, name, publication_state, application_status, verification_status, current_version_id, last_checked_at, closes_on').order('name').limit(100),
    db.from('gov_fetch_results').select('outcome').gte('fetched_at', since).limit(1000),
    db.from('gov_fetch_jobs').select('id', { count: 'exact', head: true }).eq('status', 'dead'),
    db.from('gov_page_changes').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
  ]);
  const checkRows = (checks.data ?? []) as { outcome: string }[];
  const failed = checkRows.filter((c) => c.outcome !== 'ok' && c.outcome !== 'unchanged').length;
  const queue = (proposals.data ?? []) as ProposalRow[];
  const sourceRows = (sources.data ?? []) as SourceRow[];
  const progRows = (progs.data ?? []) as ProgRow[];
  const progPage = adminSlice(progRows, list, (p) => p.name ?? '', 20);
  const freshness = new Map(sourceRows.map((s) => [s.id, s.freshness_hours]));
  // Exactly the rule the public catalogue applies: not verified, or not checked within the source's window.
  const recheck = progRows.filter(
    (p) => p.publication_state === 'published' && (p.verification_status !== 'verified' || olderThanHours(p.last_checked_at, freshness.get(p.source_id) ?? 72)),
  );
  const staleCount = recheck.length;
  const versionIds = recheck.flatMap((p) => (p.current_version_id ? [p.current_version_id] : []));
  const versions = versionIds.length ? await db.from('gov_programme_versions').select('id, data').in('id', versionIds) : { data: [] };
  const officialUrl = new Map(((versions.data ?? []) as { id: string; data: { info_url?: string } }[]).map((v) => [v.id, safeHttpsUrl(v.data?.info_url)]));
  const published = progRows.filter((p) => p.publication_state === 'published' && p.closes_on);
  const expiredCount = published.filter((p) => p.closes_on! < day(0)).length;
  const closingCount = published.filter((p) => p.closes_on! >= day(0) && p.closes_on! <= day(30)).length;
  const attention = [
    { key: 'expired', n: expiredCount, href: '#gv-prog-h' },
    { key: 'closing', n: closingCount, href: '#gv-prog-h' },
    { key: 'sources', n: sourceRows.filter((s) => s.health === 'degraded' || s.health === 'failing').length, href: '/admin/business-help/sources' },
    { key: 'dead', n: dead.count ?? 0, href: '/admin/business-help/sources' },
    { key: 'stale', n: staleCount, href: '#gv-re-h' },
    { key: 'pages', n: pageChanges.count ?? 0, href: '/admin/business-help/page-changes' },
    { key: 'proposals', n: queue.length, href: '#gv-q-h' },
  ].filter((a) => a.n > 0);

  const healthTone = (h: string): BadgeTone => (h === 'healthy' ? 'green' : h === 'unknown' ? 'neutral' : 'red');
  const pubTone = (p: string): BadgeTone => (p === 'published' ? 'green' : p === 'paused' ? 'gold' : 'neutral');

  return (
    <>
      <PageHeader title={t('admin.title')} />
      <AdminHelpNav locale={locale} current="home" canReview={ctx.canReview} />
      <p><Link href="/admin/business-help/research" locale={locale} className="btn btn-secondary">Research review queue</Link></p>

      <section aria-labelledby="gv-att-h" data-testid="gov-attention" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-att-h">{t('admin.attention.title')}</h2>
        </div>
        {attention.length === 0 ? (
          <EmptyState icon="check" title={t('admin.attention.none')} text={t('admin.attention.title')} />
        ) : (
          <ul className="xgrid xgrid-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {attention.map((a) => (
              <li key={a.key} className="acard" data-attention={a.key}>
                <p style={{ margin: 0 }}>
                  <b className="gv-n">{fmt.number(a.n)}</b> {t(`admin.attention.${a.key}`)}
                </p>
                <div>
                  <Link href={a.href} locale={locale} className="btn btn-secondary btn-sm">
                    {t('admin.attention.open')}
                    <span className="p5b-sr">: {t(`admin.attention.${a.key}`)}</span>
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {recheck.length > 0 ? (
        <section aria-labelledby="gv-re-h" data-testid="gov-recheck" className="gv-sec">
          <div className="sechead">
            <h2 id="gv-re-h">{t('admin.recheck.title')}</h2>
          </div>
          <p className="muted">{t('admin.recheck.intro')}</p>
          <ul className="stack-x" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {recheck.map((p) => {
              const url = p.current_version_id ? officialUrl.get(p.current_version_id) : null;
              return (
                <li key={p.id} className="rrow" data-recheck={p.id}>
                  <div className="rrow-top">
                    <h3>{p.name ?? '—'}</h3>
                    {url ? (
                      <a href={url} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                        {t('admin.recheck.open')}
                        <span className="p5b-sr">: {p.name ?? ''}</span>
                      </a>
                    ) : null}
                  </div>
                  <div className="meta">
                    <span>
                      {t('admin.lastChecked')}: {when(p.last_checked_at)}
                    </span>
                    <span>{t('admin.recheck.window', { hours: freshness.get(p.source_id) ?? 72 })}</span>
                  </div>
                  {ctx.canPublish ? (
                    <ActionForm action={confirmProgrammeAction} submitLabel={t('admin.recheck.confirm')}>
                      <input type="hidden" name="programmeId" value={p.id} />
                      <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                        <input type="checkbox" name="opened" required />
                        <span>{t('admin.recheck.opened')}</span>
                      </label>
                      <div className="field">
                        <label htmlFor={`re-${p.id}`}>{t('admin.reason')}</label>
                        <input id={`re-${p.id}`} name="reason" type="text" required minLength={5} maxLength={1000} />
                      </div>
                    </ActionForm>
                  ) : (
                    <p className="muted">{t('admin.recheck.needPublisher')}</p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="gv-stats-h" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-stats-h">{t('admin.stats')}</h2>
        </div>
        <div className="xgrid-m" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(10rem, 1fr))' }}>
          <div className="mcard">
            <b data-testid="gov-stat-checks">{fmt.number(checkRows.length)}</b>
            <span>{t('admin.checks')}</span>
          </div>
          <div className="mcard">
            <b data-testid="gov-stat-failed">{fmt.number(failed)}</b>
            <span>{t('admin.failedChecks')}</span>
          </div>
          <div className="mcard">
            <b data-testid="gov-stat-pending">{fmt.number(queue.length)}</b>
            <span>{t('admin.pending')}</span>
          </div>
        </div>
      </section>

      <section aria-labelledby="gv-sw-h" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-sw-h">{t('admin.switches')}</h2>
        </div>
        <ul className="xgrid xgrid-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {((settings.data ?? []) as { key: string; enabled: boolean }[]).map((s) => (
            <li key={s.key} className="acard" data-setting={s.key}>
              <div className="rrow-top">
                <strong>{t(`admin.${s.key}`)}</strong>
                <StatusBadge label={s.enabled ? t('admin.on') : t('admin.off')} tone={s.enabled ? 'green' : 'neutral'} />
              </div>
              {ctx.canSources ? (
                <ActionForm action={setSettingAction} submitLabel={s.enabled ? t('admin.turnOff') : t('admin.turnOn')} variant={s.enabled ? 'danger' : 'primary'}>
                  <input type="hidden" name="key" value={s.key} />
                  <input type="hidden" name="enabled" value={s.enabled ? 'false' : 'true'} />
                  <div className="field">
                    <label htmlFor={`sw-${s.key}`}>{t('admin.reason')}</label>
                    <input id={`sw-${s.key}`} name="reason" type="text" required minLength={5} maxLength={1000} />
                  </div>
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="gv-src-h" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-src-h">{t('admin.sources')}</h2>
          <Link href="/admin/business-help/sources" locale={locale}>
            {t('admin.manageSources')}
          </Link>
        </div>
        {sourceRows.length === 0 ? (
          <EmptyState icon="globe" title={t('admin.noSources')} text={t('admin.sources')} />
        ) : (
          <ul className="xgrid xgrid-3" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {sourceRows.map((s) => (
              <li key={s.id} className="acard">
                <div className="rrow-top">
                  <h3 style={{ margin: 0, fontSize: '1rem' }}>{s.name}</h3>
                  <StatusBadge label={`${t('admin.health')}: ${t(`admin.health_${s.health}`)}`} tone={healthTone(s.health)} />
                </div>
                <p style={{ margin: 0 }}>
                  <StatusBadge label={s.enabled ? t('admin.on') : t('admin.off')} tone={s.enabled ? 'green' : 'neutral'} />
                </p>
                <dl className="pcard-facts" style={{ gridTemplateColumns: '1fr 1fr' }}>
                  <div>
                    <dt>{t('admin.lastChecked')}</dt>
                    <dd>{when(s.last_checked_at)}</dd>
                  </div>
                  <div>
                    <dt>{t('admin.lastSuccess')}</dt>
                    <dd>{when(s.last_success_at)}</dd>
                  </div>
                  <div>
                    <dt>{t('admin.nextCheck')}</dt>
                    <dd>{when(s.next_check_at)}</dd>
                  </div>
                  <div>
                    <dt>{t('admin.failures')}</dt>
                    <dd>{s.consecutive_failures}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="gv-q-h" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-q-h">{t('admin.queue')}</h2>
        </div>
        {queue.length === 0 ? (
          <EmptyState icon="check" title={t('admin.queueEmpty')} text={t('admin.queue')} />
        ) : (
          <ul className="stack-x" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {queue.map((q) => (
              <li key={q.id} className="rrow" data-proposal={q.id}>
                <div className="rrow-top">
                  <h3>{q.candidate?.name ?? q.external_key}</h3>
                  <Link href={`/admin/business-help/review/${q.id}`} locale={locale} className="btn btn-primary btn-sm">
                    {t('admin.review')}
                    <span className="p5b-sr">: {q.candidate?.name ?? q.external_key}</span>
                  </Link>
                </div>
                <div className="meta">
                  <span>
                    {t('admin.kind')}: {t(`admin.kinds.${q.kind}`)}
                  </span>
                  <span>{when(q.created_at)}</span>
                </div>
                {q.flags.length ? (
                  <p className="pcard-chips" style={{ margin: 0 }}>
                    {q.flags.map((f) => (
                      <StatusBadge key={f} label={t.has(`admin.flags.${f}`) ? t(`admin.flags.${f}`) : f} tone="red" />
                    ))}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="gv-prog-h" className="gv-sec">
        <div className="sechead">
          <h2 id="gv-prog-h">{t('admin.programmes')}</h2>
        </div>
        <AdminSearch locale={locale} action="/admin/business-help" q={list.q} total={progPage.total} />
        <ul className="stack-x" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {progPage.rows.map((p) => (
            <li key={p.id} className="rrow" data-programme-id={p.id}>
              <div className="rrow-top">
                <h3>{p.name ?? '—'}</h3>
                <StatusBadge label={`${t('admin.state')}: ${p.publication_state}`} tone={pubTone(p.publication_state)} />
              </div>
              <div className="meta">
                <span>
                  {t('card.status')}: {t(`status.${p.application_status}`)}
                </span>
                <span>
                  {t('admin.lastChecked')}: {when(p.last_checked_at)}
                </span>
                {p.closes_on ? (
                  <span>
                    {t('admin.closesOn')}: {fmt.dateTime(new Date(p.closes_on), { dateStyle: 'medium', timeZone: 'UTC' })}
                  </span>
                ) : null}
              </div>
              <div className="gv-controls">
                {ctx.canPublish && p.publication_state !== 'archived' && p.publication_state !== 'hidden' ? (
                  <ActionForm action={setProgrammeStateAction} submitLabel={p.publication_state === 'paused' ? t('admin.resume') : t('admin.pause')} variant="secondary">
                    <input type="hidden" name="programmeId" value={p.id} />
                    <input type="hidden" name="state" value={p.publication_state === 'paused' ? 'published' : 'paused'} />
                    <div className="field">
                      <label htmlFor={`pr-${p.id}`}>{t('admin.reason')}</label>
                      <input id={`pr-${p.id}`} name="reason" type="text" required minLength={5} maxLength={1000} />
                    </div>
                  </ActionForm>
                ) : null}
                {ctx.canPublish && (p.publication_state === 'published' || p.publication_state === 'paused') ? (
                  <ActionForm action={setProgrammeStateAction} submitLabel={t('admin.archiveConfirm')} variant="danger">
                    <p className="hint">{t('admin.archiveHelp')}</p>
                    <input type="hidden" name="programmeId" value={p.id} />
                    <input type="hidden" name="state" value="archived" />
                    <div className="field">
                      <label htmlFor={`ar-${p.id}`}>{t('admin.reason')}</label>
                      <input id={`ar-${p.id}`} name="reason" type="text" required minLength={5} maxLength={1000} />
                    </div>
                  </ActionForm>
                ) : null}
              </div>
              {ctx.canReview && p.publication_state !== 'hidden' ? (
                <div className="rrow-foot">
                  <Link href={`/admin/business-help/programmes/${p.id}/edit`} locale={locale} className="btn btn-secondary btn-sm">
                    {t('admin.edit')}
                    <span className="p5b-sr">: {p.name ?? ''}</span>
                  </Link>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
        <AdminPager locale={locale} path="/admin/business-help" page={progPage.page} pages={progPage.pages} params={{ q: list.q }} />
      </section>
    </>
  );
}
