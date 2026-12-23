import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import StatusIndicator, { type IndicatorTone } from '@/components/shared/StatusIndicator';
import { Link } from '@/i18n/navigation';
import { coverSrcSet, coverUrl } from '@/lib/insights';
import { photoByKey, photoFor, photoGroup, photoSrc } from '@/lib/opportunity-photos';
import { daysLeft, opportunityState, type PublicOpportunity, type PublicOpportunityType } from '@/lib/public-opportunity';

/* Icons: Lucide (ISC licence), inlined so no icon package is added. Decorative unless a label is given. */
const PATHS: Record<string, ReactNode> = {
  lock: <><rect width="18" height="11" x="3" y="11" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></>,
  calendar: <><path d="M8 2v4M16 2v4" /><rect width="18" height="18" x="3" y="4" rx="2" /><path d="M3 10h18" /></>,
  pin: <><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" /><circle cx="12" cy="10" r="3" /></>,
  landmark: <><path d="M3 22h18M6 18v-7M10 18v-7M14 18v-7M18 18v-7M12 2 3 7h18Z" /></>,
  wallet: <><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1" /><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4" /></>,
  graduation: <><path d="M21.42 10.92a1 1 0 0 0-.02-1.84L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0Z" /><path d="M22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5" /></>,
  file: <><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" /><path d="M14 2v4a2 2 0 0 0 2 2h4M10 9H8M16 13H8M16 17H8" /></>,
  book: <><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20" /></>,
  megaphone: <><path d="m3 11 18-5v12L3 14v-3zM11.6 16.8a3 3 0 1 1-5.8-1.6" /></>,
  newspaper: <><path d="M15 18h-5M18 14h-8" /><path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" /><rect width="8" height="4" x="10" y="6" rx="1" /></>,
  search: <><circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" /></>,
  arrow: <><path d="M5 12h14M12 5l7 7-7 7" /></>,
};
export function LucideIcon({ name, size = 18, label }: { name: keyof typeof PATHS | string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {PATHS[name]}
    </svg>
  );
}

export const TYPE_ICON: Record<PublicOpportunityType, string> = { grant: 'landmark', financing: 'wallet', training: 'graduation', event: 'calendar', tender: 'file', resource: 'book', announcement: 'megaphone', news: 'newspaper', programme: 'landmark' };

/**
 * The picture of an opportunity: an editorial cover when the item has its own (news), otherwise the illustrative photograph for its
 * type. Always labelled "Illustrative image" when it is not the item's own picture; the credit is in alt-adjacent text on the preview.
 */
export async function TypePhoto({ type, seed, text, photoKey, locale, cover, eager }: { type: PublicOpportunityType; seed: string; text?: string; photoKey?: string; locale: string; cover?: PublicOpportunity['cover']; eager?: boolean }) {
  const t = await getTranslations({ locale, namespace: 'pubopp.card' });
  const src = cover ? coverUrl(cover.path) : null;
  if (src) {
    const srcSet = coverSrcSet(cover!.path);
    return <span className="xopp-media"><img src={src} srcSet={srcSet} sizes={srcSet ? '(max-width: 899px) 100vw, 40rem' : undefined} alt={cover!.alt} width={1600} height={900} loading={eager ? 'eager' : 'lazy'} decoding="async" /></span>;
  }
  const ph = (photoKey ? photoByKey(photoKey) : null) ?? photoFor(type, seed, text);
  const tAlt = ph && locale !== 'en' ? await getTranslations({ locale, namespace: 'pubopp.photoAlt' }) : null;
  if (!ph) {
    // No relevant photograph for this type: a clean designed panel (brand colours, the type's icon), not an unrelated picture.
    return (
      <span className={`xopp-media xopp-fallback xopp-fb-${type}`} aria-hidden="true">
        <span className="xopp-fb-awning" />
        <LucideIcon name={TYPE_ICON[type]} size={48} />
      </span>
    );
  }
  const set = (ext: 'avif' | 'webp') => ([480, 960, 1440] as const).map((w) => `${photoSrc(ph.key, w, ext)} ${w}w`).join(', ');
  const sizes = '(max-width: 639px) 100vw, (max-width: 1023px) 50vw, 24rem';
  return (
    <span className="xopp-media">
      <picture>
        <source type="image/avif" srcSet={set('avif')} sizes={sizes} />
        <source type="image/webp" srcSet={set('webp')} sizes={sizes} />
        <img src={photoSrc(ph.key, 960, 'webp')} alt={ph ? (tAlt ? tAlt(photoGroup(ph.key)) : ph.alt) : ''} width={960} height={540} loading={eager ? 'eager' : 'lazy'} decoding="async" />
      </picture>
    </span>
  );
}

const STATE_TONE: Record<string, IndicatorTone> = { active: 'success', upcoming: 'info', unconfirmed: 'neutral', published: 'neutral' };

/** Active / upcoming / unconfirmed / published, in words. Nothing is called open unless the provider published it as open. */
export async function ApplicationStatus({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const state = opportunityState(item);
  return <StatusIndicator label={t(`state.${state}`)} tone={STATE_TONE[state]} hiddenPrefix={`${t('card.status')}: `} />;
}

/** The closing (or event) date, and how long is left. Calendar days are read as UTC; closing times in Malaysia time. */
export async function DeadlineIndicator({ item, locale }: { item: PublicOpportunity; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp' });
  const fmt = await getFormatter({ locale });
  const when = item.closesOn ?? item.startsOn;
  if (!when) return null;
  const label = item.closesOn ? 'card.closes' : item.type === 'event' ? 'card.starts' : item.type === 'announcement' || item.type === 'news' ? 'card.published' : 'card.opens';
  const text = fmt.dateTime(new Date(when), { dateStyle: 'medium', timeZone: when.length === 10 ? 'UTC' : 'Asia/Kuala_Lumpur' });
  const left = item.closesOn ? daysLeft(item.closesOn) : null;
  return (
    <span className="xopp-when">
      <LucideIcon name="calendar" size={16} />
      <span>
        {t(label)}: <time dateTime={when}>{text}</time>
        {left !== null && left >= 0 && left <= 30 ? <strong className="xopp-left"> {t('deadline', { n: left })}</strong> : null}
      </span>
    </span>
  );
}

export function AgencyMetadata({ provider, label }: { provider: string | null; label: string }) {
  return provider ? (
    <p className="xopp-agency">
      <span className="sr">{label}: </span>
      {provider}
    </p>
  ) : null;
}

/** A published, verified funding amount (MYR). Renders nothing when none is published; it never estimates or infers one. */
export async function FundingSummary({ funding, locale }: { funding?: PublicOpportunity['funding']; locale: string }) {
  if (!funding || (funding.min === null && funding.max === null)) return null;
  const t = await getTranslations({ locale, namespace: 'pubopp.funding' });
  const fmt = await getFormatter({ locale });
  const rm = (v: number) => `RM\u00a0${fmt.number(v, { maximumFractionDigits: 0 })}`;
  const text = funding.min !== null && funding.max !== null && funding.min !== funding.max ? t('range', { min: rm(funding.min), max: rm(funding.max) }) : funding.max !== null ? t('upTo', { max: rm(funding.max) }) : t('from', { min: rm(funding.min!) });
  return <p className="xopp-funding"><span className="sr">{t('label')}: </span>{text}</p>;
}

// Decorative filler for the blurred area: the same neutral text for every opportunity, never read from a record. aria-hidden, not focusable.
const FILLER = [
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.',
  'Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum.',
  'Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo.',
];

/**
 * The inline registration wall: decorative blurred placeholder text that fades into the page, with the way in centred over it. The
 * restricted content is not in the page at all (this text is static filler). `next` is this same page, so signing in or registering
 * returns the person to the exact opportunity.
 */
export async function MembershipGate({ locale, next }: { locale: string; next: string }) {
  const t = await getTranslations({ locale, namespace: 'pubopp.gate' });
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <section className="xopp-wall" aria-labelledby="pubopp-gate" data-testid="gov-gate">
      <div className="xopp-wall-ghost" aria-hidden="true">
        {FILLER.map((x) => <p key={x.slice(0, 12)}>{x}</p>)}
      </div>
      <div className="xopp-wall-card">
        <span className="xopp-gate-ico" aria-hidden="true"><LucideIcon name="lock" size={22} /></span>
        <h2 id="pubopp-gate">{t('title')}</h2>
        <p>{t('body')}</p>
        <div className="xopp-wall-actions">
          <Link href={`/login${q}`} locale={locale} className="btn btn-primary">{t('signIn')}</Link>
          <Link href={`/signup${q}`} locale={locale} className="xopp-signin">{t('register')}</Link>
        </div>
      </div>
    </section>
  );
}
