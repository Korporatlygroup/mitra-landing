import { describe, expect, it } from 'vitest';
import { profileCompleteness, type CompletenessInput } from '@/lib/profile-completeness';

const full: CompletenessInput = {
  profile: { business_name: 'Kedai Aman', category_id: 'c1', state: 'Selangor', registration_status: 'registered', ssm_number: '202001000001' },
  draft: { headline: 'Uniforms for shops', description: 'We make custom uniforms and aprons for restaurants and schools.', links: { website: 'https://example.my', facebook: null }, services: [{}] },
  hasAddress: true,
  hasRepresentative: true,
  approvedDocuments: 1,
};

describe('profileCompleteness', () => {
  it('is complete when every check passes', () => {
    const r = profileCompleteness(full);
    expect(r).toMatchObject({ complete: true, missing: [], done: r.total });
  });

  it('lists every missing requirement in a stable order', () => {
    const r = profileCompleteness({ profile: { business_name: ' ' }, draft: { headline: 'short', description: 'too short', links: { website: '' }, services: [] } });
    expect(r.complete).toBe(false);
    expect(r.missing).toEqual(['name', 'category', 'location', 'description', 'links', 'services']);
  });

  it('uses the same thresholds as Business details: description >= 30 and headline >= 10 characters', () => {
    const base = { profile: full.profile, draft: { ...full.draft } };
    expect(profileCompleteness({ ...base, draft: { ...base.draft, description: 'x'.repeat(29) } }).missing).toContain('description');
    expect(profileCompleteness({ ...base, draft: { ...base.draft, headline: 'x'.repeat(9) } }).missing).toContain('description');
    expect(profileCompleteness({ ...base, draft: { ...base.draft, description: 'x'.repeat(30), headline: 'x'.repeat(10) } }).missing).not.toContain('description');
  });

  it('treats an unregistered business as registered-complete, but a registered one needs an SSM number', () => {
    expect(profileCompleteness({ ...full, profile: { ...full.profile, registration_status: 'unregistered', ssm_number: null } }).missing).toEqual([]);
    expect(profileCompleteness({ ...full, profile: { ...full.profile, ssm_number: null } }).missing).toEqual(['registration']);
  });

  it('accepts several categories or a custom category', () => {
    const noCat = { ...full, profile: { ...full.profile, category_id: null } };
    expect(profileCompleteness(noCat).missing).toEqual(['category']);
    expect(profileCompleteness({ ...noCat, profile: { ...noCat.profile, category_ids: ['a'] } }).complete).toBe(true);
    expect(profileCompleteness({ ...noCat, profile: { ...noCat.profile, category_other: 'Batik' } }).complete).toBe(true);
  });

  it('leaves out checks the reader cannot see instead of calling them missing', () => {
    const r = profileCompleteness({ profile: { ...full.profile, registration_status: undefined }, draft: full.draft });
    expect(r.checks.map((c) => c.key)).toEqual(['name', 'category', 'location', 'description', 'links', 'services']);
    expect(r.complete).toBe(true);
  });

  it('reports a missing private address, representative or approved document when they are known', () => {
    const r = profileCompleteness({ ...full, hasAddress: false, hasRepresentative: false, approvedDocuments: 0 });
    expect(r.missing).toEqual(['address', 'representative', 'documents']);
  });

  it('never reports complete for an empty or missing profile', () => {
    expect(profileCompleteness(null).complete).toBe(false);
    expect(profileCompleteness({}).missing.length).toBeGreaterThan(0);
  });
});
