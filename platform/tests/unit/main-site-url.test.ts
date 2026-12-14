import { afterEach, describe, expect, it, vi } from 'vitest';
import { getMainSiteUrl } from '@/lib/env';

describe('getMainSiteUrl', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('defaults to the public website', () => {
    vi.stubEnv('MAIN_SITE_URL', '');
    expect(getMainSiteUrl()).toBe('https://inok.my');
  });

  it('takes another web address and drops the trailing slash', () => {
    vi.stubEnv('MAIN_SITE_URL', ' https://staging.example.test/ ');
    expect(getMainSiteUrl()).toBe('https://staging.example.test');
  });

  it('ignores anything that is not an http(s) address', () => {
    for (const bad of ['javascript:alert(1)', '//evil.example', '/en', 'inok.my']) {
      vi.stubEnv('MAIN_SITE_URL', bad);
      expect(getMainSiteUrl(), bad).toBe('https://inok.my');
    }
  });
});
