import { MapPin } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { Link } from '@/i18n/navigation';
import { catLabel } from '@/lib/category';
import { iconOf } from '@/lib/category-ui';
import { priceLabel, type MarketCard } from '@/lib/market';
import { placeText } from '@/lib/place';
import SaveListingButton from './SaveListingButton';

/**
 * One catalogue card. Every card has the same parts in the same places, so rows line up whatever the content: a photo (4:3), the name
 * (two lines at most), the price as the business set it (or "Request quotation": never an invented number), the supplier with a
 * verification check only when INOK has approved a review, and where the supplier is. The whole card is one link to the listing.
 */
export default async function MarketCardView({ item, locale, saved, signedIn, returnPath }: { item: MarketCard; locale: string; saved: boolean; signedIn: boolean; returnPath: string }) {
  const tm = await getTranslations({ locale, namespace: 'mkt' });
  const tu = await getTranslations({ locale, namespace: 'biz2.products' });
  const th = await getTranslations({ locale, namespace: 'dir2' });
  const price = priceLabel(item, locale, tm, tu);
  const place = placeText(locale, item.supplier);
  const catName = item.category ? catLabel(locale, item.category, item.category_other) : null;
  return (
    <article className="mk-card">
      <Link href={`/marketplace/${item.id}`} className="mk-card-link" aria-label={`${item.name} – ${price.text}`}>
        <span className="mk-card-img">
          {item.cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
            <img src={`/api/v1/market-media/${item.cover}`} alt={item.cover_alt ?? ''} width={480} height={360} loading="lazy" decoding="async" />
          ) : (
            <span className="mk-card-ph" aria-hidden="true">
              <Icon name={item.kind === 'service' ? 'settings' : item.category?.icon ? iconOf(item.category.icon) : 'box'} size={40} stroke={1.5} />
            </span>
          )}
          <span className="mk-card-kind">{tm(`kindName.${item.kind}`)}</span>
          {item.media_count > 1 ? <span className="mk-card-count">{tm('card.photos', { n: item.media_count })}</span> : null}
        </span>
        <span className="mk-card-body">
          {catName ? <span className="mk-card-cat">{catName}</span> : null}
          <strong className="mk-card-title">{item.name}</strong>
          <span className="mk-card-price" data-state={price.state}>
            {price.text}
          </span>
          <span className="mk-card-chips">
            {item.availability ? <span className="chip-x">{tm(`avail.${item.availability}`)}</span> : null}
            {item.min_order && item.kind === 'product' ? <span className="chip-x">{tm('card.moq', { n: item.min_order })}</span> : null}
          </span>
          <span className="mk-card-sup">
            {item.supplier.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
              <img className="mk-card-logo" src={`/api/v1/listing-media/${item.supplier.logo}`} alt="" width={28} height={28} loading="lazy" />
            ) : (
              <span className="mk-card-mono" aria-hidden="true">
                {initialsOf(item.supplier.name)}
              </span>
            )}
            <span className="mk-card-supname">
              {item.supplier.name}
              {item.supplier.verified ? <VerifiedMark label={th('verifiedLabel')} size={16} /> : null}
            </span>
          </span>
          {place ? (
            <span className="mk-card-place">
              <MapPin size={14} aria-hidden="true" />
              <span>{place}</span>
            </span>
          ) : null}
        </span>
      </Link>
      <div className="mk-card-save">
        <SaveListingButton id={item.id} name={item.name} saved={saved} signedIn={signedIn} returnPath={returnPath} />
      </div>
    </article>
  );
}
