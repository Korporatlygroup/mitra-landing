import { describe, expect, it } from 'vitest';
import { isPastDate, todayMy } from '@/lib/dates';
import { listMembers } from '@/server/services/orgs';
import type { Db } from '@/server/services/result';

// Regression tests for the functional findings of the 14 December audit (the browser journeys are in E142).

describe('FUN-005: a needed-by date in the past is refused', () => {
  const now = new Date('2026-12-14T18:00:00Z'); // already 15 December in Malaysia
  it('uses the Malaysian calendar day', () => {
    expect(todayMy(now)).toBe('2026-12-15');
    expect(isPastDate('2026-12-14', now)).toBe(true);
    expect(isPastDate('2026-12-15', now)).toBe(false);
    expect(isPastDate('', now)).toBe(false);
  });
});

describe('FUN-013: member names are looked up in batches', () => {
  const rows = Array.from({ length: 250 }, (_, i) => ({ user_id: `u${i}`, role: 'viewer', created_at: '2026-01-01' }));

  function db(profileError: { message: string } | null, sizes: number[]): Db {
    const memberships: unknown = new Proxy({}, { get: (_t, key) => (key === 'then' ? (resolve: (v: unknown) => void) => resolve({ data: rows, error: null }) : () => memberships) });
    const profiles = {
      select: () => ({
        in: async (_c: string, ids: string[]) => {
          sizes.push(ids.length);
          return { data: profileError ? null : ids.map((id) => ({ id, display_name: `Name ${id}` })), error: profileError };
        },
      }),
    };
    return { from: (table: string) => (table === 'profiles' ? profiles : memberships) } as unknown as Db;
  }

  it('never asks for more than 100 ids at once and names everyone', async () => {
    const sizes: number[] = [];
    const members = await listMembers(db(null, sizes), 'org');
    expect(sizes).toEqual([100, 100, 50]);
    expect(members.filter((m) => m.displayName === `Name ${m.userId}`)).toHaveLength(250);
  });

  it('a failed lookup is an error, not a list of unnamed members', async () => {
    await expect(listMembers(db({ message: 'URI too long' }, []), 'org')).rejects.toThrow(/URI too long/);
  });
});
