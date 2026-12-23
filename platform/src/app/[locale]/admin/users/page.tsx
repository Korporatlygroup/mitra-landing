import { getTranslations } from 'next-intl/server';
import { AdminSearch } from '@/components/admin/AdminListControls';
import MembersManager from '@/components/MembersManager';
import PageHeader from '@/components/shared/PageHeader';
import { getRolePermissions, listMembers, listPendingInvitations } from '@/server/services/orgs';
import { requireSession } from '@/server/session';
import { adminListState, adminSlice } from '@/lib/admin-list';
import { pageTitle } from '@/lib/metadata';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'admin.usersTitle');
}

export default async function AdminUsersPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const state = adminListState(await searchParams);
  // Admin roles always require aal2 (requireSession redirects to MFA enrol/verify first).
  const s = await requireSession({ locale, path: '/admin/users' });
  const t = await getTranslations({ locale, namespace: 'admin' });

  const mine = s.memberships.find((m) => m.org.type === 'mitra');
  const perms = mine ? await getRolePermissions(s.supabase, mine.role) : new Set<string>();
  if (!mine || !perms.has('admin:users')) {
    return (
      <>
        <PageHeader title={t('usersTitle')} />
        <p role="alert" className="message message-error">
          {t('noAccess')}
        </p>
      </>
    );
  }

  const [members, invitations] = await Promise.all([listMembers(s.supabase, mine.org.id), listPendingInvitations(s.supabase, mine.org.id)]);
  const shown = adminSlice(members, state, (m) => `${m.displayName} ${m.role}`, 500);
  return (
    <>
      <PageHeader title={t('usersTitle')} sub={t('usersIntro')} />
      <AdminSearch locale={locale} action="/admin/users" q={state.q} total={shown.total} />
      <MembersManager locale={locale} org={mine.org} meId={s.user.id} myRole={mine.role} perms={perms} members={shown.rows} invitations={invitations} />
    </>
  );
}
