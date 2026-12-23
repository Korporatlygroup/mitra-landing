import { getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import CategorySelectWithOther from '@/components/directory/OtherSpecify';
import { Field } from '@/components/Field';
import StatusChip from '@/components/StatusChip';
import Icon from '@/components/ui/Icon';
import { initialsOf } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { catLabel, OTHER_CATEGORY } from '@/lib/category';
import { categoryGroups } from '@/lib/category-ui';
import { pageTitle } from '@/lib/metadata';
import { MY_STATES } from '@/lib/schemas';
import { requireBusinessContext } from '@/server/business-context';
import { getOwnerListing, type DraftService } from '@/server/services/directory';
import { getBusinessProfile, listCategories, listCategoryGroups, listProfileCategories } from '@/server/services/verification';
import { saveListingSectionAction, submitListingAction, withdrawListingAction } from './actions';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'listing.title');
}

const MAX_SERVICES = 10;
const MAX_PORTFOLIO = 8;

export default async function ListingEditorPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requireBusinessContext(locale, id, '/listing');
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale });
  const base = `/orgs/${id}/business`;
  const canPublish = ctx.perms.has('listing:publish');

  const [profile, listing, categories, groups, profileCats] = await Promise.all([
    getBusinessProfile(db, id),
    getOwnerListing(db, id),
    listCategories(db),
    listCategoryGroups(db),
    listProfileCategories(db, id),
  ]);

  if (!profile) {
    return (
      <>
        <PageHeader title={t('listing.title')} sub={t('listing.needProfile')} />
        <EmptyState icon="store" title={t('biz.notStarted')} text={t('listing.needProfile')} action={{ href: `${base}/onboarding?step=1`, label: t('biz.next.start') }} />
      </>
    );
  }

  const catGroups = categoryGroups(locale, groups, categories);
  const chosen = profileCats.map((slug) => categories.find((c) => c.slug === slug)).filter((c) => c !== undefined);
  const draft = listing?.draft ?? {};
  const version = listing?.draft_version ?? 0;
  const review = listing?.review_status ?? 'editing';
  const live = listing?.live_status ?? 'unpublished';
  const pending = review === 'pending_review';
  const services: DraftService[] = draft.services ?? [];
  const portfolio = draft.portfolio ?? [];
  const serviceRows = Math.min(MAX_SERVICES, services.length + 1);
  const portfolioRows = Math.min(MAX_PORTFOLIO, portfolio.length + 1);
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={id} />
    </>
  );
  const sectionHidden = (key: string) => (
    <>
      {hidden}
      <input type="hidden" name="section" value={key} />
    </>
  );
  const note = listing?.review_reason;
  const u = (k: string) => t(`uiBiz.editor.${k}`);
  const cat = categories.find((c) => c.id === profile.category_id);
  const filled = {
    about: Boolean(draft.headline && draft.description),
    contact: Boolean((draft.show_phone && draft.public_phone) || (draft.show_email && draft.public_email)),
    online: Object.values(draft.links ?? {}).some(Boolean),
    offer: services.length > 0,
    work: portfolio.length > 0,
  };
  const TABS = ['about', 'contact', 'online', 'offer', 'work'] as const;
  const head = (key: (typeof TABS)[number], need: 'required' | 'optional') => (
    <div className="biz-ed-head">
      <h2 id={`sec-${key}-h`}>{u(`tab.${key}`)}</h2>
      <span className="biz-vis biz-vis-public">
        <Icon name="eye" size={13} />
        {t('uiBiz.details.vis.public')}
      </span>
      <span className={`chip-x${need === 'required' ? ' brand' : ''}`}>{u(need)}</span>
    </div>
  );

  return (
    <div className="wide biz-editor">
      <PageHeader
        title={t('listing.title')}
        sub={t('listing.intro')}
        eyebrow={t('ws.menu.profileEdit')}
        actions={
          <>
            <Link href={`${base}/listing/preview`} locale={locale} className="btn btn-secondary">
              {t('listing.preview')}
            </Link>
            {live === 'published' && listing?.slug ? (
              <Link href={`/directory/${listing.slug}`} locale={locale} className="btn btn-secondary">
                <Icon name="external" size={16} />
                {t('uiBiz.home.viewPublic')}
              </Link>
            ) : null}
          </>
        }
      />
      <section className="acard biz-identity" aria-labelledby="id-h">
        <span className="bizhead-mono" aria-hidden="true">
          {initialsOf(profile.business_name)}
        </span>
        <div className="biz-identity-text">
          <h2 id="id-h">{profile.business_name}</h2>
          <p className="mut">{[cat ? catLabel(locale, cat, profile.category_other) : null, [profile.district, profile.state ?? profile.region].filter(Boolean).join(', ')].filter(Boolean).join(' · ')}</p>
        </div>
        {ctx.canEdit ? (
          <Link href={`${base}/onboarding?step=1`} locale={locale} className="btn btn-secondary btn-sm">
            {u('changeBasics')}
          </Link>
        ) : null}
      </section>
      {ctx.canEdit ? (
        <section className="acard biz-media-link" aria-labelledby="media-h">
          <div>
            <h2 id="media-h" className="biz-h2">
              {t('dirx.brandTitle')}
            </h2>
            <p className="mut">{t('dirx.brandIntro')}</p>
          </div>
          <Link href={`${base}/360#branding`} locale={locale} className="btn btn-secondary">
            <Icon name="edit" size={16} />
            {t('dirx.brandTitle')}
          </Link>
        </section>
      ) : null}
      <section aria-labelledby="cats-h" className="acard">
        <h2 id="cats-h" style={{ marginTop: 0 }}>
          {t('uiDir.listingCats')}
        </h2>
        <p>{chosen.map((c) => catLabel(locale, c, profile.category_other)).join(', ')}</p>
        {chosen.some((c) => c.halal_applicable) ? (
          <p>
            {t('uiDir.halalTitle')}: {t(`uiDir.halalCard.${profile.halal_status}`)}
          </p>
        ) : null}
        <p className="hint">{t('uiDir.listingCatsHelp')}</p>
        <p>
          <Link href={`/orgs/${id}/business/onboarding?step=1`} locale={locale} className="btn btn-secondary">
            {t('uiDir.change')}
          </Link>
        </p>
      </section>

      <div className="biz-ed-grid">
        <div className="biz-ed-main">
      {!pending ? (
        <nav aria-label={u('tabsLabel')} className="biz-tabs">
          {TABS.map((k) => (
            <a key={k} href={`#sec-${k}`} className="biz-tab">
              {filled[k] ? <Icon name="check" size={14} stroke={2.6} /> : null}
              {u(`tab.${k}`)}
            </a>
          ))}
        </nav>
      ) : null}

      {pending ? (
        <section aria-labelledby="pend-h" className="acard">
          <h2 id="pend-h">{t('listing.pendingTitle')}</h2>
          <p>{t('listing.pendingBody')}</p>
          {canPublish ? (
            <ActionForm action={withdrawListingAction} submitLabel={t('listing.withdraw')} variant="secondary">
              {hidden}
            </ActionForm>
          ) : null}
        </section>
      ) : (
        <div className="biz-ed-form">
          <p className="mut biz-sections-note">{t('dirx.sectionEditing')}</p>
          <section id="sec-about" className="acard biz-section" aria-labelledby="sec-about-h">
          {head('about', 'required')}
          <ActionForm action={saveListingSectionAction} submitLabel={t('dirx.sectionSave')} className="form biz-sec-form">
            {sectionHidden('about')}
          <Field id="headline" name="headline" label={t('listing.headline')} hint={t('listing.headlineHint')} defaultValue={draft.headline ?? ''} maxLength={160} />
          <div className="field">
            <label htmlFor="description">{t('listing.description')}</label>
            <p className="hint" id="description-hint">
              {t('listing.descriptionHint')}
            </p>
            <textarea id="description" name="description" rows={5} maxLength={2000} defaultValue={draft.description ?? ''} aria-describedby="description-hint" />
          </div>
          </ActionForm>
          </section>

          <section id="sec-contact" className="acard biz-section" aria-labelledby="sec-contact-h">
            {head('contact', 'optional')}
          <ActionForm action={saveListingSectionAction} submitLabel={t('dirx.sectionSave')} className="form biz-sec-form">
            {sectionHidden('contact')}
            <p className="hint">{t('listing.contactHint')}</p>
            <div className="field check">
              <input id="show_phone" name="show_phone" type="checkbox" defaultChecked={Boolean(draft.show_phone)} />
              <label htmlFor="show_phone">{t('listing.showPhone')}</label>
            </div>
            <Field id="public_phone" name="public_phone" label={t('listing.publicPhone')} defaultValue={draft.public_phone ?? ''} maxLength={20} inputMode="text" autoComplete="tel" />
            <div className="field check">
              <input id="show_email" name="show_email" type="checkbox" defaultChecked={Boolean(draft.show_email)} />
              <label htmlFor="show_email">{t('listing.showEmail')}</label>
            </div>
            <Field id="public_email" name="public_email" type="email" label={t('listing.publicEmail')} defaultValue={draft.public_email ?? ''} maxLength={254} />
          </ActionForm>
          </section>

          <section id="sec-online" className="acard biz-section" aria-labelledby="sec-online-h">
            {head('online', 'optional')}
          <ActionForm action={saveListingSectionAction} submitLabel={t('dirx.sectionSave')} className="form biz-sec-form">
            {sectionHidden('online')}
            <p className="hint">{t('listing.linksHint')}</p>
            <Field id="link_whatsapp" name="link_whatsapp" label={t('listing.linkWhatsapp')} defaultValue={draft.links?.whatsapp ?? ''} maxLength={30} autoComplete="off" />
            <Field id="link_website" name="link_website" label={t('listing.linkWebsite')} defaultValue={draft.links?.website ?? ''} maxLength={300} autoComplete="url" />
            <Field id="link_facebook" name="link_facebook" label={t('listing.linkFacebook')} defaultValue={draft.links?.facebook ?? ''} maxLength={300} autoComplete="off" />
            <Field id="link_instagram" name="link_instagram" label={t('listing.linkInstagram')} defaultValue={draft.links?.instagram ?? ''} maxLength={300} autoComplete="off" />
            <Field id="link_tiktok" name="link_tiktok" label={t('listing.linkTiktok')} defaultValue={draft.links?.tiktok ?? ''} maxLength={300} autoComplete="off" />
            <Field id="link_linkedin" name="link_linkedin" label={t('listing.linkLinkedin')} defaultValue={draft.links?.linkedin ?? ''} maxLength={300} autoComplete="off" />
            <Field id="link_youtube" name="link_youtube" label={t('listing.linkYoutube')} defaultValue={draft.links?.youtube ?? ''} maxLength={300} autoComplete="off" />
            <Field id="link_google_maps" name="link_google_maps" label={t('listing.linkMaps')} defaultValue={draft.links?.google_maps ?? ''} maxLength={300} autoComplete="off" />
            <Field id="hours" name="hours" label={t('listing.hoursLabel')} hint={t('listing.hoursHint')} defaultValue={draft.hours ?? ''} maxLength={300} />
          </ActionForm>
          </section>

          <section id="sec-offer" className="acard biz-section" aria-labelledby="sec-offer-h">
          {head('offer', 'required')}
          <ActionForm action={saveListingSectionAction} submitLabel={t('dirx.sectionSave')} className="form biz-sec-form">
            {sectionHidden('offer')}
          <p>{t('listing.servicesHint')}</p>
          {Array.from({ length: serviceRows }, (_, i) => {
            const s = services[i];
            const row = (
              <fieldset key={i}>
                <legend>{t('listing.serviceN', { n: i + 1 })}</legend>
                <Field id={`svc_name_${i}`} name={`svc_name_${i}`} label={t('listing.svcName')} hint={t('listing.svcNameHint')} defaultValue={s?.name ?? ''} maxLength={120} />
                <div className="field">
                  <label htmlFor={`svc_cat_${i}`}>{t('listing.svcCategory')}</label>
                  <CategorySelectWithOther
                    id={`svc_cat_${i}`}
                    name={`svc_cat_${i}`}
                    otherName={`svc_other_${i}`}
                    groups={catGroups}
                    defaultValue={s?.category_slug ?? profileCats[0] ?? ''}
                    defaultOther={s?.category_other ?? (profileCats[0] === OTHER_CATEGORY ? profile.category_other : null)}
                    // A closed spare row must not block the whole form: the server still asks for the text when the row is used.
                    otherRequired={Boolean(s) || i === 0}
                  />
                </div>
                <div className="field">
                  <label htmlFor={`svc_desc_${i}`}>{t('listing.svcDescription')}</label>
                  <textarea id={`svc_desc_${i}`} name={`svc_desc_${i}`} rows={3} maxLength={600} defaultValue={s?.description ?? ''} />
                </div>
                <fieldset>
                  <legend>{t('listing.svcAreas')}</legend>
                  <div className="field check">
                    <input id={`svc_nat_${i}`} name={`svc_nat_${i}`} type="checkbox" defaultChecked={Boolean(s?.nationwide)} />
                    <label htmlFor={`svc_nat_${i}`}>{t('dir.allMalaysia')}</label>
                  </div>
                  <div className="check-grid">
                    {MY_STATES.map((st) => (
                      <div className="field check" key={st}>
                        <input id={`svc_areas_${i}_${st}`} name={`svc_areas_${i}`} value={st} type="checkbox" defaultChecked={s?.areas?.includes(st) ?? (i === 0 && !s && st === profile.state)} />
                        <label htmlFor={`svc_areas_${i}_${st}`}>{st}</label>
                      </div>
                    ))}
                  </div>
                </fieldset>
                <details>
                  <summary>{t('listing.svcMore')}</summary>
                  <Field id={`svc_minqty_${i}`} name={`svc_minqty_${i}`} label={t('listing.svcMinQty')} hint={t('listing.svcMinQtyHint')} defaultValue={s?.min_order_qty?.toString() ?? ''} inputMode="numeric" maxLength={14} />
                  <Field id={`svc_unit_${i}`} name={`svc_unit_${i}`} label={t('listing.svcUnit')} defaultValue={s?.min_order_unit ?? ''} maxLength={30} />
                  <Field id={`svc_lead_${i}`} name={`svc_lead_${i}`} label={t('listing.svcLead')} defaultValue={s?.lead_time_days?.toString() ?? ''} inputMode="numeric" maxLength={3} />
                  <Field id={`svc_cap_${i}`} name={`svc_cap_${i}`} label={t('listing.svcCapacity')} hint={t('listing.svcCapacityHint')} defaultValue={s?.capacity_note ?? ''} maxLength={300} />
                </details>
              </fieldset>
            );
            // The spare row for a further service stays closed, so the page is not one long empty form.
            return i > 0 && !s ? (
              <details key={i} className="biz-more">
                <summary>{u('addService')}</summary>
                {row}
              </details>
            ) : (
              row
            );
          })}

          <p className="mut biz-note">
            {u('productsNote')} <Link href={`${base}/products`}>{t('ws.menu.products')}</Link>
          </p>
          </ActionForm>
          </section>

          <section id="sec-work" className="acard biz-section" aria-labelledby="sec-work-h">
          {head('work', 'optional')}
          <ActionForm action={saveListingSectionAction} submitLabel={t('dirx.sectionSave')} className="form biz-sec-form">
            {sectionHidden('work')}
          <p>{t('listing.portfolioHint')}</p>
          {portfolio.length === 0 ? <p className="muted">{t('listing.portfolioEmpty')}</p> : <p className="muted">{t('listing.pfRemoveHint')}</p>}
          <p className="muted">{t('listing.portfolioImagesLater')}</p>
          {Array.from({ length: portfolioRows }, (_, i) => (
            <fieldset key={i}>
              <legend>{t('listing.exampleN', { n: i + 1 })}</legend>
              <Field id={`pf_title_${i}`} name={`pf_title_${i}`} label={t('listing.pfTitle')} defaultValue={portfolio[i]?.title ?? ''} maxLength={120} />
              <div className="field">
                <label htmlFor={`pf_cat_${i}`}>{t('listing.pfCategory')}</label>
                <CategorySelectWithOther id={`pf_cat_${i}`} name={`pf_cat_${i}`} otherName={`pf_other_${i}`} groups={catGroups} empty={t('listing.pfNoCategory')} defaultValue={portfolio[i]?.category_slug ?? ''} defaultOther={portfolio[i]?.category_other} />
              </div>
              <div className="field">
                <label htmlFor={`pf_date_${i}`}>{t('listing.pfDate')}</label>
                <input id={`pf_date_${i}`} name={`pf_date_${i}`} type="month" max={new Date().toISOString().slice(0, 7)} defaultValue={portfolio[i]?.project_date?.slice(0, 7) ?? ''} />
              </div>
              <div className="field">
                <label htmlFor={`pf_desc_${i}`}>{t('listing.pfDescription')}</label>
                <textarea id={`pf_desc_${i}`} name={`pf_desc_${i}`} rows={2} maxLength={600} defaultValue={portfolio[i]?.description ?? ''} />
              </div>
            </fieldset>
          ))}
          </ActionForm>
          </section>
        </div>
      )}

      {!pending && listing && canPublish && review !== 'approved' ? (
        <section aria-labelledby="send-h" className="acard">
          <h2 id="send-h">{t('listing.sendTitle')}</h2>
          <p>{t('listing.sendBody')}</p>
          <p>
            <Link href={`${base}/listing/preview`} locale={locale} className="btn btn-secondary">
              <Icon name="eye" size={16} />
              {t('listing.preview')}
            </Link>
          </p>
          <ActionForm action={submitListingAction} submitLabel={t('listing.send')}>
            {hidden}
            <input type="hidden" name="expectedVersion" value={version} />
          </ActionForm>
        </section>
      ) : null}
      {!canPublish ? <p className="muted">{t('listing.noPublishRight')}</p> : null}

        </div>

        <aside className="biz-ed-aside">
          <section aria-labelledby="st-h" className="acard">
            <h2 id="st-h" className="biz-h2">
              {t('listing.statusTitle')}
            </h2>
            <p>
              {t('listing.publicNow')}: <StatusChip status={live === 'published' ? 'approved' : live === 'suspended' ? 'rejected' : 'none'} label={t(`listing.live.${live}`)} />
            </p>
            <p>
              {t('listing.yourEdits')}: <StatusChip status={review === 'rejected' || review === 'changes_requested' ? 'needs_info' : review === 'approved' ? 'approved' : 'none'} label={t(`listing.review.${review}`)} />
            </p>
            {live === 'suspended' && listing?.suspended_reason ? (
              <p role="note" className="banner">
                {t('listing.suspendedNote')} {listing.suspended_reason}
              </p>
            ) : null}
            {note && review !== 'approved' ? (
              <p role="note" className="banner">
                <strong>{t('listing.reviewerNote')}: </strong>
                {note}
              </p>
            ) : null}
            {(listing?.live_version ?? 0) > 0 && review !== 'approved' ? <p className="muted">{t('listing.liveKept')}</p> : null}
            <Link href={`${base}/listings`} locale={locale} className="btn btn-secondary btn-sm">
              {t('ws.menu.listing')}
            </Link>
          </section>

          <section aria-labelledby="priv-h" className="acard">
            <h2 id="priv-h" className="biz-h2">
              {u('privateTitle')}
            </h2>
            <p className="mut">{u('privateText')}</p>
            <ul className="biz-shortcuts">
              <li>
                <Link href={`${base}/360`}>{t('deals.nav.businessDetails')}</Link>
              </li>
              {ctx.perms.has('assist:manage') ? (
                <li>
                  <Link href={`/business-help/find?org=${id}`}>{u('assistLink')}</Link>
                </li>
              ) : null}
              {ctx.canRead ? (
                <li>
                  <Link href={`${base}/verification`}>{t('ws.menu.verification')}</Link>
                </li>
              ) : null}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
