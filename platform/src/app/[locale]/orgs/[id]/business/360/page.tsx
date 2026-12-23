import type { ReactNode } from 'react';
import { getFormatter, getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import { withdrawListingAction } from '../listing/actions';
import { classifyByTurnover, smeSectorOf } from '@/lib/sme-class';
import BrandingEditor from '@/components/business/BrandingEditor';
import AvatarEditor from '@/components/settings/AvatarEditor';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { completeness } from '@/lib/business-ui';
import { catLabel } from '@/lib/category';
import { pageTitle } from '@/lib/metadata';
import { requireBusinessContext } from '@/server/business-context';
import { listOrgProducts } from '@/server/services/biz-products';
import { GALLERY_KINDS, myAvatarExists, ownerMedia, slotState } from '@/server/services/listing-media';
import { getOwnerListing } from '@/server/services/directory';
import { helpUi } from '@/content/help/ui';
import { getGovProfile, type GovProfile } from '@/server/services/gov';
import { getBusinessPrivate, getBusinessProfile, getRepresentative, getVerificationSummary, listCategories } from '@/server/services/verification';

/** Brand names are the same in every language. */
const LINK_BRANDS: Record<string, string> = { whatsapp: 'WhatsApp', facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', linkedin: 'LinkedIn', youtube: 'YouTube', google_maps: 'Google Maps' };

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'b360.title');
}

type Visibility = 'public' | 'private' | 'matching';
interface Row {
  label: string;
  value: ReactNode;
  vis: Visibility;
}

/**
 * Business details: everything the business has told INOK, in one read-only page, grouped by topic. Each line says whether it is
 * shown on the public profile, kept private (INOK reviewers and your team only), or used privately to recommend assistance.
 * One primary action edits the details; each section links to the one form that holds it (no two buttons open the same form).
 */
export default async function BusinessDetailsPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requireBusinessContext(locale, id, '/360');
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const u = (k: string, v?: Record<string, string | number>) => t(`uiBiz.details.${k}`, v);
  const base = `/orgs/${id}/business`;
  const canAssist = ctx.perms.has('assist:manage');

  const [claims, listing, products, profile, categories, priv, rep, gov, media, hasAvatar] = await Promise.all([
    getVerificationSummary(db, id),
    getOwnerListing(db, id),
    ctx.canEdit ? listOrgProducts(db, id) : Promise.resolve([]),
    getBusinessProfile(db, id),
    listCategories(db),
    ctx.canEdit ? getBusinessPrivate(db, id) : Promise.resolve(null),
    getRepresentative(db, id),
    canAssist ? getGovProfile(db, id) : Promise.resolve(null),
    ctx.canEdit ? ownerMedia(db, id) : Promise.resolve([]),
    ctx.canEdit ? myAvatarExists(db) : Promise.resolve(false),
  ]);
  const g: GovProfile | null = gov?.ok && gov.data.version >= 1 ? gov.data : null;
  const draft = listing?.draft ?? {};
  const cat = categories.find((c) => c.id === profile?.category_id);
  const approved = claims.filter((c) => c.status === 'approved');
  const needsInfo = claims.some((c) => c.status === 'needs_info');
  const liveProducts = products.filter((p) => p.status === 'live').length;
  const listingLive = listing?.live_status === 'published';
  const services = draft.services ?? [];
  const links = Object.entries(draft.links ?? {}).filter(([, v]) => Boolean(v)) as [string, string][];
  const businessName = profile?.business_name ?? ctx.org.name;

  const logoSlot = slotState(media, 'logo');
  const bannerSlot = slotState(media, 'banner');
  const gallerySlots = GALLERY_KINDS.map((k) => slotState(media, k as (typeof GALLERY_KINDS)[number]));
  const pending = listing?.review_status === 'pending_review';
  const checks = [
    { key: 'profile', ok: Boolean(profile) },
    { key: 'registration', ok: Boolean(profile && (profile.registration_status === 'unregistered' || profile.ssm_number)) },
    { key: 'location', ok: Boolean(profile?.state || profile?.region) },
    { key: 'address', ok: Boolean(priv?.address_line && priv?.postcode) },
    { key: 'representative', ok: Boolean(rep?.full_name) },
    { key: 'description', ok: (draft.description?.length ?? 0) >= 30 && (draft.headline?.length ?? 0) >= 10 },
    { key: 'branding', ok: Boolean(logoSlot.waiting || (logoSlot.live && !logoSlot.removing)) },
    { key: 'links', ok: links.length > 0 },
    { key: 'products', ok: liveProducts > 0 || services.length > 0 },
    { key: 'verified', ok: approved.length > 0 },
    { key: 'published', ok: listingLive },
  ];
  const score = completeness(checks);
  const missing = checks.filter((c) => !c.ok).slice(0, 3);
  const missingHref: Record<string, string> = {
    profile: `${base}/onboarding?step=1`, registration: `${base}/onboarding?step=2`, location: `${base}/onboarding?step=3`, address: `${base}/onboarding?step=3`,
    branding: '#branding', representative: `${base}/onboarding?step=4`, description: `${base}/listing#sec-about`, links: `${base}/listing#sec-online`, products: `${base}/products?new=1`,
    verified: `${base}/verification`, published: `${base}/listings`,
  };

  const none = <span className="mut">{u('notAdded')}</span>;
  const list = (xs: string[]) => (xs.length ? xs.join(', ') : none);
  const regions = new Intl.DisplayNames([locale], { type: 'region' });
  const yes = (b: boolean | null | undefined) => (b === true ? u('yes') : b === false ? u('no') : none);
  const date = (d: string) => fmt.dateTime(new Date(`${d}T00:00:00Z`), { dateStyle: 'medium', timeZone: 'UTC' });
  const publicPhone = draft.show_phone && draft.public_phone ? draft.public_phone : null;
  const publicEmail = draft.show_email && draft.public_email ? draft.public_email : null;
  const areas = [...new Set(services.flatMap((s) => (s.nationwide ? [t('dir.allMalaysia')] : s.areas)))];
  const govHref = `/business-help/find?org=${id}`;

  const sales = typeof g?.annual_turnover === 'number' ? g.annual_turnover : null;
  const smeClass = classifyByTurnover(sales, smeSectorOf(g?.industries?.length ? g.industries : g?.sector ? [g.sector] : []));
  // "above" has no matching size option, so only the three SME sizes can disagree with the owner's own answer.
  const sizeDiffers = Boolean(smeClass && g?.business_size && smeClass !== g.business_size);

  const sections: { key: string; edit?: { href: string; label: string }; rows: Row[]; note?: string }[] = [
    {
      key: 'identity',
      edit: ctx.canEdit && canAssist ? { href: govHref, label: u('editIn.sales') } : undefined,
      note: sizeDiffers ? u('sizeDiffers') : undefined,
      rows: [
        { label: u('f.name'), value: businessName, vis: 'public' },
        { label: u('f.headline'), value: draft.headline || none, vis: 'public' },
        { label: u('f.size'), value: g?.business_size ? t(`gov.f.${g.business_size}`) : none, vis: 'matching' },
        { label: u('f.employees'), value: typeof g?.employees === 'number' ? fmt.number(g.employees) : none, vis: 'matching' },
        { label: u('f.sales'), value: sales === null ? none : `RM${fmt.number(sales)}`, vis: 'matching' },
        { label: u('f.smeClass'), value: smeClass ? t(`reg.sme.${smeClass}`) : none, vis: 'matching' },
      ],
    },
    {
      key: 'incorporation',
      edit: ctx.canEdit && profile?.registration_status === 'registered' ? { href: `${base}/onboarding?step=2`, label: u('editIn.details') } : undefined,
      rows: [
        { label: u('f.registered'), value: profile ? (profile.registration_status === 'registered' ? u('yes') : u('no')) : none, vis: 'private' },
        ...(profile?.registration_status === 'registered'
          ? [
              { label: u('f.ssm'), value: profile.ssm_number || none, vis: 'private' as const },
              { label: u('f.businessType'), value: profile.business_type ? t(`businessTypes.${profile.business_type}`) : none, vis: 'private' as const },
            ]
          : []),
        { label: u('f.incorporatedOn'), value: g?.incorporated_on ? date(g.incorporated_on) : g?.year_established ? String(g.year_established) : none, vis: 'matching' },
        { label: u('f.stateInc'), value: g?.state_of_incorporation || none, vis: 'matching' },
        { label: u('f.countryInc'), value: g?.country_of_incorporation ? (regions.of(g.country_of_incorporation) ?? g.country_of_incorporation) : none, vis: 'matching' },
      ],
      note: canAssist ? u('fromAssistance') : undefined,
    },
    {
      key: 'industry',
      edit: ctx.canEdit ? { href: `${base}/products`, label: u('editIn.products') } : undefined,
      rows: [
        { label: u('f.category'), value: cat ? catLabel(locale, cat, profile?.category_other) : none, vis: 'public' },
        { label: u('f.industries'), value: list((g?.industries ?? []).map((x) => t(`gov.biz.industry.${x}`))), vis: 'matching' },
        { label: u('f.services'), value: list(services.map((s) => s.name)), vis: 'public' },
        { label: u('f.products'), value: ctx.canEdit ? u('productsCount', { live: liveProducts, total: products.length }) : none, vis: 'public' },
      ],
    },
    {
      key: 'contact',
      edit: ctx.canEdit ? { href: `${base}/listing#sec-contact`, label: u('editIn.profile') } : undefined,
      rows: [
        { label: u('f.publicPhone'), value: publicPhone ?? <span className="mut">{u('hidden')}</span>, vis: 'public' },
        { label: u('f.publicEmail'), value: publicEmail ?? <span className="mut">{u('hidden')}</span>, vis: 'public' },
        { label: u('f.rep'), value: rep?.full_name ? `${rep.full_name}${rep.role_title ? ` · ${t(`repRoles.${rep.role_title}`)}` : ''}` : none, vis: 'private' },
        { label: u('f.repContact'), value: [rep?.contact_email, rep?.contact_phone].filter(Boolean).join(' · ') || none, vis: 'private' },
      ],
    },
    {
      key: 'locations',
      edit: ctx.canEdit ? { href: `${base}/onboarding?step=3`, label: u('editIn.details') } : undefined,
      rows: [
        { label: u('f.based'), value: [profile?.district, profile?.state ?? profile?.region].filter(Boolean).join(', ') || none, vis: 'public' },
        { label: u('f.address'), value: ctx.canEdit ? ([priv?.address_line, priv?.postcode].filter(Boolean).join(', ') || none) : <span className="mut">{u('hidden')}</span>, vis: 'private' },
        { label: u('f.areas'), value: list(areas), vis: 'public' },
        { label: u('f.hours'), value: draft.hours || none, vis: 'public' },
      ],
    },
    {
      key: 'online',
      edit: ctx.canEdit ? { href: `${base}/listing#sec-online`, label: u('editIn.profile') } : undefined,
      rows: [
        {
          label: u('f.links'),
          value: links.length ? (
            <ul className="biz-inline-list">
              {links.map(([k, v]) => (
                <li key={k}>
                  {LINK_BRANDS[k] ?? t('uiBiz.link.website')}: <span className="biz-break">{v}</span>
                </li>
              ))}
            </ul>
          ) : (
            none
          ),
          vis: 'public',
        },
        { label: u('f.sellsOnline'), value: yes(g?.sells_online), vis: 'matching' },
        { label: u('f.platforms'), value: list((g?.selling_platforms ?? []).map((x) => t(`gov.cond.opt.selling_platform.${x}`))), vis: 'matching' },
      ],
    },
    {
      key: 'capabilities',
      edit: ctx.canEdit ? { href: `${base}/listing#sec-offer`, label: u('editIn.profile') } : undefined,
      rows: services.length
        ? services.map((s) => ({
            label: s.name,
            value:
              [
                s.min_order_qty ? u('minOrder', { n: s.min_order_qty, unit: s.min_order_unit ?? '' }) : null,
                s.lead_time_days ? u('leadTime', { n: s.lead_time_days }) : null,
                s.capacity_note,
              ]
                .filter(Boolean)
                .join(' · ') || none,
            vis: 'public' as const,
          }))
        : [{ label: u('f.services'), value: none, vis: 'public' }],
    },
    {
      key: 'markets',
      edit: canAssist ? { href: govHref, label: u('editIn.assistance') } : undefined,
      rows: [{ label: u('f.markets'), value: list((g?.target_markets ?? []).map((c) => regions.of(c) ?? c)), vis: 'matching' }],
    },
    {
      key: 'interests',
      rows: [
        { label: u('f.interests'), value: list((g?.interests ?? []).map((x) => t(`gov.biz.interest.${x}`))), vis: 'matching' },
      ],
    },
    {
      key: 'certifications',
      rows: [
        {
          label: u('f.verified'),
          value: approved.length ? list(approved.map((c) => t(`claimTypes.${c.claim_type}`))) : <span className="mut">{u('notVerified')}</span>,
          vis: 'public',
        },
        // Two different answers, never copied into each other: the self-declared status on the public page, and the private
        // business help answer used only for matching programmes.
        { label: u('f.halalPublic'), value: t(`uiDir.halalCard.${profile?.halal_status ?? 'not_provided'}`), vis: 'public' },
        { label: u('f.halal'), value: g?.halal ? t(`gov.biz.halalStatus.${g.halal}`) : none, vis: 'matching' },
        { label: u('f.chambers'), value: list((g?.chambers ?? []).filter((c) => c !== 'none').map((x) => t(`gov.cond.opt.chamber.${x}`))), vis: 'matching' },
        { label: u('f.memberships'), value: g?.memberships_note || none, vis: 'matching' },
      ],
    },
  ];

  const visBadge = (v: Visibility) => (
    <span className={`biz-vis biz-vis-${v}`}>
      <Icon name={v === 'public' ? 'eye' : 'lock'} size={13} />
      {u(`vis.${v}`)}
    </span>
  );
  const verifiedTone = approved.length > 0 ? 'green' : needsInfo ? 'gold' : 'neutral';
  const verifiedLabel = approved.length > 0 ? t('b360.verified', { n: approved.length }) : needsInfo ? t('b360.needsInfo') : t('b360.notVerified');
  const summary = draft.description ? (draft.description.length > 220 ? `${draft.description.slice(0, 217).trimEnd()}…` : draft.description) : null;

  return (
    <div className="wide biz-details">
      <header className="bizhead">
        {logoSlot.waiting || (logoSlot.live && !logoSlot.removing) ? (
          // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
          <img className="bizhead-mono" src={`/api/v1/listing-media/${logoSlot.waiting ?? logoSlot.live}`} alt="" width={56} height={56} />
        ) : (
          <span className="bizhead-mono" aria-hidden="true">
            {initialsOf(businessName)}
          </span>
        )}
        <div className="bizhead-text">
          <h1>{t('deals.nav.businessDetails')}</h1>
          <p className="bizhead-name">{businessName}</p>
          <p><Link className="help-link" href="/help/business/business-details">{helpUi(locale).howTo}</Link></p>
          <div className="bizhead-meta">
            {cat ? <span>{catLabel(locale, cat, profile?.category_other)}</span> : null}
            {profile?.state || profile?.region ? <span>{[profile.district, profile.state ?? profile.region].filter(Boolean).join(', ')}</span> : null}
            <StatusBadge label={verifiedLabel} tone={verifiedTone} />
            <StatusBadge label={listingLive ? u('listingLive') : u('listingNotLive')} tone={listingLive ? 'green' : 'neutral'} />
          </div>
        </div>
        {ctx.canEdit ? (
          <div className="pagehead-actions">
            <Link href={`${base}/listing/preview`} className="btn btn-secondary">
              <Icon name="eye" size={18} />
              {t('dirx.previewPublic')}
            </Link>
            <Link href={`${base}/onboarding?step=1`} className="btn btn-primary">
              <Icon name="edit" size={18} />
              {u('edit')}
            </Link>
          </div>
        ) : null}
      </header>

      <div className="biz-details-top">
        <section className="acard" aria-labelledby="sum-h">
          <h2 id="sum-h" className="biz-h2">{u('summary')}</h2>
          {summary ? <p style={{ margin: 0 }}>{summary}</p> : <p className="mut" style={{ margin: 0 }}>{u('summaryNone')}</p>}
          <p className="biz-legend">
            {visBadge('public')} <span>{u('legend.public')}</span>
          </p>
          <p className="biz-legend">
            {visBadge('private')} <span>{u('legend.private')}</span>
          </p>
          <p className="biz-legend">
            {visBadge('matching')} <span>{u('legend.matching')}</span>
          </p>
        </section>
        <section className="acard" aria-labelledby="done-h">
          <div className="sechead" style={{ margin: 0 }}>
            <h2 id="done-h">{t('b360.completion')}</h2>
            <strong className="num">{score.pct}%</strong>
          </div>
          <div className="acard-bar" role="progressbar" aria-valuenow={score.pct} aria-valuemin={0} aria-valuemax={100} aria-label={t('b360.completion')}>
            <i style={{ width: `${score.pct}%` }} />
          </div>
          <p className="mut" style={{ margin: 0, fontSize: '0.875rem' }}>
            {t('b360.completionHint', { done: score.done, total: score.total })}
          </p>
          <p className="mut" style={{ margin: 0, fontSize: '0.875rem' }}>
            {missing.length === 0 ? u('tasksAllDone') : u('tasksNext', { n: missing.length })}
          </p>
        </section>
      </div>

      {ctx.canEdit && pending ? (
        <section className="acard" aria-labelledby="pend-h" data-testid="review-lock">
          <h2 id="pend-h" className="biz-h2">{t('listing.pendingTitle')}</h2>
          <p style={{ margin: 0 }}>{t('listing.pendingBody')}</p>
          <ActionForm action={withdrawListingAction} submitLabel={t('listing.withdraw')} variant="secondary">
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="orgId" value={id} />
          </ActionForm>
        </section>
      ) : null}

      {ctx.canEdit ? (
        <>
          <BrandingEditor orgId={id} name={businessName} initials={initialsOf(businessName)} logo={logoSlot} banner={bannerSlot} gallery={gallerySlots} locked={pending} />
          <AvatarEditor initials={initialsOf(ctx.session.profile.display_name || ctx.session.user.email)} hasAvatar={hasAvatar} />
        </>
      ) : null}

      <section className="acard biz-tasks" aria-labelledby="tasks-h">
        <div className="sechead" style={{ margin: 0 }}>
          <h2 id="tasks-h">{u('tasksTitle')}</h2>
          <span className="mut num">{u('tasksProgress', { done: score.done, total: score.total })}</span>
        </div>
        <ol className="biz-tasklist">
          {checks.map((c) => (
            <li key={c.key} className={c.ok ? 'is-done' : 'is-todo'}>
              <span className="biz-task-ico" aria-hidden="true">
                <Icon name={c.ok ? 'check' : 'plus'} size={16} />
              </span>
              {c.ok || !ctx.canEdit ? <span className="biz-task-text">{t(`b360.check.${c.key}.label`)}</span> : <Link className="biz-task-text" href={missingHref[c.key]!}>{t(`b360.check.${c.key}.todo`)}</Link>}
              <StatusBadge label={c.ok ? u('statusDone') : u('statusTodo')} tone={c.ok ? 'green' : 'gold'} />
            </li>
          ))}
        </ol>
      </section>

      <nav aria-label={u('sectionsLabel')} className="biz-tabs">
        {sections.map((s) => (
          <a key={s.key} href={`#d-${s.key}`} className="biz-tab">
            {u(`sec.${s.key}`)}
          </a>
        ))}
      </nav>

      <div className="biz-sections">
        {sections.map((s) => {
          const filled = s.rows.filter((r) => r.value !== none);
          const empty = s.rows.filter((r) => r.value === none);
          return (
            <section key={s.key} id={`d-${s.key}`} className="acard biz-section" aria-labelledby={`d-${s.key}-h`}>
              <div className="sechead" style={{ margin: 0 }}>
                <h2 id={`d-${s.key}-h`}>{u(`sec.${s.key}`)}</h2>
                {s.edit ? (
                  <Link href={s.edit.href} className="btn btn-secondary btn-sm biz-edit-btn">
                    <Icon name="edit" size={14} />
                    {s.edit.label}
                    <span className="sr">: {u(`sec.${s.key}`)}</span>
                  </Link>
                ) : null}
              </div>
              {filled.length > 0 ? (
                <dl className="biz-dl">
                  {filled.map((r, i) => (
                    <div key={i} className="biz-dl-row">
                      <dt>{r.label}</dt>
                      <dd>{r.value}</dd>
                      <dd className="biz-dl-vis">{visBadge(r.vis)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {empty.length > 0 ? (
                <p className="biz-empty-note">
                  <Icon name="info" size={16} />
                  <span>{u('emptyNote', { items: empty.map((r) => r.label).join(', ') })}</span>
                </p>
              ) : null}
              {s.note ? <p className="mut biz-note">{s.note}</p> : null}
            </section>
          );
        })}
      </div>
      {!canAssist ? <p className="mut">{u('noAssistAccess')}</p> : !g ? (
        <p className="banner" role="note">
          {u('assistEmpty')}
        </p>
      ) : null}
    </div>
  );
}
