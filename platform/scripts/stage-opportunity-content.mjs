/** Stage the imported private research in the existing Navigator and News workflows. */
import pg from 'pg';
import { createHash } from 'node:crypto';

const url = process.env.OPPORTUNITY_DATABASE_URL;
if (!url) throw new Error('OPPORTUNITY_DATABASE_URL is required');
const target = new URL(url);
if (!['127.0.0.1', 'localhost'].includes(target.hostname)) {
  const ref = process.env.OPPORTUNITY_TARGET_REF;
  if (process.env.OPPORTUNITY_DEPLOY_APPROVED !== 'yes' || !ref || !/^[a-z0-9]{20}$/.test(ref) || !url.includes(ref))
    throw new Error('Hosted staging requires approval and a matching OPPORTUNITY_TARGET_REF');
}
const release = process.env.OPPORTUNITY_RELEASE_ID ?? 'opportunities_20261215';
const db = new pg.Client({ connectionString: url });
const digest = text => createHash('sha256').update(text).digest('hex');
const normal = text => String(text ?? '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en');
const safe = text => { try { const u = new URL(text); return u.protocol === 'https:' && !u.username && !u.password ? u : null; } catch { return null; } };
const date = text => typeof text === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
const money = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 999999999999 ? String(n) : null;
const funding = value => {
  const v = String(value ?? '').toLowerCase();
  if (['grant', 'grants'].includes(v)) return 'grant';
  if (v === 'training') return 'training';
  if (/loan|financ|credit|working capital/.test(v)) return 'financing';
  return 'other';
};
const category = values => {
  const a = Array.isArray(values) ? values : [];
  if (a.includes('Grants')) return 'grants_funding';
  if (a.includes('Business training')) return 'training';
  if (a.includes('Digitalisation')) return 'digital';
  if (a.some(x => /loan|financ/i.test(x))) return 'business_financing';
  return 'other';
};
const status = p => {
  const s = String(p.availability_status ?? '');
  if (['Closed', 'Expired', 'Suspended', 'Active but temporarily closed'].includes(s) || (date(p.closes_on) && p.closes_on < new Date().toISOString().slice(0, 10))) return 'closed';
  if (s === 'Upcoming and officially confirmed') return 'upcoming';
  if (s.startsWith('Active')) return 'open';
  return 'unknown';
};
const candidateFor = (p, rules) => {
  const official = safe(p.official_programme_url);
  if (!official || !p.official_name || !p.agency) return null;
  const groups = new Map();
  for (const r of rules) {
    const text = String(r.explanation ?? '').trim();
    if (!text) continue;
    const kind = String(r.rule_type ?? 'other');
    groups.set(kind, [...(groups.get(kind) ?? []), text]);
  }
  const terms = [...groups].slice(0, 15).map(([kind, lines]) => ({ label: `Research summary — ${kind}; confirm with agency`, text: lines.join(' • ') }));
  const c = { name: String(p.official_name).slice(0, 200), description: String(p.description ?? '').slice(0, 4000),
    info_url: official.href, category: category(p.categories), funding_type: funding(p.programme_type),
    application_status: status(p), terms, rules: [],
    review_notes: [`Research availability: ${String(p.availability_status ?? 'Unknown')}`] };
  if (money(p.minimum_amount) !== null) c.amount_min = money(p.minimum_amount);
  if (money(p.maximum_amount) !== null) c.amount_max = money(p.maximum_amount);
  if (c.amount_min || c.amount_max) c.currency = 'MYR';
  if (date(p.opens_on)) c.opens_on = p.opens_on;
  if (date(p.closes_on)) c.closes_on = p.closes_on;
  const action = safe(p.application_url);
  if (c.application_status === 'open' && action && !p.unresolved_information) c.application_url = action.href;
  return c;
};
const summary = { programmes_staged: 0, programmes_existing: 0, programmes_invalid: [], news_drafts_staged: 0, news_existing: 0 };
try {
  await db.connect();
  const records = (await db.query(`select kind,external_id,payload from public.opportunity_research where release_id=$1 and kind in ('programme','announcement') order by kind,external_id`, [release])).rows;
  const rules = (await db.query('select programme_id,payload from public.opportunity_rules where release_id=$1', [release])).rows;
  const byProgramme = new Map();
  for (const r of rules) byProgramme.set(r.programme_id, [...(byProgramme.get(r.programme_id) ?? []), r.payload]);
  const existing = (await db.query('select name from public.gov_programmes where name is not null')).rows;
  const names = new Set(existing.map(r => normal(r.name)));
  for (const row of records) {
    if (row.kind === 'announcement') {
      const p = row.payload;
      const source = safe(p.official_url);
      if (!source || !p.title || !p.summary) continue;
      const found = await db.query('select id from public.news_posts where source_url=$1 and title=$2 limit 1', [p.official_url, p.title]);
      if (found.rowCount) { summary.news_existing++; continue; }
      const tags = Array.isArray(p.categories) ? p.categories.map(String) : [];
      const newsCategory = tags.some(x => /grant|financ|loan/i.test(x)) ? 'grants'
        : tags.some(x => /training|course|skill/i.test(x)) ? 'training' : 'community';
      const body = [String(p.summary),
        tags.length ? `Relevant topics: ${tags.join(', ')}.` : null,
        p.programme_id ? `Related research programme: ${p.programme_id}.` : null,
        'Check the official announcement for the current terms and any application instructions.',
        `Official source: ${p.official_url}`].filter(Boolean).join('\n\n');
      await db.query(`insert into public.news_posts(title,summary,body,category,language,status,source_url,publisher,source_published_on,retrieved_on,consent_confirmed)
        values($1,$2,$3,$4,'en','draft',$5,$6,$7,current_date,false)`, [String(p.title).slice(0,160), String(p.summary).slice(0,400),
        body, newsCategory, p.official_url, p.publisher ?? null, date(p.publication_date)]);
      summary.news_drafts_staged++;
      continue;
    }
    const p = row.payload;
    const c = candidateFor(p, byProgramme.get(row.external_id) ?? []);
    if (!c) { summary.programmes_invalid.push(row.external_id); continue; }
    const host = new URL(c.info_url).hostname.toLowerCase();
    const key = `research-${row.external_id}`.slice(0, 200);
    const old = await db.query('select id from public.gov_programmes where external_key=$1 limit 1', [key]);
    if (old.rowCount) { summary.programmes_existing++; continue; }
    if (names.has(normal(c.name))) { summary.programmes_existing++; continue; }
    await db.query('begin');
    try {
      const agencyName = String(p.agency).slice(0,200);
      let agency = (await db.query('select id from public.gov_agencies where lower(name)=lower($1) limit 1', [agencyName])).rows[0];
      if (!agency) {
        const code = `R${digest(agencyName).slice(0,20).toUpperCase()}`;
        agency = (await db.query('insert into public.gov_agencies(code,name,domain) values($1,$2,$3) returning id', [code,agencyName,host])).rows[0];
      }
      const hosts = [...new Set([host, ...(c.application_url ? [new URL(c.application_url).hostname.toLowerCase()] : [])])];
      const sourceName = `Research package ${digest(`${agencyName}:${host}`).slice(0,12)}`;
      let source = (await db.query('select id from public.gov_sources where agency_id=$1 and name=$2', [agency.id,sourceName])).rows[0];
      if (!source) source = (await db.query(`insert into public.gov_sources(agency_id,name,source_type,adapter,allowed_hosts,approved_urls,allowed_method,enabled)
        values($1,$2,'manual','manual',$3,$4,'manual_entry',false) returning id`, [agency.id,sourceName,hosts,[c.info_url]])).rows[0];
      const problem = (await db.query('select private.gov_candidate_problem($1::jsonb) as problem', [JSON.stringify(c)])).rows[0].problem;
      if (problem) throw new Error(`candidate ${row.external_id}: ${problem}`);
      const slug = `${String(p.official_name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0,95)}-${digest(key).slice(0,8)}`;
      await db.query(`insert into public.gov_programmes(source_id,agency_id,external_key,slug,name,funding_type,application_status,publication_state,verification_status)
        values($1,$2,$3,$4,$5,$6,$7,'hidden','pending_review')`,
        [source.id,agency.id,key,slug,c.name,c.funding_type,c.application_status]);
      await db.query('commit');
      names.add(normal(c.name));
      summary.programmes_staged++;
    } catch (e) { await db.query('rollback'); summary.programmes_invalid.push(`${row.external_id}: ${e.message}`); }
  }
  console.log(JSON.stringify(summary));
  if (summary.programmes_invalid.length) process.exitCode = 1;
} finally { await db.end(); }
