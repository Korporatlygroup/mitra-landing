import { getFormatter, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import HalalDeclarationCard from '@/components/directory/HalalDeclarationCard';
import ProfileLayout from '@/components/public/ProfileLayout';
import Icon from '@/components/ui/Icon';
import { initialsOf, paletteFor } from '@/components/ui/Tag';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { catLabel } from '@/lib/category';
import { halalChips } from '@/lib/halal';
import type { CategoryRow } from '@/lib/category-ui';
import { placeText } from '@/lib/place';
import { LINK_KINDS, safeLinkHref, whatsappHref, type ListingLinks } from '@/lib/links';
import type { HalalDeclaration, ReviewedClaim, ServiceDetail } from '@/server/services/directory';

export interface PublicProduct {
  id: string;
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
}: {
  data: ListingViewData;
  locale: string;
  headingLevel?: 1 | 2;
  /** Buttons next to the name (the enquiry dialog on the public page). */
  actions?: ReactNode;
  back?: ReactNode;
  /** Published reviews for the Reviews tab. */
  reviews?: ReactNode;
}) {
  const t = await getTranslations({ locale });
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
  const money = (cents: number) => `RM ${fmt.number(cents / 100, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const serves = data.serves_nationwide ? t('dir2.allMalaysia') : (data.serves_states ?? []).join(', ');
  const minOrders = data.service_details.filter((s) => s.min_order_qty).map((s) => `${s.min_order_qty} ${s.min_order_unit ?? ''}`.trim());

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

  const head = (
    <div style={palStyle}>
      <div className="profile-cover" aria-hidden="true" />
      <div className="profile-top">
        <div className="profile-avatar" aria-hidden="true">
          {initialsOf(data.name)}
        </div>
        <div className="profile-id">
          <span style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
            <H id="listing-name">{data.name}</H>
            {reviewed.length > 0 ? <VerifiedMark label={t('dir2.verifiedLabel')} size={24} /> : null}
          </span>
          <span className="mut" style={{ fontSize: '0.95rem' }}>
            {[cat, place].filter(Boolean).join(' · ')}
          </span>
          {data.headline ? <span style={{ fontSize: '1.0625rem', color: 'var(--text-2)' }}>{data.headline}</span> : null}
        </div>
        {actions ? <div className="profile-actions">{actions}</div> : null}
      </div>
    </div>
  );

  const overview = (
    <div className="card" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 18 }}>
      {!data.accepting_requests ? (
        <p className="banner" role="note" style={{ margin: 0 }}>
          {t('dir.busy')}
        </p>
      ) : null}
      <h2 style={{ margin: 0, fontSize: '1.25rem' }}>{t('dir.about')}</h2>
      {data.description ? <p style={{ margin: 0, whiteSpace: 'pre-line', fontSize: '1rem', lineHeight: 1.7, color: 'var(--text-2)' }}>{data.description}</p> : <p className="mut">{t('dir.noServices')}</p>}
      {data.portfolio.length > 0 ? (
        <>
          <h2 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>{t('dir.portfolio')}</h2>
          <ul className="xgrid xgrid-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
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
        </>
      ) : null}
      <h2 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>{t('dir.contact')}</h2>
      {data.phone || data.email ? (
        <dl className="dl" style={{ margin: 0 }}>
          {data.phone ? (
            <>
              <dt>{t('dir.phone')}</dt>
              <dd>{data.phone}</dd>
            </>
          ) : null}
          {data.email ? (
            <>
              <dt>{t('dir.email')}</dt>
              <dd>{data.email}</dd>
            </>
          ) : null}
        </dl>
      ) : (
        <p style={{ margin: 0 }}>{t('dir.contactInApp')}</p>
      )}
      {onlineLinks.length > 0 || data.hours ? (
        <>
          <h2 style={{ margin: '8px 0 0', fontSize: '1.25rem' }}>{t('dir.onlineTitle')}</h2>
          <dl className="dl" style={{ margin: 0 }}>
            {data.hours ? (
              <>
                <dt>{t('dir.hoursTitle')}</dt>
                <dd>{data.hours}</dd>
              </>
            ) : null}
            {onlineLinks.map((l) => (
              <div key={l.kind} style={{ display: 'contents' }}>
                <dt>{l.label}</dt>
                <dd>
                  <a href={l.href} target="_blank" rel="noopener noreferrer nofollow ugc" title={t('dir.externalNote')}>
                    {l.shown}
                  </a>
                </dd>
              </div>
            ))}
          </dl>
        </>
      ) : null}
    </div>
  );

  const products = data.products ?? [];
  const services = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {data.service_details.length === 0 && products.length === 0 ? <p className="mut">{t('dir.noServices')}</p> : null}
      <ul className="xgrid xgrid-2" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {products.map((p) => (
          <li key={p.id} className="ocard svc-card">
            <h3>{p.name}</h3>
            {p.category ? <p className="mut svc-meta">{catLabel(locale, p.category, p.category_other)}</p> : null}
            {p.description ? <p className="mut svc-desc">{p.description}</p> : null}
            <div className="svc-foot">
              {p.halal_status ? <span className="chip-x">{t(`uiDir.halalChip.${p.halal_status}`)}</span> : null}
              <span className="chip-x brand">
                {p.ask_for_quote || p.price_cents === null ? t('biz2.products.askQuote') : `${t('biz2.products.from')} ${money(p.price_cents)}${p.unit ? ` / ${p.unit}` : ''}`}
              </span>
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
            <div className="svc-foot">
              <span className="chip-x brand">{t('biz2.products.askQuote')}</span>
            </div>
          </li>
        ))}
      </ul>
      {data.service_details.length > 0 ? (
        <p className="muted" style={{ fontSize: '0.875rem', margin: 0 }}>
          {t('dir.statedByBusiness')}
        </p>
      ) : null}
    </div>
  );

  const reviewsPanel = (
    <div className="card" style={{ padding: 26, display: 'flex', flexDirection: 'column', gap: 10 }}>
      {reviews ?? (
        <>
          <strong style={{ fontSize: '1.1rem' }}>{t('dir2.noReviews')}</strong>
          <span className="mut" style={{ lineHeight: 1.6 }}>
            {t('dir2.noReviewsSub')}
          </span>
        </>
      )}
    </div>
  );

  const aside = (
    <>
      <div className="card" style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 12 }} data-testid="review-wording">
        {reviewed.length > 0 ? (
          <>
            <strong style={{ fontSize: '1rem' }}>{t('dir2.reviewedHeading')}</strong>
            {reviewed.map((c) => (
              <span key={c.claim_type} className="checkrow">
                <Icon name="check" size={18} stroke={2.6} />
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
        <span className="mut" style={{ fontSize: '0.8125rem', lineHeight: 1.5, ...(reviewed.length > 0 ? { borderTop: '1px solid #f3ebdc', paddingTop: 10 } : {}) }}>
          {t('dir.reviewLimit')} {t('dir2.reviewNote')}
        </span>
      </div>
      {data.halal || data.product_halal || data.product_non_halal ? <HalalDeclarationCard halal={data.halal ?? null} items={halalShown.filter((h) => h === 'some_halal' || h === 'some_non_halal')} locale={locale} /> : null}
      <div className="card" style={{ padding: 22 }}>
        {cats.length > 1 ? (
          <div className="row">
            <span className="mut" style={{ flex: 'none' }}>{t('uiDir.categories')}</span>
            <span style={{ textAlign: 'right' }}>{cats.join(', ')}</span>
          </div>
        ) : null}
        {halalShown.includes('unspecified') ? (
          <div className="row">
            <span className="mut" style={{ flex: 'none' }}>{t('uiDir.halal')}</span>
            <span style={{ textAlign: 'right' }}>{t('uiDir.halalNotSpecified')}</span>
          </div>
        ) : null}
        {serves ? (
          <div className="row">
            <span className="mut" style={{ flex: 'none' }}>{t('dir2.detailServes')}</span>
            <span style={{ textAlign: 'right' }}>{serves}</span>
          </div>
        ) : null}
        {minOrders.length > 0 ? (
          <div className="row">
            <span className="mut" style={{ flex: 'none' }}>{t('dir2.detailSmallest')}</span>
            <span style={{ textAlign: 'right' }}>{minOrders[0]}</span>
          </div>
        ) : null}
        <div className="row">
          <span className="mut" style={{ flex: 'none' }}>{t('dir2.detailLocation')}</span>
          <span style={{ textAlign: 'right' }}>{t('dir2.areaOnly', { place: place || cat })}</span>
        </div>
      </div>
    </>
  );

  return (
    <article className="wide profile" aria-labelledby="listing-name">
      {back}
      <ProfileLayout
        head={head}
        aside={aside}
        tabsLabel={t('dir2.tabsLabel')}
        tabs={[
          { key: 'overview', label: t('dir2.tabOverview'), panel: overview },
          { key: 'services', label: t('dir2.tabServices'), panel: services },
          { key: 'reviews', label: t('dir2.tabReviews'), panel: reviewsPanel },
        ]}
      />
    </article>
  );
}
