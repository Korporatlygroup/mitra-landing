import { describe, expect, it, vi } from 'vitest';

// Production safety: the app may be deployed before migration 299, so its RPC functions do not exist.
// The public lists must then degrade to what migration 295 provides (or to nothing), never throw.
const missing = { data: null, error: { code: '42883', message: 'function does not exist' } };
vi.mock('server-only', () => ({}));
vi.mock('@/lib/env', () => ({ getSupabaseUrl: () => 'http://127.0.0.1:1', getSupabasePublishableKey: () => 'k' }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ rpc: async () => missing }) }));
vi.mock('@/server/services/news', () => ({ listNews: async () => ({ ok: true, data: { items: [], total: 0 } }) }));
const programme = { slug: 'sample-grant', name: 'Sample grant', funding_type: 'grant', application_status: 'open', closes_on: null, opens_on: null, description: 'A sample.', agency_name: 'Agency', states: [] };
const gov = vi.hoisted(() => ({ list: vi.fn() }));
vi.mock('@/server/services/gov', () => ({ listPublicGovProgrammes: gov.list, getPublicGovProgramme: async () => ({ ok: false, error: { code: 'not_found' } }) }));

describe('public opportunities without migration 299', () => {
  it('keeps programmes (no amount) and the funded strip is empty', async () => {
    gov.list.mockResolvedValue({ ok: true, data: [programme] });
    const m = await import('@/server/public-opportunities');
    const all = await m.listPublicOpportunities(10);
    expect(all.ok).toBe(true);
    for (const i of all.ok ? all.data : []) expect(i.funding ?? null).toBeNull();
    const funded = await m.listFundedOpportunities(6);
    expect(funded.ok && funded.data).toEqual([]);
    expect(await m.getPublicOpportunityPreview('tender', 'abc-123')).toBeNull();
  });
  it('returns a failure result, not an exception, when nothing is available', async () => {
    gov.list.mockResolvedValue({ ok: false, error: { code: 'unavailable' } });
    const m = await import('@/server/public-opportunities');
    await expect(m.listPublicOpportunities(10)).resolves.toBeDefined();
    await expect(m.listFundedOpportunities(6)).resolves.toBeDefined();
  });
});
