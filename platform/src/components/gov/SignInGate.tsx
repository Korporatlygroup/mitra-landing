import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';

/**
 * What a signed-out visitor sees instead of programme detail: what is here, and the way in. `next` is the page to come back to
 * (with its locale). No programme data is read or passed in; the database refuses it to anonymous callers anyway.
 */
export default async function SignInGate({ locale, next, body = 'body', title = 'title' }: { locale: string; next: string; body?: 'body' | 'articleBody' | 'readMore'; title?: 'title' | 'readMoreTitle' }) {
  const t = await getTranslations({ locale, namespace: 'gov.gate' });
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <section className="acard" aria-labelledby="gov-gate-h" data-testid="gov-gate">
      <h2 id="gov-gate-h">{t(title)}</h2>
      <p style={{ margin: 0 }}>{t(body)}</p>
      {body === 'body' ? (
        <ul>
          <li>{t('what1')}</li>
          <li>{t('what2')}</li>
          <li>{t('what3')}</li>
        </ul>
      ) : null}
      <div className="catalogue-action-row">
        <Link href={`/signup${q}`} locale={locale} className="btn btn-primary">
          {t('register')}
        </Link>
        <Link href={`/login${q}`} locale={locale} className="btn btn-secondary">
          {t('signIn')}
        </Link>
      </div>
    </section>
  );
}
