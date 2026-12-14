import { randomUUID } from 'node:crypto';
import { getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import { Field, SelectField, TextArea } from '@/components/Field';
import { Link } from '@/i18n/navigation';
import { getMainSiteUrl } from '@/lib/env';
import { pageTitle } from '@/lib/metadata';
import { getOptionalUser } from '@/server/session';
import { INTEREST_CHOICES } from '@/lib/schemas';
import { expressInterestAction } from './actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'interest.title');
}

export default async function ExpressInterestPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ sent?: string }> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const t = await getTranslations({ locale });

  if (sp.sent === '1') {
    // Visitors came from the public website, so that is their "home page"; a member goes back to their app home.
    const { user } = await getOptionalUser();
    return (
      <div data-testid="interest-done">
        <h1>{t('interest.doneTitle')}</h1>
        <p role="status">{t('interest.doneText')}</p>
        <p>
          {user ? (
            <Link href="/" locale={locale}>
              {t('interest.doneHome')}
            </Link>
          ) : (
            <a href={getMainSiteUrl()}>{t('interest.doneHome')}</a>
          )}
        </p>
      </div>
    );
  }

  return (
    <>
      <h1>{t('interest.title')}</h1>
      <p>{t('interest.intro')}</p>
      <ActionForm action={expressInterestAction} submitLabel={t('interest.send')} restore>
        <input type="hidden" name="locale" value={locale} />
        {/* One key per loaded form, so a retried or double submit is stored once. */}
        <input type="hidden" name="key" value={randomUUID()} />
        <Field id="name" name="name" label={t('interest.name')} required autoComplete="name" minLength={2} maxLength={120} />
        <Field id="email" name="email" type="email" label={t('interest.email')} required autoComplete="email" inputMode="email" maxLength={254} />
        <Field id="phone" name="phone" label={t('interest.phone')} autoComplete="tel" maxLength={20} />
        <Field id="business_name" name="business_name" label={t('interest.business')} autoComplete="organization" maxLength={160} />
        <SelectField id="interest" name="interest" label={t('interest.choice')} defaultValue="">
          <option value="">{t('interest.choose')}</option>
          {INTEREST_CHOICES.map((c) => (
            <option key={c} value={c}>
              {t(`interest.choices.${c}`)}
            </option>
          ))}
        </SelectField>
        <TextArea id="message" name="message" label={t('interest.message')} hint={t('interest.messageHint')} required maxLength={1000} />
        {/* A trap for automated form fillers: hidden from people and from assistive technology. */}
        <div hidden aria-hidden="true">
          <label htmlFor="website">Website</label>
          <input id="website" name="website" type="text" tabIndex={-1} autoComplete="off" />
        </div>
        <div className="field check">
          <input id="consent" name="consent" type="checkbox" required />
          <label htmlFor="consent">{t('interest.consent')}</label>
        </div>
        <p>
          <Link href="/privacy" locale={locale}>
            {t('interest.privacyLink')}
          </Link>
        </p>
      </ActionForm>
    </>
  );
}
