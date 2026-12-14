import { afterEach, expect, test, vi } from 'vitest';
import { scannerConfigured } from '@/server/scanner';

afterEach(() => vi.unstubAllEnvs());

test('uploads are on only when a virus scanner host is configured', () => {
  vi.stubEnv('CLAMD_HOST', '');
  expect(scannerConfigured()).toBe(false);
  vi.stubEnv('CLAMD_HOST', 'scanner.internal');
  expect(scannerConfigured()).toBe(true);
});
