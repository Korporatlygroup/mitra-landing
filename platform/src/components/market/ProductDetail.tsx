import { Clock, MapPin, Package, ShieldCheck, Truck } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import ShareButton from '@/components/business/ShareButton';
import EnquiryDialog from '@/components/public/EnquiryDialog';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { Link } from '@/i18n/navigation';
import { catLabel } from '@/lib/category';
import { priceLabel, type MarketDetail } from '@/lib/market';
import { placeText } from '@/lib/place';
import MarketCardView from './MarketCardView';
import ProductGallery from './ProductGallery';
import SaveListingButton from './SaveListingButton';

/**
 * One listing as a buyer sees it: photos with zoom, the name and an honest price (fixed, "from", or "request quotation"), what is on offer
 * (availability, minimum order, lead time, delivery), the description, structured specifications, the supplier (with a verification check
 * only where INOK has approved a review), related offerings, and the actions: message the supplier, request a quotation (both start the
 * existing conversation, prefilled with this item), save, and share. There is no checkout: INOK does not take payment.
 * `preview` shows the same page to the owner before it is approved (the actions are visible but this is not the public page).
 */
export default async function ProductDetail({
  item,
  locale,
  signedIn,
  saved,
  savedIds = [],
  buyerOrgs,
  askOpen = false,
  preview,
}: {
  item: MarketDetail;
  locale: string;
  signedIn: boolean;
  saved: boolean;
  savedIds?: string[];
  buyerOrgs: { id: string; name: string }[];
  askOpen?: boolean;
  preview?: { banner: ReactNode };
}) {
  const tm = await getTranslations({ locale, namespace: 'mkt' });
  const tu = await getTranslations({ locale, namespace: 'biz2.products' });
  const th = await getTranslations({ locale, namespace: 'dir2' });
  const tn = await getTranslations({ locale, namespace: 'uiDir' });
  const price = priceLabel(item, locale, tm, tu);
  const place = placeText(locale, item.supplier);
  const catName = item.category ? catLabel(locale, item.category, item.category_other) : null;
  const sup = item.supplier;
  const accepting = item.supplier_detail.accepting_requests;
  const returnPath = `/marketplace/${item.id}`;
  const isService = item.kind === 'service';
  const facts: { icon: ReactNode; label: string; value: string }[] = [
    ...(item.availability ? [{ icon: <Package size={18} aria-hidden="true" />, label: tm('detail.availability'), value: tm(`avail.${item.availability}`) }] : []),
    ...(item.min_order && !isService ? [{ icon: <Package size={18} aria-hidden="true" />, label: tm('detail.moq'), value: String(item.min_order) }] : []),
    ...(item.lead_time_days !== null ? [{ icon: <Clock size={18} aria-hidden="true" />, label: tm(isService ? 'detail.leadService' : 'detail.lead'), value: item.lead_time_days === 0 ? tm('detail.leadNow') : tm('detail.days', { n: item.lead_time_days }) }] : []),
    ...(item.delivery_note && !isService ? [{ icon: <Truck size={18} aria-hidden="true" />, label: tm('detail.delivery'), value: item.delivery_note }] : []),
    ...(item.halal_status ? [{ icon: <ShieldCheck size={18} aria-hidden="true" />, label: tn('halal'), value: tn(`halalChip.${item.halal_status}`) }] : []),
  ];
  return (
    <div className="wide mk-detail">
      {preview?.banner}
      <nav className="mk-crumbs" aria-label={tm('detail.crumbs')}>
        {preview ? <span>{tm('title')}</span> : <Link href="/marketplace">{tm('title')}</Link>}
        <span aria-hidden="true">/</span>
        <span>{item.name}</span>
      </nav>

      <div className="mk-detail-grid">
        <div className="mk-detail-media">
          {item.media.length > 0 ? (
            <ProductGallery media={item.media} name={item.name} />
          ) : (
            <div className="mk-gal-empty">
              <Icon name={isService ? 'settings' : 'box'} size={48} stroke={1.4} />
              <span className="mut">{tm('detail.noPhotos')}</span>
            </div>
          )}
        </div>

        <div className="mk-detail-info">
          <p className="mk-kind-line">
            <span className="mk-kind">{tm(`kindName.${item.kind}`)}</span>
            {catName ? <span className="mut">{catName}</span> : null}
          </p>
          <h1>{item.name}</h1>
          <div className="mk-price-box" data-state={price.state}>
            <strong className="mk-price-big">{price.text}</strong>
            <span className="mk-price-note">{tm(`detail.priceNote.${price.state}`)}</span>
          </div>
          {facts.length > 0 ? (
            <dl className="mk-facts">
              {facts.map((f) => (
                <div key={f.label}>
                  <dt>
                    {f.icon}
                    {f.label}
                  </dt>
                  <dd>{f.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}

          {preview ? (
            <div className="mk-actions">
              <button type="button" className="btn btn-primary" disabled>
                {tm('detail.message')}
              </button>
              <button type="button" className="btn btn-secondary" disabled>
                {tm('detail.quote')}
              </button>
            </div>
          ) : (
          <div className="mk-actions">
            <EnquiryDialog
              slug={sup.slug}
              name={sup.name}
              accepting={accepting}
              signedIn={signedIn}
              orgs={buyerOrgs}
              autoOpen={askOpen}
              messageHref={`/directory/${sup.slug}/message?product=${item.id}`}
              messageNext={`/${locale}/directory/${sup.slug}/message?product=${item.id}`}
              quoteNext={`/${locale}${returnPath}?ask=1`}
              labels={{ message: tm('detail.message'), quote: tm('detail.quote') }}
              prefill={{ topic: item.name, details: tm('detail.quoteDetails', { name: item.name }) }}
            />
          </div>
          )}
          {preview ? null : (
          <div className="mk-actions mk-actions-sub">
            <SaveListingButton id={item.id} name={item.name} saved={saved} signedIn={signedIn} returnPath={returnPath} variant="button" />
            <ShareButton title={item.name} />
          </div>
          )}
          <p className="hint mk-nopay">{tm('detail.noPayment')}</p>
        </div>
      </div>

      <div className="mk-detail-body">
        <div className="mk-detail-main">
          {item.description ? (
            <section aria-labelledby="mk-desc-h">
              <h2 id="mk-desc-h">{tm('detail.about')}</h2>
              <p className="mk-desc">{item.description}</p>
            </section>
          ) : null}
          {item.specs.length > 0 ? (
            <section aria-labelledby="mk-spec-h">
              <h2 id="mk-spec-h">{tm('detail.specs')}</h2>
              <dl className="mk-specs-list">
                {item.specs.map((s, i) => (
                  <div key={`${s.label}-${i}`}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
        </div>

        <aside className="mk-supplier" aria-labelledby="mk-sup-h">
          <h2 id="mk-sup-h">{tm('detail.supplier')}</h2>
          <div className="mk-sup-head">
            {sup.logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
              <img className="mk-sup-logo" src={`/api/v1/listing-media/${sup.logo}`} alt="" width={56} height={56} loading="lazy" />
            ) : (
              <span className="mk-sup-mono" aria-hidden="true">
                {initialsOf(sup.name)}
              </span>
            )}
            <div>
              <strong className="mk-sup-name">
                {sup.name}
                {sup.verified ? <VerifiedMark label={th('verifiedLabel')} /> : null}
              </strong>
              {place ? (
                <span className="mk-card-place">
                  <MapPin size={14} aria-hidden="true" />
                  <span>{place}</span>
                </span>
              ) : null}
            </div>
          </div>
          {item.supplier_detail.headline ? <p className="mut">{item.supplier_detail.headline}</p> : null}
          {sup.verified ? <p className="hint">{tm('detail.verifiedNote')}</p> : null}
          {!accepting ? <p className="hint">{th('busyNote')}</p> : null}
          {preview || !sup.slug ? null : (
            <Link href={`/directory/${sup.slug}`} className="btn btn-secondary">
              {tm('detail.viewProfile')}
            </Link>
          )}
        </aside>
      </div>

      {item.related.length > 0 ? (
        <section aria-labelledby="mk-rel-h" className="mk-related">
          <h2 id="mk-rel-h">{tm('detail.related')}</h2>
          <ul className="mk-grid">
            {item.related.map((r) => (
              <li key={r.id}>
                <MarketCardView item={r} locale={locale} saved={savedIds.includes(r.id)} signedIn={signedIn} returnPath={returnPath} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
