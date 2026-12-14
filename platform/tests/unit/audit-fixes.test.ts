import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getRequestForModeration, listListingQueue, listOpenReports } from '@/server/services/directory';
import type { Db } from '@/server/services/result';
import { listQueue, queueCounts } from '@/server/services/verification';

// Regression tests for the findings of the 14 December audit.

/** A query builder whose every filter returns itself and which resolves to a failed read. */
function failingDb(): Db {
  const result = { data: null, error: { message: 'permission denied', code: '42501' } };
  const query: unknown = new Proxy(
    {},
    { get: (_t, key) => (key === 'then' ? (resolve: (v: unknown) => void) => resolve(result) : () => query) },
  );
  return { from: () => query } as unknown as Db;
}

describe('CQ-003: a failed queue read is an error, not an empty queue', () => {
  it.each([
    ['queueCounts', () => queueCounts(failingDb())],
    ['listQueue', () => listQueue(failingDb(), 'open')],
    ['listListingQueue', () => listListingQueue(failingDb(), 'pending')],
    ['listOpenReports', () => listOpenReports(failingDb())],
    ['getRequestForModeration', () => getRequestForModeration(failingDb(), 'x')],
  ])('%s rejects', async (_name, read) => {
    await expect(read()).rejects.toThrow(/42501/);
  });
});

const platform = path.resolve(__dirname, '..', '..');

describe('CQ-001: .gitignore does not hide source folders', () => {
  it('a new file under an admin "reports" route is not ignored', () => {
    for (const file of ['src/app/[locale]/admin/reports/new.tsx', 'src/app/[locale]/admin/catalogue/reports/new.tsx']) {
      // git check-ignore exits 1 when the path is not ignored.
      expect(() => execFileSync('git', ['check-ignore', '--no-index', '-q', file], { cwd: platform })).toThrow();
    }
  });
});

describe('UI-005: the product request empty state names the button that exists', () => {
  it.each(['en', 'ms', 'ta'])('%s', (l) => {
    const read = (f: string) => JSON.parse(fs.readFileSync(path.join(platform, 'messages', f), 'utf8'));
    // deals/<locale>.json is merged last and holds the label the button really shows.
    const button: string = read(`deals/${l}.json`).p5common.buttons.requestPrice;
    expect(read(`p5/buyer.${l}.json`).p5buyer.requests.emptyBody).toContain(button);
  });
});
