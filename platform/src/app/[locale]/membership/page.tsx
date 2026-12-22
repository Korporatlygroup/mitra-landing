import { getTranslations } from 'next-intl/server';
import MembershipPricing from '@/components/membership/MembershipPricing';
import { siteOrigin } from '@/lib/insights';
import { getOptionalUser } from '@/server/session';
import '@/app/membership.css';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'membership' });
  const url = `${siteOrigin()}/${locale}/membership`;
  return {
    title: t('metaTitle'),
    description: t('metaDescription'),
    robots: { index: true, follow: true },
    alternates: { canonical: url, languages: Object.fromEntries(['en', 'ms', 'ta'].map((l) => [l, `${siteOrigin()}/${l}/membership`])) },
    openGraph: { type: 'website', url, title: t('metaTitle'), description: t('metaDescription'), siteName: 'INOK' },
  };
}

export default async function MembershipPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const { user } = await getOptionalUser();
  return <MembershipPricing locale={locale} signedIn={!!user} />;
}
