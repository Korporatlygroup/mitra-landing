import { getFormatter, getTranslations } from 'next-intl/server';
import { cookies } from 'next/headers';
import type { ReactNode } from 'react';
import { initialsOf } from '@/components/ui/Tag';
import { getMainSiteUrl } from '@/lib/env';
import { buildNav } from '@/lib/nav';
import { notificationActionKey, notificationLabelKey, notificationTarget } from '@/lib/notification-ui';
import { getWorkspace } from '@/server/workspace';
import GuideHost from '@/components/guide/GuideHost';
import WorkspaceChrome, { type BellItem, type ChromeLabels } from './WorkspaceChrome';

/**
 * The signed-in shell: top bar, side menu (business, partner or buyer), content area. For a signed-out visitor it renders the page as it is,
 * so the page's own sign-in redirect still runs with the right `next` address. The menu model is built by `buildNav` (src/lib/nav.ts).
 */
export default async function WorkspaceShell({ locale, orgId, children }: { locale: string; orgId?: string; children: ReactNode }) {
  const ws = await getWorkspace(orgId);
  if (!ws) return <>{children}</>;
  const initialCollapsed = (await cookies()).get('inok_sb')?.value === '1';
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const business = ws.orgs.find((o) => o.type === 'business') ?? null;

  const { groups, tabs, create, work } = buildNav(
    {
      kind: ws.kind,
      orgId: ws.org?.id ?? null,
      businessOrgId: business?.id ?? null,
      canReadVerification: ws.canReadVerification,
      isStaff: ws.isStaff,
      unread: ws.unread,
      newRequests: ws.newRequests,
    },
    (k) => t(k),
  );

  const bell: BellItem[] = ws.latest.map((n) => ({
    id: n.id,
    label: t(notificationLabelKey(n.kind)),
    sub: t(notificationActionKey(n.kind)),
    unread: !n.read_at,
    when: fmt.relativeTime(new Date(n.created_at), new Date()),
    href: notificationTarget(n),
  }));
  const u = (k: string) => t(`uiNav.top.${k}`);
  const labels: ChromeLabels = {
    create: u('create'),
    createTitle: u('createTitle'),
    switchTitle: u('switchTitle'),
    switchHint: u('switchHint'),
    current: u('current'),
    bell: ws.unread > 0 ? t('uiNav.top.bell', { n: ws.unread > 9 ? '9+' : String(ws.unread) }) : u('bellNone'),
    unread: ws.unread > 0 ? t('uiNav.top.unread', { n: ws.unread }) : u('nothingNew'),
    seeAll: t('ws.seeAll'),
    closeMenu: u('closeMenu'),
    searchPlaceholder: u('searchPlaceholder'),
    addOrg: u('addOrg'),
    allOrgs: u('orgs'),
    skip: u('skip'),
    newTag: t('notifications.new'),
  };

  return (
    <WorkspaceChrome
      locale={locale}
      homeHref={ws.isStaff ? '/admin' : '/'}
      mainSiteUrl={getMainSiteUrl()}
      initials={initialsOf(ws.user.name)}
      userName={ws.user.name}
      userId={ws.user.hasAvatar ? ws.user.id : null}
      userEmail={ws.user.email}
      orgName={ws.org?.name ?? null}
      orgInitials={ws.org ? initialsOf(ws.org.name) : ''}
      orgSub={ws.org ? t(`orgTypes.${ws.org.type}`) : ''}
      orgs={ws.orgs.map((o) => ({ id: o.id, name: o.name, sub: t(`orgTypes.${o.type}`) }))}
      activeOrgId={ws.org?.id ?? null}
      groups={groups}
      tabs={tabs}
      work={work}
      workLabel={t('work.tabsLabel')}
      create={create}
      unread={ws.unread}
      bell={bell}
      labels={labels}
      initialCollapsed={initialCollapsed}
    >
      {children}
      <GuideHost locale={locale} orgId={orgId} />
    </WorkspaceChrome>
  );
}
