import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { DB_URL, cleanupUsers, createConfirmedUser } from './helpers';

// The rollback files for migrations 310 (listing media) and 360 (gallery and personal pictures) must never lose user data: gallery
// records, logo and cover records and avatar references are archived first, storage objects are never touched, and the archive
// restores cleanly after the migrations are applied again. Everything runs in ONE transaction that is rolled back at the end, so the
// database is left exactly as it was.
const root = join(import.meta.dirname, '..', '..', 'supabase');
const read = (p: string) => readFileSync(join(root, p), 'utf8').replace(/\r\n/g, '\n');
// the files carry their own begin/commit; a transaction cannot be nested, so only those two lines are removed
const body = (sql: string) => sql.replace(/^begin;$/gm, '').replace(/^commit;$/gm, '');
const restoreOf = (sql: string) => sql.split('\n').filter((l) => l.startsWith('--   ')).map((l) => l.slice(2)).join('\n');

afterAll(async () => {
  await cleanupUsers();
});

describe('rollback of migrations 360 then 310 is non-destructive', () => {
  it('archives gallery, logo, cover and avatar data, leaves storage alone, and restores after re-applying', async () => {
    const u = await createConfirmedUser('rb');
    const down360 = read('rollback/000360_down.sql');
    const down310 = read('rollback/000310_down.sql');
    const c = new pg.Client({ connectionString: DB_URL });
    await c.connect();
    try {
      await c.query('begin');
      await c.query("set local session_replication_role = replica"); // the rows below need no real organisations, only the table's own checks
      const org = randomUUID();
      const rows = [
        { kind: 'logo', state: 'live' },
        { kind: 'banner', state: 'draft' },
        { kind: 'gallery_1', state: 'live' },
        { kind: 'gallery_2', state: 'draft' },
      ];
      for (const r of rows) {
        const path = `listings/${org}/${r.kind}-${randomUUID().slice(0, 12)}.jpg`;
        await c.query(
          `insert into public.business_listing_media (org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by) values ($1, $2, $3, $4, 'image/jpeg', 1234, $5, $6)`,
          [org, r.kind, r.state, path, 'a'.repeat(64), u.id],
        );
        await c.query(`insert into storage.objects (bucket_id, name) values ('listing-media', $1)`, [path]);
      }
      await c.query(`update public.profiles set avatar_path = $2, avatar_mime = 'image/png' where id = $1`, [u.id, `avatars/${u.id}/me-picture.png`]);
      const objectsBefore = (await c.query(`select name from storage.objects where bucket_id = 'listing-media' order by name`)).rows.map((r) => r.name);
      const mediaBefore = (await c.query(`select id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by from public.business_listing_media order by id`)).rows;
      expect(mediaBefore.length).toBeGreaterThanOrEqual(4);

      // roll back, in the documented order
      await c.query(body(down360));
      await c.query(body(down310));

      // nothing was lost: every record is in an archive, and no storage object was touched
      const gallery = (await c.query(`select id from private.rollback_archive_000360_gallery order by id`)).rows.map((r) => r.id);
      expect(gallery.sort()).toEqual(mediaBefore.filter((r) => r.kind.startsWith('gallery_')).map((r) => r.id).sort());
      const media = (await c.query(`select id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by from private.rollback_archive_000310_listing_media order by id`)).rows;
      expect(media).toEqual(mediaBefore.filter((r) => !r.kind.startsWith('gallery_')));
      const avatars = (await c.query(`select avatar_path, avatar_mime from private.rollback_archive_000360_avatars where user_id = $1`, [u.id])).rows;
      expect(avatars).toEqual([{ avatar_path: `avatars/${u.id}/me-picture.png`, avatar_mime: 'image/png' }]);
      expect((await c.query(`select name from storage.objects where bucket_id = 'listing-media' order by name`)).rows.map((r) => r.name)).toEqual(objectsBefore);
      expect((await c.query(`select count(*)::int n from storage.buckets where id = 'listing-media'`)).rows[0].n).toBe(1);
      // the previous application's shape is back
      expect((await c.query(`select to_regclass('public.business_listing_media') as t`)).rows[0].t).toBeNull();
      expect((await c.query(`select count(*)::int n from information_schema.columns where table_name = 'profiles' and column_name = 'avatar_path'`)).rows[0].n).toBe(0);
      // the archives are not reachable by the API roles
      expect((await c.query(`select has_table_privilege('authenticated', 'private.rollback_archive_000360_avatars', 'select') or has_table_privilege('anon', 'private.rollback_archive_000310_listing_media', 'select') as leak`)).rows[0].leak).toBe(false);

      // re-apply both migrations, restore from the archives, and the data is back as it was
      await c.query(read('migrations/20260701000310_listing_media.sql'));
      await c.query(read('migrations/20260701000360_listing_gallery_and_user_avatar.sql'));
      await c.query(restoreOf(down310));
      await c.query(restoreOf(down360));
      const mediaAfter = (await c.query(`select id, org_id, kind, state, storage_path, mime_type, size_bytes, sha256, created_by from public.business_listing_media order by id`)).rows;
      expect(mediaAfter).toEqual(mediaBefore);
      const av = (await c.query(`select avatar_path, avatar_mime from public.profiles where id = $1`, [u.id])).rows;
      expect(av).toEqual([{ avatar_path: `avatars/${u.id}/me-picture.png`, avatar_mime: 'image/png' }]);
    } finally {
      await c.query('rollback').catch(() => undefined);
      await c.end();
    }
  });
});
