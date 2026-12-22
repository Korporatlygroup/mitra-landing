import { getTranslations } from 'next-intl/server';
import { initialsOf } from '@/components/ui/Tag';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { Link } from '@/i18n/navigation';
import { catLabel } from '@/lib/category';
import { halalChips } from '@/lib/halal';
import { placeText } from '@/lib/place';
import type { ListingCard } from '@/server/services/directory';

/**
 * Business listing card (directory and home): brand monogram (listings have no stored logo, and no photo is invented), name, category and
 * place, a short description, a verification check beside the name only when an approved review exists (nothing is said about an unreviewed business), the self-declared halal status (food) and two services. The card body is one link to the profile;
 * "Ask for a quote" opens the enquiry form there.
 */
export default async function BusinessCard({ b, locale, withDesc }: { b: ListingCard; locale: string; withDesc?: boolean }) {
  const t = await getTranslations({ locale });
  const place = placeText(locale, b);
  const reviewed = b.reviewed.some((c) => c.decided_at);
  const desc = b.headline || b.summary || null;
  return (
    <article className="bcard">
      <Link href={`/directory/${b.slug}`} className="lcard lcard-link">
        <span className="lcard-top">
          <span className="lcard-mono" aria-hidden="true">
            {initialsOf(b.name)}
          </span>
          <span style={{ minWidth: 0 }}>
            <strong className="lcard-name">
              {b.name}
              {reviewed ? <VerifiedMark label={t('dir2.verifiedLabel')} /> : null}
            </strong>
            <span className="lcard-sub">{b.category ? catLabel(locale, b.category, b.category_other) : null}</span>
            {place ? <span className="lcard-sub">{place}</span> : null}
          </span>
        </span>
        {withDesc && desc ? <span className="lcard-desc">{desc}</span> : null}
        <span className="lcard-tags">
          {halalChips(b).map((h) => (
            <span key={h} className="chip-x">
              {t(`uiDir.halalChip.${h}`)}
            </span>
          ))}
          {b.services.slice(0, 2).map((s) => (
            <span key={s} className="chip-x">
              {s}
            </span>
          ))}
        </span>
        <span className="dcard-go">{t('uiDir.viewBusiness')}</span>
      </Link>
      {b.accepting_requests ? (
        <Link href={`/directory/${b.slug}?ask=1`} className="btn btn-secondary bcard-ask" aria-label={`${t('dir2.send')}: ${b.name}`}>
          {t('dir2.send')}
        </Link>
      ) : (
        <span className="bcard-busy">{t('uiDir.busy')}</span>
      )}
    </article>
  );
}
