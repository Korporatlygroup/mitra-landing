import { BadgeCheck, Building2, CalendarDays, Clock, ExternalLink, Share2, Globe, Grid2x2, Leaf, Mail, MapPin, MessageCircle, Package, Phone, Truck, type LucideIcon } from 'lucide-react';
import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import HalalDeclarationCard from '@/components/directory/HalalDeclarationCard';
import GalleryGrid from '@/components/business/GalleryGrid';
import ShareButton from '@/components/business/ShareButton';
import ProjectCard from '@/components/market/ProjectCard';
import Icon from '@/components/ui/Icon';
import { initialsOf, paletteFor } from '@/components/ui/Tag';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { catLabel } from '@/lib/category';
import { halalChips } from '@/lib/halal';
import { iconOf, type CategoryRow } from '@/lib/category-ui';
import { priceLabel, type MarketMedia } from '@/lib/market';
import { placeText } from '@/lib/place';
import { Link } from '@/i18n/navigation';
import { LINK_KINDS, safeLinkHref, whatsappHref, type ListingLinks } from '@/lib/links';
import type { HalalDeclaration, ReviewedClaim, ServiceDetail } from '@/server/services/directory';
import type { MediaIds } from '@/server/services/listing-media';

export interface PublicProduct {
  id: string;
  /** product, service, or project (a piece of recent work with photos). */
  kind?: 'product' | 'service' | 'project';
  price_from?: boolean;
  availability?: 'available' | 'made_to_order' | 'limited' | null;
  project_date?: string | null;
  /** Photos, cover first. */
  media?: { id: string; alt: string | null }[];
  name: string;
  description: string | null;
  unit: string | null;
  price_cents: number | null;
  ask_for_quote: boolean;
  min_order: number | null;
  category?: CategoryRow | null;
  category_other?: string | null;
  /** Self-declared, food products only; null when not specified. */
  halal_status?: 'halal' | 'non_halal' | null;
}

export interface ListingViewData {
  slug?: string;
  name: string;
  category: CategoryRow | null;
  /** Up to three, main one first. */
  categories?: CategoryRow[];
  country?: string;
  region?: string | null;
  halal?: HalalDeclaration | null;
  category_other?: string | null;
  product_halal?: boolean;
  product_non_halal?: boolean;
  state: string | null;
  district: string | null;
  headline: string | null;
  description: string | null;
  phone: string | null;
  email: string | null;
  links?: ListingLinks | null;
  hours?: string | null;
  reviewed: ReviewedClaim[];
  accepting_requests: boolean;
  published_at?: string | null;
  service_details: ServiceDetail[];
  portfolio: { title: string; description: string | null; category_slug?: string | null; category?: CategoryRow | null; category_other?: string | null; project_date?: string | null }[];
  serves_nationwide?: boolean;
  serves_states?: string[];
  products?: PublicProduct[];
}

/** The public business profile. Used by the public page, the owner preview and the moderation review. Never shows a street address. */
export default async function ListingView({
  data,
  locale,
  headingLevel = 1,
  actions,
  back,
  reviews,
  media,
  preview,
  updates,
}: {
  /** "Business Updates" (the business's published posts); left out when there are none. */
  updates?: ReactNode;
  data: ListingViewData;
  locale: string;
  headingLevel?: 1 | 2;
  /** Buttons next to the name (the enquiry dialog on the public page). */
  actions?: ReactNode;
  back?: ReactNode;
  /** Published reviews; the section is left out when there are none. */
  reviews?: ReactNode;
  /** Ids of the logo, cover image and gallery photos to show (approved ones on the public page). */
  media?: MediaIds;
  /** Owner preview: the buttons are shown but inert, and images still waiting for approval are marked. `pendingIds` are those images. */
  preview?: { pendingIds: string[] };
}) {
  const t = await getTranslations({ locale });
  const tm = await getTranslations({ locale, namespace: 'mkt' });
  const tu = await getTranslations({ locale, namespace: 'biz2.products' });
  const fmt = await getFormatter({ locale });
  const msgCategory = (slug: string) => (t.has(`categories.${slug}`) ? t(`categories.${slug}`) : slug);
  const H = headingLevel === 1 ? 'h1' : 'h2';
  const place = placeText(locale, data);
  const reviewed = data.reviewed.filter((c) => c.decided_at);
  const pal = paletteFor(data.slug ?? data.name);
  const palStyle = { ['--c1' as string]: pal.c1, ['--c2' as string]: pal.c2, ['--tint' as string]: pal.tint };
  const cat = data.category ? catLabel(locale, data.category, data.category_other) : '';
  const cats = (data.categories ?? []).map((c) => catLabel(locale, c, data.category_other));
  const halalShown = halalChips(data);
  const serves = data.serves_nationwide ? t('dir2.allMalaysia') : (data.serves_states ?? []).join(', ');
  const minOrders = data.service_details.filter((s) => s.min_order_qty).map((s) => `${s.min_order_qty} ${s.min_order_unit ?? ''}`.trim());
  const leadTimes = data.service_details.map((s) => s.lead_time_days).filter((n): n is number => n !== null && n !== undefined);
  const hours = data.hours?.trim() ?? '';
  const longHours = hours.length > 60 || hours.includes('\n');
  const imageUrl = (id: string) => `/api/v1/listing-media/${id}`;

  // Only well-formed https links to the expected hosts are rendered; anything else is dropped silently.
  const labelOf: Record<string, string> = {
    whatsapp: t('dir.whatsappLabel'), website: t('dir.websiteLabel'), facebook: t('dir.facebookLabel'), instagram: t('dir.instagramLabel'),
    tiktok: t('dir.tiktokLabel'), linkedin: t('dir.linkedinLabel'), youtube: t('dir.youtubeLabel'), google_maps: t('dir.mapsLabel'),
  };
  const onlineLinks: { kind: string; label: string; href: string; shown: string }[] = [];
  const wa = whatsappHref(data.links?.whatsapp);
  if (wa) onlineLinks.push({ kind: 'whatsapp', label: labelOf.whatsapp!, href: wa, shown: data.links!.whatsapp! });
  for (const kind of LINK_KINDS) {
    const href = safeLinkHref(kind, data.links?.[kind]);
    if (href) onlineLinks.push({ kind, label: labelOf[kind]!, href, shown: href.replace(/^https:\/\/(www\.)?/, '').replace(/\/$/, '') });
  }

  const website = onlineLinks.find((l) => l.kind === 'website');
  const social = onlineLinks.filter((l) => l.kind !== 'website' && l.kind !== 'whatsapp');
  const whatsapp = onlineLinks.find((l) => l.kind === 'whatsapp');
  const gallery = media?.gallery ?? [];
  const pending = new Set(preview?.pendingIds ?? []);

  const head = (
    <header className="card pf-head" style={palStyle}>
      {media?.banner ? (
        // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
        <img className="pf-cover" src={imageUrl(media.banner)} alt={t('dirx.bannerAlt', { name: data.name })} width={1200} height={300} />
      ) : (
        <div className="pf-cover" aria-hidden="true" />
      )}
      {media?.banner && pending.has(media.banner) ? <span className="tag t-gold pf-pend">{t('dirx.previewCoverWaiting')}</span> : null}
      <div className="pf-top">
        {media?.logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
          <img className="pf-logo" src={imageUrl(media.logo)} alt={t('dirx.logoAlt', { name: data.name })} width={112} height={112} />
        ) : (
          <div className="pf-logo" aria-hidden="true">
            {initialsOf(data.name)}
          </div>
        )}
        <div className="profile-id">
          <span className="pf-name">
            <H id="listing-name">{data.name}</H>
            {reviewed.length > 0 ? <VerifiedMark label={t('dir2.verifiedLabel')} size={24} /> : null}
          </span>
          <span className="pf-sub">
            {cat ? (
              <span>
                <Icon name={iconOf(data.category?.icon)} size={16} />
                {cat}
              </span>
            ) : null}
            {place ? (
              <span>
                <MapPin size={16} aria-hidden="true" />
                {place}
              </span>
            ) : null}
          </span>
          {data.headline ? <span className="pf-headline">{data.headline}</span> : null}
          {media?.logo && pending.has(media.logo) ? <span className="tag t-gold pf-pend-logo">{t('dirx.previewLogoWaiting')}</span> : null}
        </div>
        {actions || data.slug || preview ? (
          <div className="profile-actions">
            {preview ? (
              <>
                <span className="btn btn-primary pf-inert" aria-disabled="true">
                  <Icon name="message" size={18} />
                  {t('dir2.messageBusiness')}
                </span>
                <span className="btn btn-secondary pf-inert" aria-disabled="true">
                  {t('dir2.send')}
                </span>
              </>
            ) : null}
            {actions}
            {website ? (
              <a className="btn btn-secondary" href={website.href} target="_blank" rel="noopener noreferrer nofollow ugc">
                <Globe size={16} aria-hidden="true" />
                {t('dirx.visitWebsite')}
              </a>
            ) : null}
            {actions ? <ShareButton title={data.name} /> : null}
            {preview ? (
              <span className="btn btn-secondary pf-inert" aria-disabled="true">
                <Share2 size={16} aria-hidden="true" />
                {t('dirx.share')}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>
    </header>
  );

  const all = data.products ?? [];
  const products = all.filter((p) => p.kind !== 'project');
  const projects = all.filter((p) => p.kind === 'project');
  const itemCount = products.length + data.service_details.length;
  const monthOf = (d: string) => fmt.dateTime(new Date(`${d.slice(0, 10)}T00:00:00Z`), { month: 'long', year: 'numeric', timeZone: 'UTC' });

  const main = (
    <div className="pf-main">
      {!data.accepting_requests ? (
        <p className="banner" role="note" style={{ margin: 0 }}>
          {t('dir.busy')}
        </p>
      ) : null}
      {data.description ? (
        <section className="card pf-card" aria-labelledby="pf-about">
          <h2 id="pf-about">{t('dir.about')}</h2>
          <p className="pf-text">{data.description}</p>
        </section>
      ) : null}

      {updates}

      {itemCount > 0 ? (
        <section className="card pf-card" aria-labelledby="pf-offer">
          <div className="pf-card-head">
            <h2 id="pf-offer">{t('dirx.offer')}</h2>
            <span className="mut">{t('dirx.items', { n: itemCount })}</span>
          </div>
          <ul className="pf-grid">
            {products.map((p) => (
              <li key={p.id} className="ocard svc-card mk-offer">
                {p.media && p.media.length > 0 ? (
                  <Link href={`/marketplace/${p.id}`} className="mk-offer-img" tabIndex={-1} aria-hidden="true">
                    {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
                    <img src={`/api/v1/market-media/${p.media[0]!.id}`} alt="" width={480} height={360} loading="lazy" decoding="async" />
                  </Link>
                ) : null}
                <h3>
                  <Link href={`/marketplace/${p.id}`}>{p.name}</Link>
                </h3>
                {p.category ? <p className="mut svc-meta">{catLabel(locale, p.category, p.category_other)}</p> : null}
                {p.description ? <p className="mut svc-desc">{p.description}</p> : null}
                <div className="svc-foot">
                  {p.halal_status ? <span className="chip-x">{t(`uiDir.halalChip.${p.halal_status}`)}</span> : null}
                  <span className="chip-x brand">{priceLabel({ price_cents: p.price_cents, price_from: p.price_from, ask_for_quote: p.ask_for_quote, unit: p.unit }, locale, tm, tu).text}</span>
                  {p.availability ? <span className="chip-x">{tm(`avail.${p.availability}`)}</span> : null}
                  {p.min_order ? <span className="chip-x">{t('biz2.products.minOrder', { n: p.min_order })}</span> : null}
                </div>
              </li>
            ))}
            {data.service_details.map((s, i) => (
              <li key={`${s.name}-${i}`} className="ocard svc-card">
                <h3>{s.name}</h3>
                {s.category_other ? <p className="mut svc-meta">{t('uiDir.otherTag', { name: s.category_other })}</p> : null}
                {s.description ? <p className="mut svc-desc">{s.description}</p> : null}
                <p className="mut svc-meta">
                  {[
                    s.nationwide ? t('dir.allMalaysia') : s.areas.join(', '),
                    s.min_order_qty ? `${t('dir.minOrder')}: ${s.min_order_qty} ${s.min_order_unit ?? ''}`.trim() : null,
                    s.lead_time_days !== null && s.lead_time_days !== undefined ? `${t('dir.leadTime')}: ${t('dir.days', { n: s.lead_time_days })}` : null,
                    s.capacity_note ? `${t('dir.capacity')}: ${s.capacity_note}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </li>
            ))}
          </ul>
          {data.service_details.length > 0 ? <p className="pf-note">{t('dir.statedByBusiness')}</p> : null}
        </section>
      ) : null}

      {gallery.length > 0 ? (
        <section className="card pf-card" aria-labelledby="pf-gallery" id="gallery">
          <div className="pf-card-head">
            <h2 id="pf-gallery">{t('dirx.gallerySection')}</h2>
            <span className="mut">{t('dirx.items', { n: gallery.length })}</span>
          </div>
          <GalleryGrid ids={gallery} name={data.name} pendingIds={[...pending]} />
        </section>
      ) : null}

      {data.portfolio.length > 0 || projects.length > 0 ? (
        <section className="card pf-card" aria-labelledby="pf-work" id="work">
          <h2 id="pf-work">{t('dirx.work')}</h2>
          <ul className="pf-grid">
            {projects.map((p) => (
              <li key={p.id} className="ocard svc-card mk-offer">
                <ProjectCard
                  title={p.name}
                  meta={[p.category ? catLabel(locale, p.category, p.category_other) : null, p.project_date ? monthOf(p.project_date) : null].filter(Boolean).join(' · ')}
                  description={p.description}
                  media={(p.media ?? []).map((m, i): MarketMedia => ({ id: m.id, alt: m.alt, cover: i === 0 }))}
                />
              </li>
            ))}
            {data.portfolio.map((p, i) => (
              <li key={`${p.title}-${i}`} className="ocard svc-card">
                <h3>{p.title}</h3>
                {p.category_slug || p.project_date ? (
                  <p className="mut svc-meta">
                    {[
                      p.category ? catLabel(locale, p.category, p.category_other) : p.category_slug ? msgCategory(p.category_slug) : null,
                      p.project_date ? fmt.dateTime(new Date(`${p.project_date}T00:00:00Z`), { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                ) : null}
                {p.description ? <p className="svc-desc">{p.description}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {reviews ? <div className="card pf-card">{reviews}</div> : null}
    </div>
  );

  const row = (RowIcon: LucideIcon, label: string, value: ReactNode) => (
    <div className="pf-row">
      <dt>
        <RowIcon size={18} aria-hidden="true" />
        {label}
      </dt>
      <dd>{value}</dd>
    </div>
  );

  const aside = (
    <aside className="pf-aside">
      {data.phone || data.email || website || whatsapp || social.length > 0 ? (
        <section className="card pf-card pf-contact" aria-labelledby="pf-contact">
          <h2 id="pf-contact">{t('dirx.contactTitle')}</h2>
          <div className="pf-contact-actions">
            {website ? (
              <a className="btn btn-secondary" href={website.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={t('dir.externalNote')}>
                <Globe size={18} aria-hidden="true" />
                <span>{website.shown}</span>
              </a>
            ) : null}
            {whatsapp ? (
              <a className="btn btn-secondary" href={whatsapp.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={t('dir.externalNote')}>
                <MessageCircle size={18} aria-hidden="true" />
                <span>{t('dirx.whatsappBusiness')}: {whatsapp.shown}</span>
              </a>
            ) : null}
            {data.phone ? (
              <a className="btn btn-secondary" href={`tel:${data.phone.replace(/[^+\d]/g, '')}`}>
                <Phone size={18} aria-hidden="true" />
                <span>{data.phone}</span>
              </a>
            ) : null}
            {data.email ? (
              <a className="btn btn-secondary" href={`mailto:${data.email}`}>
                <Mail size={18} aria-hidden="true" />
                <span>{data.email}</span>
              </a>
            ) : null}
          </div>
          {social.length > 0 ? (
            <>
              <h3 className="pf-sub-h">{t('dirx.socialTitle')}</h3>
              <ul className="pf-social">
                {social.map((l) => (
                  <li key={l.kind}>
                    <a className="chip-x pf-social-link" href={l.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={t('dir.externalNote')}>
                      {l.label}
                      <ExternalLink size={13} aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}
      <section className="card pf-card" aria-labelledby="pf-info">
        <h2 id="pf-info">{t('dirx.info')}</h2>
        <dl className="pf-rows">
          {hours
            ? row(Clock,
                t('dirx.hours'),
                longHours ? (
                  <details className="pf-hours">
                    <summary>{t('dirx.allHours')}</summary>
                    <span className="pf-pre">{hours}</span>
                  </details>
                ) : (
                  hours
                ),
              )
            : null}
          {place ? row(MapPin, t('dirx.location'), t('dir2.areaOnly', { place })) : null}
          {serves ? row(Truck, t('dirx.serves'), serves) : null}
          {leadTimes.length > 0 ? row(CalendarDays, t('dirx.leadTime'), t('dir.days', { n: Math.min(...leadTimes) })) : null}
          {minOrders.length > 0 ? row(Package, t('dirx.minOrder'), minOrders[0]) : null}
          {cats.length > 1 ? row(Grid2x2, t('dirx.categories'), cats.join(', ')) : null}
          {halalShown.includes('unspecified') ? row(Leaf, t('uiDir.halal'), t('uiDir.halalNotSpecified')) : null}
          {data.published_at ? row(Building2, t('dirx.listedSince'), fmt.dateTime(new Date(data.published_at), { month: 'long', year: 'numeric', timeZone: 'UTC' })) : null}
        </dl>
        {!data.phone && !data.email && !website && !whatsapp ? <p className="pf-note">{t('dir.contactInApp')}</p> : null}
      </section>
      <div className="card pf-card" data-testid="review-wording">
        {reviewed.length > 0 ? (
          <>
            <strong>{t('dir2.reviewedHeading')}</strong>
            {reviewed.map((c) => (
              <span key={c.claim_type} className="checkrow">
                <BadgeCheck size={18} aria-hidden="true" />
                <span>
                  {t('preview.reviewedOn', {
                    date: fmt.dateTime(new Date(c.decided_at as string), { dateStyle: 'medium', timeZone: 'UTC' }),
                    scope: t(`claimScope.${c.claim_type}`),
                  })}
                </span>
              </span>
            ))}
          </>
        ) : null}
        <span className="pf-note">
          {t('dir.reviewLimit')} {t('dir2.reviewNote')}
        </span>
      </div>
      {data.halal || data.product_halal || data.product_non_halal ? <HalalDeclarationCard halal={data.halal ?? null} items={halalShown.filter((h) => h === 'some_halal' || h === 'some_non_halal')} locale={locale} /> : null}
    </aside>
  );

  return (
    <article className="wide profile" aria-labelledby="listing-name">
      {back}
      {head}
      <div className="pf-cols">
        {main}
        {aside}
      </div>
    </article>
  );
}
