'use server';

import { requireGovAdmin } from '@/server/gov-admin-context';
import { researchProgrammeCandidate } from '@/lib/opportunity-programme-candidate';

export type BatchResult = { staged: string[]; exceptions: { id: string; reason: string }[] };
type Research = { external_id: string; disposition: string; reason: string | null; payload: Record<string, unknown> };
type Source = { id: string; allowed_hosts: string[]; source_type: string; gov_agencies: { name: string } | { name: string }[] | null };
type Programme = { id: string; name: string | null; external_key: string; publication_state: string; source_id: string };
type Rule = { programme_id: string; rule_id: string; payload: { rule_type?: string; explanation?: string; verification_status?: string }; approved: boolean; approved_rule: Record<string, unknown> | null };

const normal = (value: string) => value.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');

export async function stageVerifiedProgrammeBatch(_previous: BatchResult, form: FormData): Promise<BatchResult> {
  const result: BatchResult = { staged: [], exceptions: [] };
  const locale = String(form.get('locale') ?? 'en');
  if (!['en', 'ms', 'ta'].includes(locale)) throw new Error('Invalid locale');
  const ctx = await requireGovAdmin(locale, '/admin/business-help/research');
  if (!ctx.canReview) throw new Error('Not permitted');
  const release = String(form.get('release') ?? '');
  if (!release || release.length > 120) throw new Error('Invalid release');
  let ids: unknown;
  try { ids = JSON.parse(String(form.get('ids') ?? '')); } catch { throw new Error('Invalid selection'); }
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > 200 || ids.some(x => typeof x !== 'string' || !x || x.length > 160) || new Set(ids).size !== ids.length)
    throw new Error('Invalid selection');

  const db = ctx.session.supabase;
  const [researchResponse, sourceResponse, programmeResponse, ruleResponse, proposalResponse] = await Promise.all([
    db.from('opportunity_research').select('external_id,disposition,reason,payload').eq('release_id', release).eq('kind', 'programme').in('external_id', ids),
    db.from('gov_sources').select('id,allowed_hosts,source_type,gov_agencies(name)').eq('source_type', 'manual'),
    db.from('gov_programmes').select('id,name,external_key,publication_state,source_id', { count: 'exact' }).limit(1000),
    db.from('opportunity_rules').select('programme_id,rule_id,payload,approved,approved_rule').eq('release_id', release).in('programme_id', ids),
    db.from('gov_change_proposals').select('candidate', { count: 'exact' }).in('status', ['pending', 'needs_info']).limit(1000),
  ]);
  if (researchResponse.error || sourceResponse.error || programmeResponse.error || ruleResponse.error || proposalResponse.error) throw new Error('Unable to load review data');
  if ((programmeResponse.count ?? 0) > 1000 || (proposalResponse.count ?? 0) > 1000) throw new Error('Catalogue reconciliation needs pagination before this batch can run');
  const records = new Map(((researchResponse.data ?? []) as Research[]).map(r => [r.external_id, r]));
  const sources = (sourceResponse.data ?? []) as Source[];
  const rules = (ruleResponse.data ?? []) as Rule[];
  const programmes = (programmeResponse.data ?? []) as Programme[];
  const existingNames = new Set(programmes.filter(p => p.name).map(p => normal(p.name!)));
  for (const proposal of (proposalResponse.data ?? []) as { candidate: { name?: string } }[]) if (proposal.candidate?.name) existingNames.add(normal(proposal.candidate.name));
  for (const id of ids as string[]) {
    const record = records.get(id);
    if (!record || record.disposition !== 'verified' || !record.reason || !record.reason.trim()) {
      result.exceptions.push({ id, reason: 'Record requires verified evidence' }); continue;
    }
    const name = record.payload.official_name;
    const rawUrl = record.payload.official_programme_url;
    if (typeof name !== 'string' || name.trim().length < 3 || name.length > 200 || typeof rawUrl !== 'string') {
      result.exceptions.push({ id, reason: 'Missing programme name or official URL' }); continue;
    }
    let host: string;
    try { const url = new URL(rawUrl); if (url.protocol !== 'https:' || url.username || url.password) throw Error(); host = url.hostname.toLowerCase(); }
    catch { result.exceptions.push({ id, reason: 'Invalid official URL' }); continue; }
    const ownHidden = programmes.find(p => p.external_key === `research-${id}` && p.publication_state === 'hidden');
    if (existingNames.has(normal(name)) && (!ownHidden || normal(ownHidden.name ?? '') !== normal(name))) {
      result.exceptions.push({ id, reason: 'Possible existing or pending programme; reconcile its cycle and version' }); continue;
    }
    const agency = record.payload.agency;
    if (typeof agency !== 'string' || agency.trim().length < 2 || agency.length > 200) {
      result.exceptions.push({ id, reason: 'Agency identity needs reconciliation' }); continue;
    }
    const matchingSources = sources.filter(s => {
      const linked = Array.isArray(s.gov_agencies) ? s.gov_agencies[0] : s.gov_agencies;
      return s.allowed_hosts.includes(host) && linked && normal(linked.name) === normal(agency)
        && (!ownHidden || s.id === ownHidden.source_id);
    });
    if (matchingSources.length !== 1) { result.exceptions.push({ id, reason: 'Register or reconcile a unique manual source for this agency and official host' }); continue; }
    const programmeRules = rules.filter(x => x.programme_id === id);
    const candidate = researchProgrammeCandidate(record.payload, programmeRules);
    if (!candidate) { result.exceptions.push({ id, reason: 'Programme is missing its official name, URL or required details' }); continue; }
    candidate.rules = programmeRules.filter(x => x.approved && x.approved_rule).map(x => x.approved_rule);
    const { error } = await db.rpc('gov_propose_manual', {
      p_source: matchingSources[0].id, p_programme: ownHidden?.id ?? null, p_candidate: candidate,
      p_reason: `Research ${release}/${id}: ${record.reason}`.slice(0, 1000),
    });
    if (error) { result.exceptions.push({ id, reason: error.code === '23505' ? 'Proposal already exists' : error.message }); continue; }
    result.staged.push(id);
    existingNames.add(normal(name));
  }
  return result;
}
