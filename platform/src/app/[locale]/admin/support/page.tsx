import { getFormatter, getTranslations } from 'next-intl/server';
import { AdminPager } from '@/components/admin/AdminListControls';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import SearchFilterToolbar, { FilterSelect } from '@/components/shared/SearchFilterToolbar';
import TabsNav from '@/components/shared/TabsNav';
import Tag from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { ADMIN_PAGE_SIZE, adminHref, adminListState } from '@/lib/admin-list';
import { pageTitle } from '@/lib/metadata';
import { statusTone, SUPPORT_AREAS, SUPPORT_PRIORITIES, SUPPORT_STATUSES } from '@/lib/support';
import { requireSupportStaff } from '@/server/reviewer';
import { adminListTickets } from '@/server/services/support';

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props) {
  return pageTitle((await params).locale, 'supportAdmin.title');
}

const TABS = ['', 'problem', 'suggestion', 'support'] as const;
const PATH = '/admin/support';

export default async function AdminSupportPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const sp = await searchParams;
  const { session, allowed } = await requireSupportStaff(locale, PATH);
  const t = await getTranslations({ locale });
  if (!allowed) {
    return (
      <>
        <PageHeader title={t('supportAdmin.title')} />
        <p role="alert" className="message message-error">
          {t('adminList.noAccess')}
        </p>
      </>
    );
  }
  const one = (k: string, allowedValues: readonly string[]) => (typeof sp[k] === 'string' && allowedValues.includes(sp[k]) ? sp[k] : '');
  const { q, page } = adminListState(sp);
  const kind = one('kind', TABS);
  const filters = {
    status: one('status', ['all', ...SUPPORT_STATUSES]),
    area: one('area', SUPPORT_AREAS),
    priority: one('priority', SUPPORT_PRIORITIES),
    assigned: one('assigned', ['me', 'none']),
  };
  const r = await adminListTickets(session.supabase, { kind, q, page: String(page), ...filters });
  if (!r.ok) throw new Error(`database read failed: ${r.errorKey}`);
  const fmt = await getFormatter({ locale });
  const a = (k: string) => t(`supportAdmin.${k}`);
  // Staff read "Waiting for the user" where the user reads "Awaiting your response".
  const statusLabel = (v: string) => (v === 'awaiting_user' ? a('waitingUser') : t(`support.statuses.${v}`));
  const counts = r.data.counts;
  return (
    <>
      <PageHeader title={a('title')} sub={a('intro')} />
      <TabsNav label={a('tabsLabel')} items={TABS.map((k) => ({ href: adminHref(PATH, { kind: k, q, ...filters }), label: a(`tabs.${k || 'all'}`), count: counts[k || 'all'], active: k === kind }))} />
      <SearchFilterToolbar
        action={`/${locale}${PATH}`}
        hidden={{ kind }}
        search={{ name: 'q', id: 'sup-q', value: q, label: a('search'), placeholder: a('searchHint'), submit: a('searchGo') }}
        filterLabels={{ label: a('filters'), apply: a('apply'), clear: a('clear'), close: a('close'), count: Object.values(filters).filter(Boolean).length, clearHref: adminHref(PATH, { kind }) }}
        filters={
          <>
            <FilterSelect id="f-status" name="status" label={a('status')} anyLabel={a('open')} value={filters.status} options={[...SUPPORT_STATUSES.map((v) => ({ value: v, label: statusLabel(v) })), { value: 'all', label: a('anyStatus') }]} />
            <FilterSelect id="f-area" name="area" label={a('area')} anyLabel={a('anyArea')} value={filters.area} options={SUPPORT_AREAS.map((v) => ({ value: v, label: t(`support.areas.${v}`) }))} />
            <FilterSelect id="f-priority" name="priority" label={a('priority')} anyLabel={a('anyPriority')} value={filters.priority} options={SUPPORT_PRIORITIES.map((v) => ({ value: v, label: a(`priorities.${v}`) }))} />
            <FilterSelect id="f-assigned" name="assigned" label={a('assigned')} anyLabel={a('anyone')} value={filters.assigned} options={[{ value: 'me', label: a('me') }, { value: 'none', label: a('unassigned') }]} />
          </>
        }
      />
      <p className="adm-count" role="status">
        {t('supportAdmin.count', { n: r.data.total })}
      </p>
      {r.data.tickets.length === 0 ? (
        <EmptyState icon="message" title={a('empty')} text={a('emptyText')} />
      ) : (
        <ul className="sup-rows">
          {r.data.tickets.map((k) => (
            <li key={k.id}>
              <Link href={`${PATH}/${k.id}`} data-testid="admin-ticket">
                <span className="sup-row-text">
                  <strong>{k.subject}</strong>
                  <span className="mut">
                    {k.ref}, {t(`support.kinds.${k.kind}`)}, {t(`support.areas.${k.area}`)}
                  </span>
                  <span className="mut">
                    {[k.reporter, k.org_name, fmt.dateTime(new Date(k.updated_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }), k.assigned_name ? `${a('assigned')}: ${k.assigned_name}` : null].filter(Boolean).join(', ')}
                  </span>
                </span>
                {k.email_failed ? <Tag tone="coral">{a('emailFailed')}</Tag> : null}
                {k.priority === 'urgent' || k.priority === 'high' ? <Tag tone="coral">{a(`priorities.${k.priority}`)}</Tag> : null}
                <Tag tone={statusTone(k.status)}>{statusLabel(k.status)}</Tag>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <AdminPager locale={locale} path={PATH} page={page} pages={Math.ceil(r.data.total / ADMIN_PAGE_SIZE)} params={{ kind, q, ...filters }} />
    </>
  );
}
