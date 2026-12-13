import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/** The researched records are only ever queued for review; this checks they will be accepted by the database as written. */
const sql = fs.readFileSync(path.resolve(__dirname, '../../supabase/imports/20261214_assistance_research.sql'), 'utf8');
const data = JSON.parse(sql.split('$json$')[1]!) as {
  agencies: { code: string; hosts: string[] }[];
  programmes: { agency: string; key: string; candidate: Record<string, unknown> & { name: string; info_url: string; description: string } }[];
  news: { title: string; summary: string; body: string; category: string; source_url: string; publisher: string }[];
};
const RULE_FIELDS = ['state', 'registration', 'years_operating_min', 'annual_turnover_max', 'citizenship', 'community', 'age_min', 'age_max', 'note'];

describe('research import', () => {
  it('queues and drafts only: nothing is published or verified', () => {
    const code = sql.replace(/\$json\$[\s\S]*\$json\$/, '');
    expect(code).toContain('gov_submit_candidate');
    expect(code).toContain("'draft'");
    expect(code).not.toMatch(/gov_decide_proposal|'published'|'verified'|publication_state|update public\./);
    for (const p of data.programmes) expect(p.candidate.application_status, p.key).not.toBe('open');
  });

  it('has candidates the database accepts, on approved official hosts, with a check date', () => {
    expect(data.agencies.every((a) => a.hosts.length >= 1 && a.hosts.length <= 5)).toBe(true);
    expect(new Set(data.programmes.map((p) => p.key)).size).toBe(data.programmes.length);
    for (const { agency, key, candidate: c } of data.programmes) {
      const hosts = data.agencies.find((a) => a.code === agency)?.hosts ?? [];
      for (const url of [c.info_url, c.application_url].filter(Boolean) as string[]) {
        expect(url, key).toMatch(/^https:\/\//);
        expect(hosts, key).toContain(new URL(url).host);
      }
      expect(c.name.length, key).toBeLessThanOrEqual(200);
      expect(c.description.length, key).toBeLessThanOrEqual(4000);
      expect((c.review_notes as string[]).length, key).toBeLessThanOrEqual(5);
      expect((c.review_notes as string[]).join(' '), key).toContain('Checked 2026-12-14');
      if (c.amount_min || c.amount_max) expect(c.currency, key).toBe('MYR');
      if (c.funding_type === 'grant') expect(c.repayment_required, key).not.toBe(true);
      for (const r of (c.rules ?? []) as { field: string; op: string; quote: string }[]) {
        expect(RULE_FIELDS, key).toContain(r.field);
        expect(['eq', 'in', 'gte', 'lte', 'note'], key).toContain(r.op);
        expect(r.quote.length > 0 && r.quote.length <= 600, key).toBe(true);
      }
    }
  });

  it('has news drafts that are attributed and within the editor limits', () => {
    for (const n of data.news) {
      expect(n.title.length, n.title).toBeLessThanOrEqual(160);
      expect(n.summary.length, n.title).toBeLessThanOrEqual(400);
      expect(n.body.length, n.title).toBeLessThanOrEqual(20000);
      expect(['grants', 'financing', 'ai_digital'], n.title).toContain(n.category);
      expect(n.source_url).toMatch(/^https:\/\/[a-z.]+\.gov\.my\//);
      expect(n.publisher).toBeTruthy();
    }
  });
});
