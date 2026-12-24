import type { AppLocale } from '@/i18n/locales';
/** Unsubscribe links. The page asks for a click (so mail scanners cannot unsubscribe anyone); mail programs use the one-click POST. */
export function unsubscribeUrls(siteUrl: string, token: string, locale: AppLocale = 'en', list?: 'activity') {
  const base = siteUrl.replace(/\/+$/, '');
  const api = `${base}/api/v1/email/unsubscribe?token=${encodeURIComponent(token)}&lang=${locale}${list ? `&list=${list}` : ''}`;
  return {
    page: api,
    headers: { 'List-Unsubscribe': `<${api}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } as Record<string, string>,
  };
}
