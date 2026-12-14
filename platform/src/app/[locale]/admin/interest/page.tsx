import { getFormatter, getTranslations } from 'next-intl/server';
import PageHeader from '@/components/shared/PageHeader';
import { pageTitle } from '@/lib/metadata';
import { getRolePermissions } from '@/server/services/orgs';
import { must } from '@/server/services/result';
import { requireSession } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'interestAdmin.title');
}

/**
 * Messages from the public "Express interest" form. Only staff with interest:manage can read the table (row-level security);
 * anyone else who reaches this page gets the refusal below, never rows.
 */
export default async function AdminInterestPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const s = await requireSession({ locale, path: '/admin/interest' });
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const staff = s.memberships.find((m) => m.org.type === 'mitra');
  if (!staff || !(await getRolePermissions(s.supabase, staff.role)).has('interest:manage')) {
    return (
      <>
        <PageHeader title={t('interestAdmin.title')} />
        <p role="alert" className="message message-error">
          {t('interestAdmin.noAccess')}
        </p>
      </>
    );
  }
  const res = await s.supabase
    .from('interest_registrations')
    .select('id, name, email, phone, business_name, interest, message, locale, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  const rows = must(res) ?? [];
  return (
    <>
      <PageHeader title={t('interestAdmin.title')} sub={t('interestAdmin.intro')} />
      {rows.length === 0 ? <p>{t('interestAdmin.none')}</p> : null}
      {rows.map((r) => (
        <section key={r.id} className="card" data-testid="interest-row">
          <h2>
            {r.name} · {t(`interest.choices.${r.interest}`)}
          </h2>
          <p>{[r.email, r.phone, r.business_name].filter(Boolean).join(' · ')}</p>
          <p style={{ whiteSpace: 'pre-wrap' }}>{r.message}</p>
          <p className="muted">
            {t('interestAdmin.received')} {fmt.dateTime(new Date(r.created_at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })} · {r.locale}
          </p>
        </section>
      ))}
    </>
  );
}
