// Lists user-visible strings in content/site.json (en base) and alt text in content/media.json that a locale (ms, ta, zh-Hans) leaves
// missing or identical to English. Proper nouns / brand names are allowed through tools/i18n_allowlist.json.
//   node tools/i18n_diff.mjs [locale...]           list findings
//   node tools/i18n_diff.mjs --check [locale...]   same, exit code 1 when anything is found (runs before every build)
import fs from 'node:fs';
const root = new URL('../', import.meta.url);
const read = (p) => JSON.parse(fs.readFileSync(new URL(p, root), 'utf8'));
export const base = read('content/site.json');
const SKIP_KEYS = /(^|\.)(href|path|src|file|poster|id|media|icon|key|slug|url|origin|lang|locale|image|logo|pdf|kind|type|variant|_.*|verify|consent|status|ratio|tone|rel|art|svg|class|anchor|film|parts|images|video|style|layout|tags|phase)$/;
// 'group' (e.g. faq/nav group ids) is skipped only when the value is a bare identifier; a visible label such as certifier.group is checked.
const isGroupId = (leaf, v) => leaf === 'group' && /^[a-z]+$/.test(v);
const allow = read('tools/i18n_allowlist.json');
const allowSet = new Set(allow.exact);
const allowRe = allow.patterns.map((p) => new RegExp(p));
const isIdent = (s) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && /[-0-9]/.test(s);
const isLexical = (s) => isIdent(s) ? false : /[A-Za-z]{3,}/.test(s.replace(/https?:\/\/\S+/g, ''));
export function allowed(s) { const t = s.trim(); return !isLexical(t) || allowSet.has(t) || allowRe.some((r) => r.test(t)); }
export function walk(o, path = '', out = []) {
  if (typeof o === 'string') { out.push([path, o]); return out; }
  if (Array.isArray(o)) o.forEach((v, i) => walk(v, `${path}[${i}]`, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) walk(v, path ? `${path}.${k}` : k, out);
  return out;
}
const get = (o, p) => p.replace(/\[(\d+)\]/g, '.$1').split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
export function diff(locale) {
  const ov = read(`content/i18n/${locale}.json`);
  const res = [];
  for (const [p, en] of walk(base)) {
    const leaf = p.replace(/\[\d+\]/g, '').split('.').pop();
    if (SKIP_KEYS.test(leaf) || p.startsWith('_') || isGroupId(leaf, en)) continue;
    if (/^(https?:|\/|#|mailto:|tel:)/.test(en) || allowed(en)) continue;
    const v = get(ov, p);
    if (v === undefined) res.push([p, 'missing', en]);
    else if (v === en) res.push([p, 'same', en]);
  }
  const alts = fs.existsSync(new URL(`content/i18n/media.${locale}.json`, root)) ? read(`content/i18n/media.${locale}.json`) : {};
  for (const m of read('content/media.json').items) {
    if (!m.alt || allowed(m.alt)) continue;
    const v = alts[m.id];
    if (v === undefined) res.push([`media:${m.id}.alt`, 'missing', m.alt]);
    else if (v === m.alt) res.push([`media:${m.id}.alt`, 'same', m.alt]);
  }
  return res;
}
if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('i18n_diff.mjs')) {
  const locales = process.argv.slice(2).filter((a) => !a.startsWith('-'));
  let total = 0;
  for (const l of locales.length ? locales : ['ms', 'ta', 'zh-Hans']) {
    const r = diff(l);
    total += r.length;
    console.log(`## ${l}: ${r.length}`);
    if (process.argv.includes('--json')) console.log(JSON.stringify(r.map(([p,,en])=>[p,en]),null,1)); else for (const [p, k, en] of r) console.log(`${k}\t${p}\t${en.slice(0, 90)}`);
  }
  if (process.argv.includes('--check') && total > 0) { console.error(`i18n check failed: ${total} English or missing string(s) in non-English locales. Translate them, or add proper nouns to tools/i18n_allowlist.json.`); process.exit(1); }
}
