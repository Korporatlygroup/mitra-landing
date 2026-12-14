// Quality gate: fails only on NEW findings compared with the committed baselines. Not wired into CI yet.
//   node scripts/quality-gate.mjs            check
//   node scripts/quality-gate.mjs --update   rewrite the baselines (review the diff before committing it)
// Covers ESLint (errors and warnings), TypeScript (app and the test projects), Knip (quality-baseline.json) and jscpd
// (.jscpd-baseline.json). Fingerprints carry no line numbers, so moving code around does not fail the gate. Fails closed: a tool
// that cannot run or gives unreadable output is a failure.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const KNIP = 'knip@6.56.0';
const JSCPD = 'jscpd@5.4.3';
const BASELINE = 'quality-baseline.json';
const update = process.argv.includes('--update');

const rel = (p) => path.relative(process.cwd(), path.resolve(p)).replaceAll('\\', '/');

function run(command, args, shell = false) {
  const r = spawnSync(command, args, { encoding: 'utf8', shell, maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw r.error;
  return r;
}
const npx = (args) => run('npx', ['-y', ...args], process.platform === 'win32');
const count = (list) => list.reduce((m, k) => ((m[k] = (m[k] ?? 0) + 1), m), {});

function eslint() {
  const r = run(process.execPath, ['node_modules/eslint/bin/eslint.js', '.', '-f', 'json']);
  return count(JSON.parse(r.stdout).flatMap((f) => f.messages.map((m) => `${rel(f.filePath)} | ${m.ruleId} | ${m.message}`)));
}

function typescript() {
  const out = [];
  for (const project of ['tsconfig.json', 'tests/e2e/tsconfig.json', 'tests/integration/tsconfig.json', 'tests/live/tsconfig.json']) {
    const r = run(process.execPath, ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false', '-p', project]);
    const found = [...r.stdout.matchAll(/^(.+?)\(\d+,\d+\): error (TS\d+): (.*)$/gm)];
    if (r.status !== 0 && found.length === 0) throw new Error(`tsc -p ${project} failed: ${r.stdout}${r.stderr}`);
    out.push(...found.map((m) => `${project} | ${rel(m[1])} | ${m[2]} | ${m[3].trim()}`));
  }
  return count(out);
}

function knip() {
  // --no-gitignore: the analysis must not depend on ignore rules (an unanchored `reports/` once hid two tracked admin pages).
  const r = npx([KNIP, '--no-progress', '--no-gitignore', '--reporter', 'json']);
  const { issues } = JSON.parse(r.stdout);
  const out = [];
  for (const entry of issues) {
    for (const [kind, items] of Object.entries(entry)) {
      // cf-entry.mjs imports the OpenNext build output, which exists only after a build.
      if (!Array.isArray(items) || kind === 'unresolved') continue;
      for (const item of items.flat()) out.push(`${kind} | ${rel(entry.file)} | ${item.name ?? ''}`);
    }
  }
  return count(out);
}

const current = { eslint: eslint(), typescript: typescript(), knip: knip() };
let failed = false;

if (update) {
  const sorted = Object.fromEntries(Object.entries(current).map(([tool, v]) => [tool, Object.fromEntries(Object.entries(v).sort())]));
  writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`${BASELINE} written`);
} else {
  if (!existsSync(BASELINE)) throw new Error(`${BASELINE} is missing`);
  const base = JSON.parse(readFileSync(BASELINE, 'utf8'));
  for (const [tool, found] of Object.entries(current)) {
    const fresh = Object.entries(found).filter(([k, n]) => n > (base[tool]?.[k] ?? 0));
    const fixed = Object.entries(base[tool] ?? {}).filter(([k, n]) => (found[k] ?? 0) < n).length;
    console.log(`${tool}: ${fresh.length} new, ${fixed} fixed since the baseline`);
    for (const [k, n] of fresh) console.error(`  NEW ${k}${n > 1 ? ` (x${n})` : ''}`);
    if (fresh.length) failed = true;
  }
}

if (!update && !existsSync('.jscpd-baseline.json')) throw new Error('.jscpd-baseline.json is missing');
rmSync('reports/jscpd', { recursive: true, force: true });
const jscpd = npx([
  JSCPD, 'src', 'scripts', 'tests', '--config', '.jscpd.json', '--no-gitignore', '--baseline', '.jscpd-baseline.json', '--output', 'reports/jscpd',
  ...(update ? ['--update-baseline'] : ['--fail-on-new-clones', '--fail-on-empty']),
]);
if (jscpd.status !== 0) {
  failed = true;
  console.error(jscpd.stderr.slice(-2000));
}
if (!update) {
  const fresh = JSON.parse(readFileSync('reports/jscpd/jscpd-report.json', 'utf8')).duplicates.filter((d) => d.isNew);
  console.log(`jscpd: ${fresh.length} new clones`);
  const at = (x) => `${x.name.replaceAll('\\', '/')}:${x.start}-${x.end}`;
  for (const d of fresh) console.error(`  NEW clone ${at(d.firstFile)} <> ${at(d.secondFile)}`);
}
console.log(failed ? 'quality-gate: FAIL' : 'quality-gate: OK');
process.exit(failed ? 1 : 0);
