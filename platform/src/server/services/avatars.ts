import type { Db } from './result';

/** Of these people, the ones the signed-in viewer may see a picture for (own, same organisation, same conversation). One round trip. */
export async function visibleAvatars(db: Db, userIds: (string | null | undefined)[]): Promise<Set<string>> {
  const ids = [...new Set(userIds.filter((x): x is string => Boolean(x)))].slice(0, 200);
  if (ids.length === 0) return new Set();
  const { data, error } = await db.rpc('visible_avatars', { p_users: ids });
  if (error || !Array.isArray(data)) return new Set();
  return new Set(data as string[]);
}
