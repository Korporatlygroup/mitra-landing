import { expect, test } from 'vitest';
import { safeRedirectPath } from '@/lib/safe-redirect';

test('dot segments cannot turn a local path into another host', () => {
  for (const bad of ['/.//evil.example', '/..//evil.example', '/en/..//evil.example', '/%2e//evil.example']) expect(safeRedirectPath(bad)).toBe('/');
  expect(safeRedirectPath('/en/orders/1?x=//y')).toBe('/en/orders/1?x=//y');
});
