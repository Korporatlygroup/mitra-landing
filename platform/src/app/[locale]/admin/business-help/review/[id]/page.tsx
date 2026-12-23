import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations } from 'next-intl/server';
import { decideProposalAction } from '../../actions';
import ActionForm from '@/components/ActionForm';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { requireGovAdmin } from '@/server/gov-admin-context';
import PageHeader from '@/components/shared/PageHeader';
import { humanizeCode } from '@/lib/admin-display';
import StatusBadge from '@/components/shared/StatusBadge';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.admin.review');
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * One proposed change: the extracted information, a before/after comparison against the published version, the evidence
 * text that was read, and the decision form. A reason is required for every decision. Approval also needs the publish
 * permission and the publishing switch; the database refuses stale proposals and links on unapproved sites.
 */
export default async function ReviewPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!UUID.test(id)) notFound();
  const ctx = await requireGovAdmin(locale, `/admin/business-help/review/${id}`);
  const t = await getTranslations({ locale, namespace: 'gov' });
  const r = await getTranslations({ locale, namespace: 'adminUx.rv' });
  const fmt = await getFormatter({ locale });
  if (!ctx.canView) notFound();
  const db = ctx.session.supabase;
  const { data: p } = await db
    .from('gov_change_proposals')
    .select('id, kind, status, flags, diff, candidate, result_id, decision_reason, proposed_by')
    .eq('id', id)
    .maybeSingle();
  if (!p) notFound();
  const { data: ev } = p.result_id ? await db.from('gov_fetch_results').select('evidence_excerpt, url, fetched_at').eq('id', p.result_id).maybeSingle() : { data: null };
  const c = p.candidate as Record<string, unknown> & { review_notes?: string[]; name?: string };
  const diff = (p.diff ?? {}) as Record<string, { old: unknown; new: unknown }>;
  const open = p.status === 'pending' || p.status === 'needs_info';
  const manual = Boolean(p.proposed_by);
  // The database refuses approval by the person who entered a manual change; the button is hidden so nobody is invited to try.
  const ownEntry = manual && p.proposed_by === ctx.session.user.id;
  const fieldLabel = (k: string) => (t.has(`admin.fields.${k}`) ? t(`admin.fields.${k}`) : humanizeCode(k));
  const safeUrl = (v: unknown) => (typeof v === 'string' && /^https?:\/\//i.test(v) ? v : null);
  const money = (v: unknown) => (v === undefined || v === null || v === '' ? null : fmt.number(Number(v), { style: 'currency', currency: 'MYR', maximumFractionDigits: 0 }));
  // One readable value for any field: text, link, list, amount, or a short sentence. Never raw JSON.
  const render = (k: string, v: unknown): ReactNode => {
    if (v === undefined || v === null || v === '') return <span className="adm-muted">{r('notProvided')}</span>;
    if (k === 'amount_min' || k === 'amount_max') return money(v) ?? String(v);
    if (k === 'funding_type') return r.has(`types.${String(v)}`) ? r(`types.${String(v)}`) : humanizeCode(String(v));
    if (k === 'application_channel') return r.has(`channels.${String(v)}`) ? r(`channels.${String(v)}`) : humanizeCode(String(v));
    if (k === 'rules') return Array.isArray(v) ? <ul>{(v as { quote?: string }[]).map((x, n) => <li key={n}>{x.quote ?? ''}</li>)}</ul> : null;
    if (k === 'terms' && Array.isArray(v)) return <ul>{(v as { label?: string; text?: string }[]).map((x, n) => <li key={n}><strong>{x.label}</strong> {x.text}</li>)}</ul>;
    if (Array.isArray(v)) return v.every((x) => typeof x === 'string') ? <ul>{v.map((x) => <li key={String(x)}>{String(x)}</li>)}</ul> : <ul>{v.map((x, n) => <li key={n}>{typeof x === 'object' ? Object.values(x as object).join(' ') : String(x)}</li>)}</ul>;
    const url = safeUrl(v);
    if (url) return <a href={url} target="_blank" rel="noopener noreferrer">{url}</a>;
    if (typeof v === 'object') return <span className="adm-muted">{Object.values(v as object).join(', ')}</span>;
    return String(v);
  };
  const SUMMARY = ['description', 'funding_type', 'amount_min', 'amount_max', 'application_channel', 'application_url', 'info_url', 'opens_on', 'closes_on', 'documents', 'terms', 'rules'];
  const shown = SUMMARY.filter((k) => c[k] !== undefined && c[k] !== null && c[k] !== '' && !(Array.isArray(c[k]) && (c[k] as unknown[]).length === 0));
  const diffKeys = Object.keys(diff);
  const statusLabel = r.has(`closedStatus.${p.status}`) ? r(`closedStatus.${p.status}`) : humanizeCode(p.status);
  const allowed = (['approve', 'reject', 'needs_info'] as const).filter((d) => (d === 'approve' ? ctx.canPublish && !ownEntry : ctx.canReview));
  const partial = (c as { extraction_status?: string }).extraction_status === 'partial';

  return (
    <>
      <p>
        <Link href="/admin/business-help" locale={locale}>
          {r('back')}
        </Link>
      </p>
      <PageHeader title={c.name ?? '-'} sub={`${t(`admin.kinds.${p.kind}`)} · ${statusLabel}`} />

      <div className="rvw">
        <div>
          <section aria-labelledby="rv-warn-h" className={`rvw-card${(p.flags as string[]).length || partial || c.review_notes?.length ? ' rvw-warn' : ''}`}>
            <h2 id="rv-warn-h">{r('needsReview')}</h2>
            {(p.flags as string[]).length || partial || c.review_notes?.length ? (
              <>
                <div className="rvw-chips">
                  {(p.flags as string[]).map((f) => (
                    <StatusBadge key={f} tone="gold" label={t.has(`admin.flags.${f}`) ? t(`admin.flags.${f}`) : humanizeCode(f)} />
                  ))}
                  {partial ? <StatusBadge tone="gold" label={r('extractPartial')} /> : null}
                </div>
                {c.review_notes?.length ? <ul>{c.review_notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
              </>
            ) : (
              <p className="rvw-help">{r('needsReviewNone')}</p>
            )}
            {manual ? (
              <p role="note" data-testid="gov-manual-note" className="rvw-help">
                {t('admin.rv.manualNote')}
              </p>
            ) : null}
          </section>

          {diffKeys.length ? (
            <section aria-labelledby="rv-diff-h" className="rvw-card">
              <h2 id="rv-diff-h">{r('whatChanged')}</h2>
              <p className="rvw-help">{r('whatChangedHelp')}</p>
              <div className="rvw-diff">
                {diffKeys.map((k) => (
                  <div key={k} className="rvw-diff-row">
                    <strong>{fieldLabel(k)}</strong>
                    <div className="rvw-old" lang="ms">
                      <span className="rvw-tag">{r('before')}</span>
                      {diff[k]!.old === null || diff[k]!.old === undefined ? r('noPublished') : render(k, diff[k]!.old)}
                    </div>
                    <div className="rvw-new" lang="ms">
                      <span className="rvw-tag">{r('after')}</span>
                      {render(k, diff[k]!.new)}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <section aria-labelledby="rv-cand-h" className="rvw-card">
            <h2 id="rv-cand-h">{r('details')}</h2>
            <dl className="rvw-fields" lang="ms">
              {shown.map((k) => (
                <div key={k}>
                  <dt>{fieldLabel(k)}</dt>
                  <dd>{render(k, c[k])}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section aria-labelledby="rv-ev-h" className="rvw-card">
            <h2 id="rv-ev-h">{r('evidence')}</h2>
            {ev ? (
              <>
                <p className="rvw-help">
                  {r('evidenceSource')}: {safeUrl(ev.url) ? <a href={safeUrl(ev.url)!} target="_blank" rel="noopener noreferrer">{ev.url}</a> : ev.url} · {r('evidenceDate')}: {fmt.dateTime(new Date(ev.fetched_at), { dateStyle: 'medium', timeStyle: 'short' })}
                </p>
                <pre lang="ms" className="rvw-evidence">{ev.evidence_excerpt}</pre>
              </>
            ) : (
              <p className="rvw-help">{r('noEvidence')}</p>
            )}
          </section>

          {ctx.canReview ? (
            <details className="rvw-card adm-tech">
              <summary>{r('technical')}</summary>
              <p className="rvw-help">{r('technicalHelp')}</p>
              <pre lang="ms">{JSON.stringify({ ...c, review_notes: undefined }, null, 2)}</pre>
            </details>
          ) : null}
        </div>

        <aside className="rvw-side" aria-labelledby="rv-dec-h">
          <section className="rvw-card">
            <h2 id="rv-dec-h">{r('decision')}</h2>
            {open ? (
              <>
                <p className="rvw-help">{r('decisionHelp')}</p>
                {ownEntry ? (
                  <p role="note" data-testid="gov-own-entry" className="rvw-help">
                    {t('admin.rv.proposedByYou')}
                  </p>
                ) : null}
                {allowed.length ? (
                  <ActionForm action={decideProposalAction} submitLabel={r('submit')} variant="primary">
                    <input type="hidden" name="proposalId" value={p.id} />
                    <input type="hidden" name="expectedStatus" value={p.status} />
                    <fieldset className="rvw-choices">
                      <legend className="sr">{r('choose')}</legend>
                      {allowed.map((d, n) => {
                        const key = d === 'approve' ? 'Approve' : d === 'reject' ? 'Reject' : 'NeedsInfo';
                        return (
                          <label key={d} className="rvw-choice">
                            <input type="radio" name="decision" value={d} required={n === 0} />
                            <div>
                              <strong>{r(`choose${key}`)}</strong>
                              <span>{r(`choose${key}Help`)}</span>
                            </div>
                          </label>
                        );
                      })}
                    </fieldset>
                    <div className="field">
                      <label htmlFor="rv-reason">{r('reasonLabel')}</label>
                      <textarea id="rv-reason" name="reason" required minLength={5} maxLength={1000} rows={3} />
                    </div>
                  </ActionForm>
                ) : null}
              </>
            ) : (
              <>
                <div role="status" className="rvw-help">
                  <StatusBadge tone={p.status === 'approved' ? 'green' : p.status === 'rejected' ? 'red' : 'neutral'} label={statusLabel} />
                  {p.decision_reason ? <p>{p.decision_reason}</p> : null}
                </div>
              </>
            )}
          </section>
        </aside>
      </div>
    </>
  );
}
