import { getTranslations } from 'next-intl/server';
import ListingView from '@/components/ListingView';
import { halalOf } from '@/lib/halal';
import { Link } from '@/i18n/navigation';
import type { ListingLinks } from '@/lib/links';
import { pageTitle } from '@/lib/metadata';
import { requireBusinessContext } from '@/server/business-context';
import { getOwnerListing } from '@/server/services/directory';
import { getBusinessProfile, getVerificationSummary, listCategories, listProfileCategories } from '@/server/services/verification';
import ActionForm from '@/components/ActionForm';
import PageHeader from '@/components/shared/PageHeader';
import { submitListingAction } from '../actions';
import { draftMedia, ownerMedia } from '@/server/services/listing-media';
import { GALLERY_KINDS } from '@/lib/media-kinds';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'listing.previewTitle');
}

/** The saved draft exactly as it would read publicly. Nothing here is public until MITRA approves it. */
export default async function ListingPreviewPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const ctx = await requireBusinessContext(locale, id, '/listing/preview');
  const db = ctx.session.supabase;
  const t = await getTranslations({ locale });
  const [profile, listing, categories, claims, profileCats, media] = await Promise.all([
    getBusinessProfile(db, id),
    getOwnerListing(db, id),
    listCategories(db),
    getVerificationSummary(db, id),
    listProfileCategories(db, id),
    ownerMedia(db, id),
  ]);
  const back = `/orgs/${id}/business/listing`;
  const draft = listing?.draft;
  if (!profile || !draft || !draft.headline) {
    return (
      <>
        <PageHeader title={t('listing.previewTitle')} sub={t('listing.previewEmpty')} />
        <Link href={back} locale={locale} className="btn btn-primary">
          {t('listing.title')}
        </Link>
      </>
    );
  }
  const pendingIds = media.filter((m) => m.state === 'draft' && !m.removal).map((m) => m.id);
  const kindName = (k: string) => (k === 'banner' ? t('dirx.banner') : k === 'logo' ? t('dirx.logo') : t('dirx.photoN', { n: Number(k.slice(8)) }));
  const removing = media.filter((m) => m.state === 'draft' && m.removal && (m.kind === 'logo' || m.kind === 'banner' || (GALLERY_KINDS as readonly string[]).includes(m.kind))).map((m) => kindName(m.kind));
  const canSend = ctx.perms.has('listing:publish') && listing.review_status !== 'approved' && listing.review_status !== 'pending_review';
  const cat = categories.find((c) => c.id === profile.category_id) ?? null;
  const reviewed = claims.filter((c) => c.status === 'approved' && c.decided_at).map((c) => ({ claim_type: c.claim_type, decided_at: c.decided_at }));
  return (
    <>
      <p>
        <Link href={back} locale={locale}>
          {t('listing.back')}
        </Link>
      </p>
      <p className="banner" role="note">
        {t('listing.previewBanner')}
      </p>
      {pendingIds.length > 0 || removing.length > 0 ? (
        <div className="card pf-pending" role="note">
          {pendingIds.length > 0 ? <p>{t('dirx.previewPending', { n: pendingIds.length })}</p> : null}
          {removing.length > 0 ? <p>{t('dirx.previewRemoving', { items: removing.join(', ') })}</p> : null}
        </div>
      ) : null}
      <p className="mut pf-preview-note">{t('dirx.previewButtonsNote')}</p>
      <ListingView
        locale={locale}
        media={draftMedia(media)}
        preview={{ pendingIds }}
        data={{
          name: profile.business_name,
          category: cat,
          categories: profileCats.map((s) => categories.find((c) => c.slug === s)).filter((c) => c !== undefined),
          category_other: profile.category_other,
          halal: halalOf({ status: profile.halal_status, issuer: profile.halal_issuer, cert_ref: profile.halal_cert_ref, expiry: profile.halal_expiry }),
          country: profile.country,
          region: profile.region,
          state: profile.state,
          district: profile.district,
          headline: draft.headline ?? null,
          description: draft.description ?? null,
          phone: draft.show_phone ? (draft.public_phone ?? null) : null,
          email: draft.show_email ? (draft.public_email ?? null) : null,
          links: draft.links as ListingLinks | undefined,
          hours: draft.hours ?? null,
          reviewed,
          accepting_requests: listing.accepting_requests,
          service_details: draft.services ?? [],
          portfolio: draft.portfolio ?? [],
        }}
      />
      {listing.review_status === 'pending_review' ? (
        <section id="pv-send" aria-labelledby="pv-send-h" className="acard">
          <h2 id="pv-send-h">{t('listing.submitted')}</h2>
          <p role="status">{t('listing.sendBody')}</p>
        </section>
      ) : canSend ? (
        <section id="pv-send" aria-labelledby="pv-send-h" className="acard">
          <h2 id="pv-send-h">{t('listing.sendTitle')}</h2>
          <p>{t('listing.sendBody')}</p>
          <ActionForm action={submitListingAction} submitLabel={t('listing.send')}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="orgId" value={id} />
            <input type="hidden" name="expectedVersion" value={listing.draft_version} />
          </ActionForm>
        </section>
      ) : null}
    </>
  );
}
