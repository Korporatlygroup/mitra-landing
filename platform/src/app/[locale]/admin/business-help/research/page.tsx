import { notFound } from 'next/navigation';
import { requireGovAdmin } from '@/server/gov-admin-context';
import PageHeader from '@/components/shared/PageHeader';
import { safeHttpsUrl } from '@/lib/gov-ui';
import { approveResearchAction, approveResearchRule, decideResearchRule, reviewResearch } from './actions';
import BatchProgrammeForm from './BatchProgrammeForm';
import BatchDecisionForm from './BatchDecisionForm';
import BatchNewsForm from './BatchNewsForm';
import BatchProposalForm from './BatchProposalForm';
import BatchActionForm from './BatchActionForm';

type RecordRow = { release_id: string; kind: string; external_id: string; disposition: string; reason: string | null; payload: Record<string, unknown>; reviewed_at: string | null };
type ActionRow = { release_id: string; action_id: string; record_id: string; approved: boolean; payload: { label?: string; role?: string; url?: string; note?: string } };
type SourceRow = { release_id: string; source_id: string; payload: { url?: string; title?: string; checked_on?: string; access?: string } };
const kinds = ['programme','event','tender','resource','announcement','watchlist'];
export default async function ResearchQueue({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ kind?: string; state?: string; page?: string; actionPage?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canView) notFound();
  const kind = kinds.includes(sp.kind ?? '') ? sp.kind : undefined;
  const state = ['awaiting_verification','verified','published','duplicate','rejected','expired'].includes(sp.state ?? '') ? sp.state! : 'awaiting_verification';
  const page = Math.min(100, Math.max(0, Number.parseInt(sp.page ?? '0', 10) || 0));
  const actionPage = Math.min(100, Math.max(0, Number.parseInt(sp.actionPage ?? '0', 10) || 0));
  let query = ctx.session.supabase.from('opportunity_research').select('release_id,kind,external_id,disposition,reason,payload,reviewed_at').eq('disposition', state).order('kind').order('external_id').range(page * 200, page * 200 + 199);
  if (kind) query = query.eq('kind', kind);
  const { data, error } = await query;
  const rows = (data ?? []) as RecordRow[];
  const programmeIds = rows.filter(r => r.kind === 'programme').map(r => r.external_id);
  const ruleResult = programmeIds.length ? await ctx.session.supabase.from('opportunity_rules')
    .select('release_id,programme_id,rule_id,payload,approved,review_reason,proposed_rule')
    .in('release_id', [...new Set(rows.map(r => r.release_id))]).in('programme_id', programmeIds) : null;
  const rules = (ruleResult?.data ?? []) as { release_id: string; programme_id: string; rule_id: string; payload: Record<string, unknown>; approved: boolean; review_reason: string | null; proposed_rule: Record<string, unknown> | null }[];
  const sourceIds = [...new Set(rows.flatMap(r => Array.isArray(r.payload.source_ids) ? r.payload.source_ids.filter((id): id is string => typeof id === 'string') : []))];
  const sourceResult = sourceIds.length ? await ctx.session.supabase.from('opportunity_sources').select('release_id,source_id,payload').in('release_id', [...new Set(rows.map(r => r.release_id))]).in('source_id', sourceIds) : null;
  const sources = new Map(((sourceResult?.data ?? []) as SourceRow[]).map(s => [`${s.release_id}:${s.source_id}`, s.payload]));
  const actionQuery = ctx.canPublish && state === 'published'
    ? await ctx.session.supabase.from('opportunity_actions').select('release_id,action_id,record_id,approved,payload').eq('approved', false).order('action_id').range(actionPage * 200, actionPage * 200 + 199)
    : null;
  const actionRows = (actionQuery?.data ?? []) as ActionRow[];
  const proposalQuery = ctx.canPublish ? await ctx.session.supabase.from('gov_change_proposals')
    .select('id,candidate').eq('status', 'pending').like('external_key', 'research-%').order('created_at').limit(200) : null;
  const proposalRows = ((proposalQuery?.data ?? []) as { id: string; candidate: { name?: string } }[])
    .map(p => ({ id: p.id, name: p.candidate.name ?? p.id }));
  return <>
    <PageHeader title="Research review queue" sub="Private evidence and publication decisions" />
    {ctx.canPublish && <BatchProposalForm locale={locale} proposals={proposalRows}/>}
    <form method="get" className="acard" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
      <label>Category<select name="kind" defaultValue={kind ?? ''}><option value="">All</option>{kinds.map(k => <option key={k}>{k}</option>)}</select></label>
      <label>Status<select name="state" defaultValue={state}>{['awaiting_verification','verified','published','duplicate','rejected','expired'].map(s => <option key={s}>{s}</option>)}</select></label>
      <button type="submit" className="btn btn-secondary">Filter</button>
    </form>
    {error && <p role="alert">Unable to load review queue: {error.message}</p>}
    <p>Showing records {page * 200 + 1}–{page * 200 + rows.length}. Review the official source and current dates before publication.</p>
    {[...new Set(rows.map(r => `${r.release_id}\u0000${r.kind}`))].map(key => {
      const [release = '', rowKind = ''] = key.split('\u0000');
      return <BatchDecisionForm key={key} locale={locale} release={release} kind={rowKind} state={state}
        canReview={ctx.canReview} canPublish={ctx.canPublish}
        records={rows.filter(r => r.release_id === release && r.kind === rowKind).map(r => ({ id: r.external_id, title: String(r.payload.official_name ?? r.payload.title ?? r.external_id) }))}/>;
    })}
    {state === 'verified' && ctx.canReview && [...new Set(rows.filter(r => r.kind === 'programme').map(r => r.release_id))].map(release =>
      <BatchProgrammeForm key={release} locale={locale} release={release} ids={rows.filter(r => r.kind === 'programme' && r.release_id === release).map(r => r.external_id)} />)}
    {state === 'verified' && ctx.canReview && [...new Set(rows.filter(r => r.kind === 'announcement').map(r => r.release_id))].map(release =>
      <BatchNewsForm key={release} locale={locale} release={release} ids={rows.filter(r => r.kind === 'announcement' && r.release_id === release).map(r => r.external_id)} />)}
    <ul style={{ listStyle: 'none', padding: 0 }}>{rows.map(r => <li key={`${r.release_id}:${r.kind}:${r.external_id}`} className="acard" style={{ marginBlock: 14 }}>
      <p>{r.kind} · {r.external_id} · {r.disposition}</p>
      <h2>{String(r.payload.official_name ?? r.payload.title ?? r.external_id)}</h2>
      <p>{String(r.payload.agency ?? r.payload.issuer ?? r.payload.provider ?? '')}</p>
      <p>{String(r.payload.description ?? r.payload.business_use ?? r.payload.summary ?? '')}</p>
      {typeof (r.payload.official_programme_url ?? r.payload.official_url) === 'string' && safeHttpsUrl(String(r.payload.official_programme_url ?? r.payload.official_url)) &&
        <p><a href={safeHttpsUrl(String(r.payload.official_programme_url ?? r.payload.official_url))!} target="_blank" rel="noopener noreferrer">Official source · {new URL(String(r.payload.official_programme_url ?? r.payload.official_url)).hostname}</a></p>}
      <details><summary>Research details and evidence</summary><pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(r.payload, null, 2)}</pre></details>
      {Array.isArray(r.payload.source_ids) && <ul>{r.payload.source_ids.filter((id): id is string => typeof id === 'string').map(id => {
        const source = sources.get(`${r.release_id}:${id}`); const href = source ? safeHttpsUrl(source.url) : null;
        return <li key={id}>{href ? <a href={href} target="_blank" rel="noopener noreferrer">{source?.title ?? id} · {new URL(href).hostname}</a> : id} {source?.checked_on && `· checked ${source.checked_on}`} {source?.access && `· ${source.access}`}</li>;
      })}</ul>}
      {r.reason && <p>Decision: {r.reason}</p>}
      {r.kind === 'programme' && <details><summary>Eligibility evidence ({rules.filter(x => x.release_id === r.release_id && x.programme_id === r.external_id).length} rules)</summary>
        <p>Research rules are not used for matching until source quotes, input mapping and approval are checked individually.</p>
        <ul>{rules.filter(x => x.release_id === r.release_id && x.programme_id === r.external_id).map(x => <li key={x.rule_id}>
          <strong>{x.rule_id}</strong> · {String(x.payload.profile_field ?? '')} {String(x.payload.operator ?? '')} {String(x.payload.value ?? '')}
          {' · '}{x.approved ? 'approved' : 'not approved'}{x.review_reason && ` · ${x.review_reason}`}
          {typeof x.payload.source_section === 'string' && <> · Source section: {x.payload.source_section}</>}
          {typeof x.payload.evidence_url === 'string' && safeHttpsUrl(x.payload.evidence_url) && <> · <a href={safeHttpsUrl(x.payload.evidence_url)!} target="_blank" rel="noopener noreferrer">Evidence</a></>}
          {r.disposition === 'verified' && ctx.canReview && !x.approved && !x.proposed_rule && x.payload.verification_status === 'Official source cited'
            && x.payload.rule_type === 'mandatory' && typeof x.payload.inok_candidate_field === 'string' && ['eq','in','gte','lte'].includes(String(x.payload.operator)) &&
            <form action={approveResearchRule} style={{ display: 'grid', gap: 8, maxWidth: 600, marginBlock: 8 }}>
              <input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={r.release_id}/><input type="hidden" name="ruleId" value={x.rule_id}/>
              <input type="hidden" name="field" value={x.payload.inok_candidate_field}/><input type="hidden" name="op" value={String(x.payload.operator)}/>
              <label>Matcher value (JSON)<input name="value" required defaultValue={JSON.stringify(x.payload.value)}/></label>
              <label>Exact quotation from official source<input name="quote" required minLength={8} maxLength={600}/></label>
              <label>Review reason and source section<input name="reason" required minLength={8} maxLength={1000}/></label>
              <button className="btn btn-secondary" type="submit">Propose rule for independent check</button>
            </form>}
          {r.disposition === 'verified' && ctx.canPublish && x.proposed_rule && !x.approved &&
            <form action={decideResearchRule} style={{ display: 'grid', gap: 8, maxWidth: 600, marginBlock: 8 }}>
              <input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={r.release_id}/><input type="hidden" name="ruleId" value={x.rule_id}/>
              <p>Proposed official quotation: {String(x.proposed_rule.quote ?? '')}</p>
              <p>Matcher: {String(x.proposed_rule.field ?? '')} {String(x.proposed_rule.op ?? '')} {JSON.stringify(x.proposed_rule.value)}</p>
              <label>Decision<select name="decision"><option value="approve">Approve after independent source check</option><option value="reject">Reject rule</option></select></label>
              <label>Source section and decision reason<input name="reason" required minLength={8} maxLength={1000}/></label>
              <button className="btn btn-secondary" type="submit">Record independent decision</button>
            </form>}
        </li>)}</ul>
      </details>}
      {r.kind === 'programme' && r.disposition === 'verified' && ctx.canReview && <p><a href={`/${locale}/admin/business-help/programmes/new?researchRelease=${encodeURIComponent(r.release_id)}&researchId=${encodeURIComponent(r.external_id)}`}>Prepare Navigator proposal</a></p>}
      {(ctx.canReview || ctx.canPublish && r.disposition === 'verified') && <form action={reviewResearch} style={{ display: 'grid', gap: 10, maxWidth: 600 }}>
        <input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={r.release_id}/>
        <input type="hidden" name="kind" value={r.kind}/><input type="hidden" name="id" value={r.external_id}/>
        <label>Decision<select name="disposition" defaultValue={ctx.canReview ? 'awaiting_verification' : 'published'}>{ctx.canReview && <><option value="awaiting_verification">Awaiting verification</option><option value="verified">Evidence verified</option></>}{r.disposition === 'verified' && ctx.canPublish && r.kind !== 'programme' && r.kind !== 'watchlist' && <option value="published">Publish after second review</option>}{ctx.canReview && <><option value="duplicate">Duplicate</option><option value="rejected">Reject</option><option value="expired">Expired</option></>}</select></label>
        <label>Reason and official evidence checked<input name="reason" required minLength={8} maxLength={1000}/></label>
        <label>Review valid through (Malaysia date; required to publish)<input type="date" name="reviewUntil"/></label>
        <button className="btn btn-primary" type="submit">Record decision</button>
      </form>}
    </li>)}</ul>
    <nav aria-label="Review pages" style={{ display: 'flex', gap: 16 }}>
      {page > 0 && <a href={`?state=${state}&kind=${kind ?? ''}&page=${page - 1}`}>Previous records</a>}
      {rows.length === 200 && <a href={`?state=${state}&kind=${kind ?? ''}&page=${page + 1}`}>Next records</a>}
    </nav>
    {actionRows.length > 0 && <section><BatchActionForm locale={locale} actions={actionRows.map(a => ({ release: a.release_id, id: a.action_id, label: a.payload.label ?? a.action_id, url: safeHttpsUrl(a.payload.url) ?? '' }))}/><h2>External action review</h2><p>Open the official destination independently; check year, role, deadline and redirects before approving a link.</p>
      <ul style={{ listStyle: 'none', padding: 0 }}>{actionRows.map(a => <li key={a.action_id} className="acard" style={{ marginBlock: 12 }}>
        <h3>{a.payload.label ?? a.action_id}</h3><p>{a.record_id} · {a.payload.role}</p><p>{a.payload.url}</p>
        <form action={approveResearchAction} style={{ display: 'grid', gap: 10, maxWidth: 600 }}>
          <input type="hidden" name="locale" value={locale}/><input type="hidden" name="release" value={a.release_id}/><input type="hidden" name="action" value={a.action_id}/>
          <label>Evidence and destination checked<input name="reason" minLength={8} maxLength={1000} required/></label>
          <label>Review valid through<input name="reviewUntil" type="date" required/></label>
          <button className="btn btn-primary" type="submit">Approve action link</button>
        </form>
      </li>)}</ul></section>}
    {actionRows.length === 200 && <a href={`?state=published&actionPage=${actionPage + 1}`}>Next action links</a>}
  </>;
}
