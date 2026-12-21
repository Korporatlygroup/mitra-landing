import { BadgeCheck, MapPin, MessageSquare, Package } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { catLabel } from '@/lib/category';
import { iconOf } from '@/lib/category-ui';
import { halalChips } from '@/lib/halal';
import { placeText } from '@/lib/place';
import type { ListingCard } from '@/server/services/directory';

/**
 * Business listing card (directory and home): logo (or a monogram when none is approved), name, industry, place, review state
 * (the public data holds approved claims only, so nothing is said about a pending review), a short description, the self-declared
 * halal status (food) and up to three services. The body is one link to the profile; "Message business" opens the message dialog there.
 */
export default async function BusinessCard({ b, locale, withDesc, logoId, bannerId }: { b: ListingCard; locale: string; withDesc?: boolean; logoId?: string; bannerId?: string }) {
  const t = await getTranslations({ locale });
  const place = placeText(locale, b);
  const reviewed = b.reviewed.some((c) => c.decided_at);
  const desc = b.headline || b.summary || null;
  return (
    <article className="bcard">
      {bannerId ? (
        // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
        <img className="bcard-cover" src={`/api/v1/listing-media/${bannerId}`} alt="" width={640} height={160} loading="lazy" />
      ) : null}
      <Link href={`/directory/${b.slug}`} className="lcard lcard-link">
        <span className="bcard-head">
          {logoId ? (
            // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
            <img className="bcard-logo" src={`/api/v1/listing-media/${logoId}`} alt={t('dirx.logoAlt', { name: b.name })} width={56} height={56} loading="lazy" />
          ) : (
            <span className="lcard-mono" aria-hidden="true">
              {initialsOf(b.name)}
            </span>
          )}
          <span style={{ minWidth: 0 }}>
            <strong className="lcard-name">{b.name}</strong>
            {b.category ? (
              <span className="bcard-meta">
                <Icon name={iconOf(b.category.icon)} size={15} />
                <span>{catLabel(locale, b.category, b.category_other)}</span>
              </span>
            ) : null}
            {place ? (
              <span className="bcard-meta">
                <MapPin size={15} aria-hidden="true" />
                <span>{place}</span>
              </span>
            ) : null}
          </span>
        </span>
        <span className="lcard-tags">
          <span className={`chip-x bcard-status ${reviewed ? 'green' : ''}`}>
            {reviewed ? <BadgeCheck size={14} aria-hidden="true" /> : null}
            {reviewed ? t('dir2.reviewedTag') : t('dir2.notReviewed')}
          </span>
          {halalChips(b).map((h) => (
            <span key={h} className="chip-x">
              {t(`uiDir.halalChip.${h}`)}
            </span>
          ))}
        </span>
        {withDesc && desc ? <span className="lcard-desc">{desc}</span> : null}
        {b.services.length > 0 ? (
          <span className="bcard-meta">
            <Package size={15} aria-hidden="true" />
            <span>{b.services.slice(0, 3).join(' · ')}</span>
          </span>
        ) : null}
      </Link>
      <div className="bcard-foot">
        <Link href={`/directory/${b.slug}`} className="btn btn-secondary" aria-label={`${t('dirx.viewProfile')}: ${b.name}`}>
          {t('dirx.viewProfile')}
        </Link>
        {b.accepting_requests ? (
          <Link href={`/directory/${b.slug}?message=1`} className="btn btn-primary" aria-label={`${t('dirx.message')}: ${b.name}`}>
            <MessageSquare size={16} aria-hidden="true" />
            {t('dirx.message')}
          </Link>
        ) : (
          <span className="bcard-busy">{t('uiDir.busy')}</span>
        )}
      </div>
    </article>
  );
}
