import { getTranslations } from 'next-intl/server';
import MembershipBilling from '@/components/membership/MembershipBilling';
import PageHeader from '@/components/shared/PageHeader';
import { loadMembershipBilling } from '@/lib/membership/load';
import { parsePlan } from '@/lib/membership/redirect';
import { PREVIEW_VIEWS } from '@/lib/membership/preview-fixtures';
import type { BillingNotice } from '@/lib/membership/types';
import { pageTitle } from '@/lib/metadata';
import { requireSession } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  return pageTitle(locale, 'membershipBilling.title');
}

const NOTICES = new Set(['success', 'failed', 'cancelled']);

/** Settings > Membership & Billing. Front end only: the billing backend supplies `loadMembershipBilling` and the typed `membershipActions`. */
export default async function MembershipSettingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ notice?: string; preview?: string; plan?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const session = await requireSession({ locale, path: '/settings/membership' });
  const t = await getTranslations({ locale, namespace: 'membershipBilling' });
  // The plan picked on the pricing page: shown as a note only. Nothing is started or charged here.
  const chosen = parsePlan(sp.plan);
  const tp = await getTranslations({ locale, namespace: 'membership' });

  const mine = session.memberships.find((m) => m.org.type === 'business' && (m.role === 'owner' || m.role === 'manager')) ?? session.memberships.find((m) => m.org.type === 'business');
  const canManage = !!mine && (mine.role === 'owner' || mine.role === 'manager');
  // Synthetic previews exist for local screenshots only and are never reachable in production.
  const preview = process.env.NODE_ENV !== 'production' && sp.preview ? PREVIEW_VIEWS[sp.preview] ?? null : null;
  const view = preview ?? (mine ? await loadMembershipBilling(mine.org.id) : null);
  const notice: BillingNotice = sp.notice && NOTICES.has(sp.notice) ? (sp.notice as BillingNotice) : null;

  return (
    <div className="pad-page">
      <PageHeader
        title={t('title')}
        sub={t('sub')}
        breadcrumbs={{ label: t('crumbLabel'), items: [{ label: t('crumbHome'), href: '/account' }, { label: t('title') }] }}
      />
      {chosen ? <p data-testid="plan-chosen" className="sub">{tp('settings.planChosen', { plan: tp(`${chosen}.name`) })}</p> : null}
      <MembershipBilling locale={locale} view={view} notice={notice} canManage={canManage} hasBusiness={!!mine} pricingHref="/membership" />
    </div>
  );
}
