import { getFormatter, getTranslations } from 'next-intl/server';
import StatusBadge, { type BadgeTone } from '@/components/shared/StatusBadge';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import { auditFilterSchema } from '@/lib/schemas';
import { AUDIT_ACTIONS, listAudit } from '@/server/services/audit';
import { getRolePermissions } from '@/server/services/orgs';
import { requireSession } from '@/server/session';
import { humanizeCode, auditOutcome } from '@/lib/admin-display';
import { pageTitle } from '@/lib/metadata';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'admin.auditTitle');
}

/** Audit log: filter by action, newest first. Read-only; the database (RLS on audit_log) decides which rows come back. */
export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  // Admins are sent through MFA by requireSession; owners of ordinary organisations are not.
  const s = await requireSession({ locale, path: '/admin/audit' });
  const t = await getTranslations({ locale, namespace: 'admin' });
  const ta = await getTranslations({ locale, namespace: 'adminUx.audit' });
  const fmt = await getFormatter({ locale });

  // UI hint only: the database (RLS on audit_log) decides which rows come back.
  const roles = [...new Set(s.memberships.map((m) => m.role))];
  const canRead = (await Promise.all(roles.map((r) => getRolePermissions(s.supabase, r)))).some((p) => p.has('audit:read'));
  if (!canRead) {
    return (
      <>
        <PageHeader title={t('auditTitle')} />
        <p role="alert" className="message message-error">
          {t('noAccess')}
        </p>
      </>
    );
  }

  const filter = auditFilterSchema.safeParse({ action: typeof sp.action === 'string' && sp.action ? sp.action : undefined });
  const action = filter.success ? filter.data.action : undefined;
  const rows = await listAudit(s.supabase, action);

  // Names for the people in the list (profiles are readable to administrators under RLS; anyone not readable shows as "Another user").
  const actorIds = [...new Set(rows.map((r) => r.actor_user_id).filter((x): x is string => Boolean(x)))];
  const names = new Map<string, string>();
  if (actorIds.length) {
    const { data } = await s.supabase.from('profiles').select('id, display_name').in('id', actorIds);
    for (const p of data ?? []) if (p.display_name) names.set(p.id as string, p.display_name as string);
  }
  const eventLabel = (code: string) => (ta.has(`events.${code.replace(/\./g, '_')}`) ? ta(`events.${code.replace(/\./g, '_')}`) : humanizeCode(code));
  const keyLabel = (k: string) => (ta.has(`detailKeys.${k}`) ? ta(`detailKeys.${k}`) : humanizeCode(k));
  const TONE: Record<string, BadgeTone> = { ok: 'green', attention: 'red', decided: 'brand' };
  const OUTCOME = { ok: ta('outcomeOk'), attention: ta('outcomeAttention'), decided: ta('outcomeDecided') };
  const plain = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : Array.isArray(v) ? v.map(plain).join(', ') : JSON.stringify(v));

  return (
    <>
      <PageHeader title={t('auditTitle')} sub={ta('intro')} />
      <form method="get" className="toolbar-x adm-toolbar">
        <label htmlFor="action" className="sr">
          {t('filterLabel')}
        </label>
        <select id="action" name="action" defaultValue={action ?? ''} className="select-x" style={{ minWidth: '16rem' }}>
          <option value="">{t('filterAll')}</option>
          {AUDIT_ACTIONS.map((a) => (
            <option key={a} value={a}>
              {eventLabel(a)}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary btn-sm">
          {t('filterApply')}
        </button>
        <span className="adm-count" role="status">
          {ta('results', { n: rows.length })} · {ta('timeNote')}
        </span>
      </form>
      {rows.length === 0 ? (
        <EmptyState icon="list" title={t('empty')} text={t('auditIntro')} />
      ) : (
        <div className="dtable-wrap rtable adm-table">
          <table className="dtable">
            <caption className="sr">{t('auditTitle')}</caption>
            <thead>
              <tr>
                {(['event', 'who', 'when', 'outcome', 'details'] as const).map((k) => (
                  <th key={k} scope="col">
                    {ta(`columns.${k}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const outcome = auditOutcome(r.action);
                const d = Object.entries(r.details ?? {}).filter(([, v]) => v !== null && v !== undefined && v !== '');
                return (
                  <tr key={r.id} data-action={r.action}>
                    <td data-primary="true">
                      <strong>{eventLabel(r.action)}</strong>
                    </td>
                    <td data-label={ta('columns.who')}>{r.actor_user_id ? (names.get(r.actor_user_id) ?? ta('unknownActor')) : ta('system')}</td>
                    <td data-label={ta('columns.when')}>{`${fmt.dateTime(new Date(r.at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC`}</td>
                    <td data-label={ta('columns.outcome')}>
                      <StatusBadge label={OUTCOME[outcome]} tone={TONE[outcome]} />
                    </td>
                    <td data-label={ta('columns.details')} className="adm-details">
                      {d.length ? (
                        <dl className="adm-kv">
                          {d.slice(0, 4).map(([k, v]) => (
                            <div key={k}>
                              <dt>{keyLabel(k)}</dt>
                              <dd>{plain(v)}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <span className="adm-muted">{ta('noDetails')}</span>
                      )}
                      <details className="adm-tech">
                        <summary>{ta('techSummary')}</summary>
                        <dl className="adm-kv">
                          <div>
                            <dt>{ta('techCode')}</dt>
                            <dd>
                              <code>{r.action}</code>
                            </dd>
                          </div>
                          {r.actor_user_id ? (
                            <div>
                              <dt>{ta('techActor')}</dt>
                              <dd>
                                <code>{r.actor_user_id}</code>
                              </dd>
                            </div>
                          ) : null}
                          {r.entity_type ? (
                            <div>
                              <dt>{ta('techObject')}</dt>
                              <dd>
                                <code>
                                  {r.entity_type}
                                  {r.entity_id ? ` ${r.entity_id}` : ''}
                                </code>
                              </dd>
                            </div>
                          ) : null}
                        </dl>
                        <pre className="details">{JSON.stringify(r.details, null, 1)}</pre>
                      </details>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
