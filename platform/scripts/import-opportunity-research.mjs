/** Private, idempotent intake. Hosted use requires an explicit approved target. */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { unzipSync, strFromU8 } from 'fflate';

const release = 'opportunities_20261215';
const zipPath = process.env.OPPORTUNITY_PACKAGE_ZIP;
if (!zipPath) throw new Error('OPPORTUNITY_PACKAGE_ZIP must point to the private research ZIP');
const zip = unzipSync(new Uint8Array(readFileSync(zipPath)));
for (const line of strFromU8(zip.SHA256SUMS ?? new Uint8Array()).trim().split(/\r?\n/)) {
  const match = /^([a-f0-9]{64})  \.\/(.+)$/.exec(line);
  if (!match || !zip[match[2]] || createHash('sha256').update(zip[match[2]]).digest('hex') !== match[1]) {
    throw new Error(`Package integrity check failed: ${line.slice(0, 100)}`);
  }
}
const fromZip = name => {
  const file = zip[name];
  if (!file) throw new Error(`Package entry missing: ${name}`);
  return strFromU8(file);
};
const read = name => JSON.parse(fromZip(`${['government_programmes', 'eligibility_rules', 'government_announcements'].includes(name) ? '01_assistance' : '02_opportunities'}/${name}.json`));
const parseCsv = text => {
  const rows = []; let row = []; let value = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { value += '"'; i++; } else quoted = !quoted; }
    else if (c === ',' && !quoted) { row.push(value); value = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(value); if (row.some(Boolean)) rows.push(row); row = []; value = ''; }
    else value += c;
  }
  if (value || row.length) { row.push(value); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((cells, index) => {
    if (cells.length !== header.length) throw new Error(`Invalid assistance source CSV row ${index + 2}`);
    return Object.fromEntries(header.map((key, i) => [key, cells[i]]));
  });
};
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const datasets = [
  ['programme', 'government_programmes', 'programme_id'],
  ['event', 'events', 'record_id'],
  ['tender', 'tenders', 'record_id'],
  ['resource', 'resources', 'record_id'],
  ['announcement', 'government_announcements', 'announcement_id'],
  ['watchlist', 'watchlist', null],
];
const rows = datasets.flatMap(([kind, file, key]) => read(file).map((payload, index) => ({
  kind, id: key ? payload[key] : `watch-${String(index + 1).padStart(3, '0')}`, payload,
})));
const sources = [...read('sources'), ...parseCsv(fromZip('01_assistance/official_sources.csv').replace(/^\uFEFF/, '')).map(s => ({ ...s, source_id: `assist:${s.source_id}` }))];
const rules = read('eligibility_rules');
const actions = read('actions');
const expected = { programme: 136, event: 57, tender: 3, resource: 15, announcement: 18, watchlist: 20 };
const availability = new Set(['Active and accepting applications','Active with rolling applications','Upcoming and officially confirmed','Active but temporarily closed','Closed','Expired','Suspended','Announced but not operational','Unverified']);
const gates = new Set(['service_only','announcement_only','unavailable','hold','review_before_matching']);
const ruleTypes = new Set(['mandatory','conditional','exclusion','discretion','preference','missing']);
const operators = new Set(['review','eq','gte','lte','in','lt','gt']);
const parentKind = new Map(rows.filter(r => ['event', 'tender', 'resource'].includes(r.kind)).map(r => [r.id, r.kind]));
const ids = new Set();
const errors = [];
for (const [kind, values] of [['source',sources.map(s => s.source_id)],['rule',rules.map(r => r.rule_id)],['action',actions.map(a => a.action_id)]]) {
  if (new Set(values).size !== values.length || values.some(id => !id)) errors.push(`duplicate or blank ${kind} identity`);
}
for (const [kind, count] of Object.entries(expected)) if (rows.filter(r => r.kind === kind).length !== count) errors.push(`${kind} count differs from research manifest`);
if (rules.length !== 750 || actions.length !== 99 || sources.length !== 1195) errors.push('rule, action or source count differs from research manifest');
const safeUrl = input => {
  try { const u = new URL(input); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; }
  catch { return false; }
};
for (const row of rows) {
  const key = `${row.kind}:${row.id}`;
  if (!row.id || ids.has(key)) errors.push(`duplicate or blank ${key}`);
  ids.add(key);
  if (row.kind === 'event' && row.payload.start_date && row.payload.end_date && row.payload.start_date > row.payload.end_date) errors.push(`invalid event dates ${key}`);
  if (row.kind === 'programme' && (!row.payload.official_name || !row.payload.agency || !row.payload.official_programme_url)) errors.push(`incomplete programme ${key}`);
  if (row.kind === 'programme' && (!availability.has(row.payload.availability_status) || !gates.has(row.payload.matching_gate))) errors.push(`invalid programme status ${key}`);
  if (row.kind === 'event' && !['scheduled','venue_pending','hold'].includes(row.payload.calendar_state)) errors.push(`invalid event state ${key}`);
  if (row.kind === 'tender' && (!Number.isFinite(Date.parse(row.payload.closes_at)) || row.payload.briefing_required_at && !Number.isFinite(Date.parse(row.payload.briefing_required_at)))) errors.push(`invalid tender deadline ${key}`);
}
const sourceIds = new Set(read('sources').map(s => s.source_id));
for (const s of sources) if (!safeUrl(s.url)) errors.push(`unsafe source ${s.source_id}`);
for (const rule of rules) {
  if (!ids.has(`programme:${rule.programme_id}`)) errors.push(`orphan rule ${rule.rule_id}`);
  if (!operators.has(rule.operator) || !ruleTypes.has(rule.rule_type)) errors.push(`invalid rule type or operator ${rule.rule_id}`);
  if (rule.approved_for_import !== false) errors.push(`unexpected approved rule ${rule.rule_id}`);
}
for (const action of actions) {
  if (!parentKind.has(action.record_id)) errors.push(`orphan action ${action.action_id}`);
  const source = read('sources').find(s => s.source_id === action.source_id);
  if (!source || source.url !== action.url || !sourceIds.has(action.source_id) || !safeUrl(action.url)) errors.push(`unsafe action ${action.action_id}`);
  if (action.approved !== false) errors.push(`unexpected approved action ${action.action_id}`);
}
if (errors.length) throw new Error(`Intake failed (${errors.length}):\n${errors.slice(0, 30).join('\n')}`);
console.log(JSON.stringify({ validated: Object.fromEntries(datasets.map(([kind]) => [kind, rows.filter(r => r.kind === kind).length])), rules: rules.length, actions: actions.length, sources: sources.length }));
if (process.argv.includes('--validate')) process.exit(0);
const url = process.env.OPPORTUNITY_DATABASE_URL;
if (!url) throw new Error('OPPORTUNITY_DATABASE_URL is required; use --validate for offline checks');
const address = new URL(url);
if (!['localhost', '127.0.0.1', '::1'].includes(address.hostname)) {
  const ref = process.env.OPPORTUNITY_TARGET_REF;
  if (process.env.OPPORTUNITY_DEPLOY_APPROVED !== 'yes' || !ref || !/^[a-z0-9]{20}$/.test(ref) || !url.includes(ref))
    throw new Error('Hosted import requires approval and a matching OPPORTUNITY_TARGET_REF');
}
const { default: pg } = await import('pg');
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query('begin');
  await db.query('select pg_advisory_xact_lock(hashtext($1))', [release]);
  const digest = hash({ rows, rules, actions, sources });
  const prior = await db.query('select source_sha256 from public.opportunity_releases where id=$1', [release]);
  if (prior.rows.length && prior.rows[0].source_sha256 !== digest) throw new Error('Release contents changed; create a new release ID and review diff');
  await db.query('insert into public.opportunity_releases(id,source_sha256,record_count) values($1,$2,$3) on conflict do nothing', [release, digest, rows.length]);
  const counts = { records: 0, rules: 0, actions: 0, sources: 0 };
  for (const row of rows) {
    const result = await db.query(`insert into public.opportunity_research(release_id,kind,external_id,payload,payload_sha256,reason)
      values($1,$2,$3,$4,$5,$6) on conflict do nothing`, [release, row.kind, row.id, row.payload, hash(row.payload),
      row.kind === 'watchlist' ? 'Research lead only; not an opportunity for publication' : 'Awaiting independent official-source and publication review']);
    counts.records += result.rowCount;
  }
  for (const source of sources) {
    const result = await db.query(`insert into public.opportunity_sources(release_id,source_id,payload) values($1,$2,$3) on conflict do nothing`, [release, source.source_id, source]);
    counts.sources += result.rowCount;
  }
  for (const rule of rules) {
    const result = await db.query(`insert into public.opportunity_rules(release_id,rule_id,programme_id,payload) values($1,$2,$3,$4) on conflict do nothing`, [release, rule.rule_id, rule.programme_id, rule]);
    counts.rules += result.rowCount;
  }
  for (const action of actions) {
    const result = await db.query(`insert into public.opportunity_actions(release_id,action_id,record_id,parent_kind,payload) values($1,$2,$3,$4,$5) on conflict do nothing`, [release, action.action_id, action.record_id, parentKind.get(action.record_id), action]);
    counts.actions += result.rowCount;
  }
  const existing = await db.query('select name from public.gov_programmes where name is not null');
  const knownNames = new Set(existing.rows.map(r => r.name.trim().toLocaleLowerCase('en')));
  const possibleNameOverlaps = rows.filter(r => r.kind === 'programme' && knownNames.has(r.payload.official_name.trim().toLocaleLowerCase('en'))).map(r => r.id);
  await db.query('commit');
  console.log(JSON.stringify({ inserted: counts, awaitingVerification: rows.length, published: 0, possibleNameOverlaps }));
} catch (error) {
  await db.query('rollback');
  throw error;
} finally {
  await db.end();
}
