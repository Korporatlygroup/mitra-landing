import { getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import { guidesMode, tourFor, WELCOME_KEY, WELCOME_VERSION } from '@/lib/guides/registry';
import { getRolePermissions } from '@/server/services/orgs';
import { listGuideProgress } from '@/server/services/guides';
import { getOptionalUser } from '@/server/session';
import { getWorkspace } from '@/server/workspace';
import GuideProvider from './GuideProvider';

/** Server side of the guides: picks the tour for this person's role and passes plain, translated strings to the client. */
export default async function GuideHost({ locale, orgId }: { locale: string; orgId?: string }) {
  const mode = guidesMode(process.env.GUIDES_ENABLED);
  if (mode === 'off') return null;
  if (mode === 'optin' && (await cookies()).get('inok_guides')?.value !== 'on') return null;
  const ws = await getWorkspace(orgId);
  const { supabase } = await getOptionalUser();
  if (!ws || !supabase || ws.isStaff) return null;
  let perms: Set<string> = new Set();
  if (ws.kind === 'business' && ws.org) {
    const { data: me } = await supabase.from('memberships').select('role').eq('org_id', ws.org.id).eq('user_id', ws.user.id).eq('status', 'active').maybeSingle();
    if (me?.role) perms = await getRolePermissions(supabase, me.role as Parameters<typeof getRolePermissions>[1]);
  }
  const def = tourFor(ws.kind, ws.org?.id ?? null, perms);
  const rows = await listGuideProgress(supabase);
  const t = await getTranslations({ locale, namespace: 'guide' });
  const steps = def?.steps.map((s) => ({ route: s.route, target: s.target, title: t(`step.${s.id}.title`), body: t(`step.${s.id}.body`) })) ?? [];
  return (
    <GuideProvider
      locale={locale}
      welcomeSeen={rows.some((r) => r.guide_key === WELCOME_KEY)}
      hasOrg={ws.orgs.length > 0}
      tour={def ? { key: def.key, version: def.version, orgId: def.orgId, steps } : null}
      welcomeVersion={WELCOME_VERSION}
      labels={{
        welcomeTitle: t('welcome.title'), welcomeBody: t('welcome.body'), start: t('welcome.start'), explore: t('welcome.explore'), close: t('btn.close'),
        next: t('btn.next'), prev: t('btn.prev'), done: t('btn.done'), progress: t('btn.progress', { current: '{current}', total: '{total}' }),
      }}
    />
  );
}
