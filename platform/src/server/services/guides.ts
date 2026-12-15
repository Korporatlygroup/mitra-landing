import type { Db } from './result';

export interface GuideRow { guide_key: string; org_id: string | null; version: number; status: string; step: number }

export async function listGuideProgress(db: Db): Promise<GuideRow[]> {
  const { data } = await db.from('guide_progress').select('guide_key, org_id, version, status, step').limit(50);
  return (data ?? []) as GuideRow[];
}

export async function setGuideProgress(db: Db, a: { guide: string; org: string | null; version: number; status: string; step: number }) {
  return db.rpc('set_guide_progress', { p_guide: a.guide, p_org: a.org, p_version: a.version, p_status: a.status, p_step: a.step });
}
