import { getFormatter, getTranslations } from 'next-intl/server';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { mytDay, quoteRef, type VersionState } from '@/lib/deal-view';
import { money } from '@/lib/money';

export interface PreviewVersion {
  id: string; version_number: number; currency: string; scope_text: string; total: string; valid_until: string; booking_date: string | null;
}

/** Status text of a version as people read it. A replaced version says what replaced it, never "withdrawn". */
export async function versionLabel(state: VersionState): Promise<string> {
  const d = await getTranslations('deals');
  const u = await getTranslations('uiDeal');
  if (state.key === 'superseded') return state.supersededBy ? u('replacedBy', { n: state.supersededBy }) : u('replaced');
  return d(`qs_${state.key}`);
}
export const versionTone = (state: VersionState) =>
  state.key === 'accepted' ? 'green' : state.key === 'sent' ? 'gold' : state.key === 'revision_requested' ? 'brand' : '';

/**
 * A quotation inside the conversation: a compact, clickable summary that opens the full document. Prices, terms and the actions live on the
 * full quotation page, so a long document never fills the thread and an old version can never be acted on from here.
 */
export default async function QuotePreviewCard({ quotationId, version, state, sellerName }: { quotationId: string; version: PreviewVersion; state: VersionState; sellerName: string }) {
  const u = await getTranslations('uiDeal');
  const fmt = await getFormatter();
  const label = await versionLabel(state);
  const ref = quoteRef(quotationId);
  const date = version.booking_date
    ? `${u('serviceDate')}: ${fmt.dateTime(mytDay(version.booking_date), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}`
    : `${u('validUntil')}: ${fmt.dateTime(new Date(version.valid_until), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}`;
  return (
    <Link
      href={`/enquiries/quotation/${quotationId}?v=${version.id}`}
      className={`qcard qprev${state.current ? '' : ' is-old'}`}
      data-quote-status={state.key === 'superseded' ? 'outdated' : state.key}
      aria-label={u('cardLabel', { ref, n: version.version_number, status: label })}
    >
      <span className="qprev-icon" aria-hidden="true"><Icon name="file" size={22} /></span>
      <span className="qprev-main">
        <span className="qprev-top">
          <strong>{u('docTitle', { ref })}</strong>
          <span className={`chip-x ${versionTone(state)}`}>{label}</span>
        </span>
        <span className="qprev-meta">{sellerName} · {u('version', { n: version.version_number })}</span>
        <span className="qprev-desc">{version.scope_text}</span>
        <span className="qprev-foot">
          <span className="mut">{date}</span>
          <strong className="num">{money(version.currency, version.total)}</strong>
        </span>
        <span className="qprev-cta">{u('viewQuotation')} <Icon name="forward" size={16} /></span>
      </span>
    </Link>
  );
}
