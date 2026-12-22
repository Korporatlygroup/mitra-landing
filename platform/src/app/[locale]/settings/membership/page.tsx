import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { parsePlan } from '@/lib/membership/redirect';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata() {
  return { robots: { index: false, follow: false } };
}

/** Placeholder: BILLING replaces this page with Membership & Billing. It only shows the plan chosen on the pricing page. */
export default async function MembershipSettingsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ plan?: string }> }) {
  const { locale } = await params;
  const plan = parsePlan((await searchParams).plan);
  const { user } = await getOptionalUser();
  if (!user) redirect(`/${locale}/login?next=${encodeURIComponent(`/${locale}/settings/membership${plan ? `?plan=${plan}` : ''}`)}`);
  const t = await getTranslations({ locale, namespace: 'membership' });
  return (
    <div className="wide">
      <h1>{t('settings.title')}</h1>
      <p>{t('settings.intro')}</p>
      {plan ? <p data-testid="plan-chosen">{t('settings.planChosen', { plan: t(`${plan}.name`) })}</p> : null}
      {plan === 'founding' ? <p>{t('settings.pending')}</p> : null}
      <Link href="/membership" className="btn btn-secondary">{t('settings.viewPlans')}</Link>
    </div>
  );
}
