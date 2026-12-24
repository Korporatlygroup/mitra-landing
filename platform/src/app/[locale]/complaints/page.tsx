import { getTranslations } from 'next-intl/server';
import LegalPage from '@/components/legal/LegalPage';
import { Link } from '@/i18n/navigation';
import { legalMetadata } from '@/lib/legal-metadata';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return legalMetadata((await params).locale, 'complaints');
}

export default async function ComplaintsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'support' });
  return (
    <>
      <LegalPage locale={locale} slug="complaints" />
      <p className="link-row" style={{ maxWidth: '72rem', margin: '0 auto 32px', padding: '0 16px' }}>
        {t('standardsReport')} <Link href="/support">{t('title')}</Link>
      </p>
    </>
  );
}
