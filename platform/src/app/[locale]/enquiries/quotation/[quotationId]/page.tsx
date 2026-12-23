import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ActionForm from '@/components/ActionForm';
import ConfirmAction from '@/components/business/ConfirmAction';
import BookingTerms from '@/components/deals/BookingTerms';
import { KeyValues, LineItemsTable, MoneySummary } from '@/components/deals/DealParts';
import { versionLabel } from '@/components/deals/QuotePreviewCard';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { money } from '@/lib/money';
import { mytDay, quoteActions, quoteRef, versionState } from '@/lib/deal-view';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import ResponsiveTable from '@/components/shared/ResponsiveTable';
import Breadcrumbs from '@/components/shared/Breadcrumbs';
import StatusIndicator, { type IndicatorTone } from '@/components/shared/StatusIndicator';
import { getOrderForEnquiry, listDealEvents } from '@/server/services/deals';
import { getEnquiryParties } from '@/server/services/directory';
import { getQuotationView } from '@/server/services/enquiries';
import { canDraftQuote, type QuoteStatus } from '@/server/services/quote-state';
import { requireSession } from '@/server/session';
import { respondQuoteAction, withdrawQuoteAction } from '../../[id]/actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'deals.quoteCard');
}

/**
 * The full quotation: one sent version (the current one unless `?v=` names another), every figure and condition as stored, and only the
 * actions the database allows for this side and this version. Notifications about a quotation open this page. Row-level security hides it from others.
 */
export default async function QuotationPage({ params, searchParams }: { params: Promise<{ locale: string; quotationId: string }>; searchParams: Promise<{ v?: string; compare?: string }> }) {
  const { locale, quotationId } = await params;
  const { v: wanted, compare } = await searchParams;
  if (!uuidSchema.safeParse(quotationId).success) notFound();
  const session = await requireSession({ locale, requireOrg: true, path: `/enquiries/quotation/${quotationId}` });
  const view = await getQuotationView(session.supabase, quotationId);
  if (!view) notFound();
  const { quote, versions, items } = view;
  const [parties, order, events] = await Promise.all([getEnquiryParties(session.supabase, quote.enquiry_id), getOrderForEnquiry(session.supabase, quote.enquiry_id), listDealEvents(session.supabase, quote.enquiry_id)]);
  if (!parties.ok) notFound();
  const t = await getTranslations({ locale });
  const d = await getTranslations({ locale, namespace: 'deals' });
  const u = await getTranslations({ locale, namespace: 'uiDeal' });
  const fmt = await getFormatter({ locale });
  const side = parties.data.you_are;
  const conv = `/enquiries/${quote.enquiry_id}`;
  const v = versions.find((x) => x.id === wanted) ?? versions.find((x) => x.id === quote.current_version_id) ?? versions[0];
  const ref = quoteRef(quote.id);

  if (!v) {
    // A draft that was never sent: only the seller can see the quotation row, and there is nothing to show yet.
    return (
      <div className="wide qview">
        <p><Link href={conv} className="btn btn-secondary btn-sm"><Icon name="back" size={16} /> {u('backToConversation')}</Link></p>
        <h1>{u('docTitle', { ref })}</h1>
        <p className="mut">{u('noQuotation')}</p>
      </div>
    );
  }

  const now = new Date();
  const state = versionState(quote, v, versions, now);
  const label = await versionLabel(state);
  const current = versions.find((x) => x.id === quote.current_version_id);
  const canDraft = canDraftQuote(quote.status as QuoteStatus, current?.valid_until ?? null, now);
  const actions = quoteActions(side, state, canDraft);
  const lines = items.filter((i) => i.quote_version_id === v.id);
  const day = (x: string) => fmt.dateTime(mytDay(x), { dateStyle: 'long', timeZone: 'Asia/Kuala_Lumpur' });
  const when = (x: string) => `${fmt.dateTime(new Date(x), { dateStyle: 'long', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })} MYT`;
  const tone = (k: string): IndicatorTone => (k === 'accepted' ? 'success' : k === 'sent' || k === 'revision_requested' || k === 'draft' ? 'warning' : k === 'declined' || k === 'withdrawn' ? 'danger' : 'neutral');
  // Status history: the stored deal events about this quotation, in time order, each with the version it concerned.
  const history = events.filter((e) => e.kind.startsWith('quote.') && (e.ref_id ? versions.some((x) => x.id === e.ref_id) : true));
  const numberOf = (id: string | null) => versions.find((x) => x.id === id)?.version_number ?? null;
  // Comparison: this version beside another one (?compare=<version id>).
  const other = compare && compare !== v.id ? versions.find((x) => x.id === compare) : undefined;
  const itemsOf = (id: string) => items.filter((i) => i.quote_version_id === id).map((i) => `${i.description} (${String(i.quantity)} ${i.unit})`).join('; ');
  const cmpRows = other ? ([
    [u('total'), money(v.currency, v.total), money(other.currency, other.total)],
    [d('quoteSubtotal'), money(v.currency, v.subtotal), money(other.currency, other.subtotal)],
    [d('quoteDeliveryFee'), money(v.currency, v.delivery_fee), money(other.currency, other.delivery_fee)],
    [d('quoteTax'), money(v.currency, v.tax_amount), money(other.currency, other.tax_amount)],
    [u('validUntil'), fmt.dateTime(new Date(v.valid_until), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }), fmt.dateTime(new Date(other.valid_until), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })],
    [u('serviceDate'), v.booking_date ? day(v.booking_date) : '-', other.booking_date ? day(other.booking_date) : '-'],
    [u('delivery'), v.delivery_timing, other.delivery_timing],
    [u('items'), itemsOf(v.id), itemsOf(other.id)],
  ] as [string, string, string][]) : [];
  const versionLinks = await Promise.all(versions.map(async (x) => ({ x, text: await versionLabel(versionState(quote, x, versions, now)) })));
  const hidden = (
    <>
      <input type="hidden" name="enquiryId" value={quote.enquiry_id} /><input type="hidden" name="quotationId" value={quote.id} />
      <input type="hidden" name="versionId" value={v.id} /><input type="hidden" name="expectedVersion" value={quote.version} />
    </>
  );

  return (
    <div className="wide qview">
      <p className="qview-back"><Link href={conv} className="btn btn-secondary btn-sm"><Icon name="back" size={16} /> {u('backToConversation')}</Link></p>
      <Breadcrumbs label={d('crumbLabel')} items={[{ label: t('work.tabs.messages'), href: '/enquiries' }, { label: d('crumbConversation'), href: conv }, { label: u('docTitle', { ref }) }]} />
      <header className="dhead">
        <span className="dhead-icon" aria-hidden="true"><Icon name="file" size={24} /></span>
        <div className="dhead-main">
          <h1>{u('docTitle', { ref })}</h1>
          <p className="mut">{u('version', { n: v.version_number })} · {side === 'buyer' ? u('youBuyer') : u('youSeller')}</p>
        </div>
        <StatusIndicator label={label} tone={tone(state.key)} hiddenPrefix={`${t('enq.status')}: `} />
      </header>

      {!state.current ? (
        <p className="banner qview-note" role="note">
          {state.supersededBy ? u('replacedNote', { n: state.supersededBy }) : u('notCurrent')}{' '}
          {current ? <Link href={`/enquiries/quotation/${quote.id}?v=${current.id}`}>{u('seeCurrent')}</Link> : null}
        </p>
      ) : null}
      {state.accepted ? <p className="message message-ok qview-note" role="note">{u('acceptedNote')}</p> : null}

      {history.length > 0 ? (
        <ol className="qtrack" aria-label={d('qtTitle')}>
          {history.map((e) => (
            <li key={e.id} className={`qtrack-step is-done tone-${tone(e.kind.slice(6))}`}>
              <span className="qtrack-dot" aria-hidden="true" />
              <span className="qtrack-label">{d(`ev_${e.kind.replace('.', '_')}`)}{numberOf(e.ref_id) ? <span className="mut"> · {u('version', { n: numberOf(e.ref_id)! })}</span> : null}</span>
            </li>
          ))}
          {state.current && (state.key === 'sent' || state.key === 'revision_requested') ? (
            <li className="qtrack-step is-current" aria-current="step">
              <span className="qtrack-dot" aria-hidden="true" />
              <span className="qtrack-label">{d(state.key === 'sent' ? 'qtWaitBuyer' : 'qtWaitSeller')}</span>
            </li>
          ) : null}
        </ol>
      ) : null}

        <div className="qband">
          <div className="qband-total"><span>{u('total')}</span><strong className="num">{money(v.currency, v.total)}</strong></div>
          <dl className="qband-facts">
            <div><dt>{u('validUntil')}</dt><dd>{fmt.dateTime(new Date(v.valid_until), { dateStyle: 'long', timeZone: 'Asia/Kuala_Lumpur' })}</dd></div>
            {v.booking_date ? <div><dt>{u('serviceDate')}</dt><dd>{day(v.booking_date)}</dd></div> : null}
          </dl>
        </div>

      <div className="qview-grid">
        <article className="card qdoc" data-quote-status={state.key === 'superseded' ? 'outdated' : state.key} aria-labelledby="qdoc-h">
          <h2 id="qdoc-h" className="sr">{u('docTitle', { ref })}</h2>
          <KeyValues rows={[
            [u('roleSeller'), parties.data.seller_name],
            [u('roleBuyer'), parties.data.buyer_name ?? '-'],
            [u('reference'), `${ref} · ${u('version', { n: v.version_number })}`],
            [u('issued'), when(v.sent_at)],
          ]} />
          <section className="qdoc-sec">
            <h3>{u('description')}</h3>
            <p className="qdoc-text">{v.scope_text}</p>
          </section>
          <section className="qdoc-sec">
            <h3>{u('items')}</h3>
            <LineItemsTable lines={lines} currency={v.currency} caption={u('items')} />
            <MoneySummary currency={v.currency} subtotal={v.subtotal} deliveryFee={v.delivery_fee} taxAmount={v.tax_amount} taxTreatment={v.tax_treatment} total={v.total} totalLabel={u('total')} />
          </section>
          <section className="qdoc-sec">
            <h3>{u('delivery')}</h3>
            <p className="qdoc-text">{v.delivery_timing}</p>
            <BookingTerms terms={v} headingLevel={3} title={u('conditions')} />
            {v.terms_text ? <><h3>{u('otherTerms')}</h3><p className="qdoc-text">{v.terms_text}</p></> : null}
            {v.exclusions ? <><h3>{u('notIncluded')}</h3><p className="qdoc-text">{v.exclusions}</p></> : null}
          </section>
        </article>

        <aside className="qview-side">
          <section className="card qact" aria-labelledby="qact-h">
            <h2 id="qact-h">{side === 'buyer' ? u('yourAnswer') : u('yourActions')}</h2>
            {side === 'buyer' ? <p className="qact-note"><Icon name="info" size={18} /> <span>{u('notPayment')}</span></p> : null}
            {actions.length === 0 && !(state.accepted && order) ? <p className="mut">{u('noActions')}</p> : null}
            <div className="qcard-actions">
              {actions.includes('accept') ? (
                <ConfirmAction action={respondQuoteAction} label={d('accept')} title={d('acceptTitle')} text={d('acceptText')} confirmLabel={d('acceptYes')} cancelLabel={d('goBack')} danger={false} buttonClass="btn btn-primary">{hidden}<input type="hidden" name="decision" value="accept" /></ConfirmAction>
              ) : null}
              {actions.includes('request_revision') ? (
                <details>
                  <summary className="btn btn-secondary">{d('requestChanges')}</summary>
                  <ActionForm action={respondQuoteAction} submitLabel={d('requestChanges')} variant="secondary" restore>
                    {hidden}<input type="hidden" name="decision" value="request_revision" />
                    <label htmlFor="revision-reason">{d('changeReason')}</label>
                    <textarea id="revision-reason" name="reason" minLength={3} maxLength={1000} required />
                  </ActionForm>
                </details>
              ) : null}
              {actions.includes('decline') ? (
                <ConfirmAction action={respondQuoteAction} label={d('decline')} title={d('declineTitle')} text={d('declineText')} confirmLabel={d('declineYes')} cancelLabel={d('goBack')} buttonClass="btn btn-secondary">{hidden}<input type="hidden" name="decision" value="decline" /></ConfirmAction>
              ) : null}
              {actions.includes('withdraw') ? (
                <ActionForm action={withdrawQuoteAction} submitLabel={d('withdraw')} variant="secondary">
                  <input type="hidden" name="enquiryId" value={quote.enquiry_id} /><input type="hidden" name="quotationId" value={quote.id} /><input type="hidden" name="expectedVersion" value={quote.version} />
                </ActionForm>
              ) : null}
              {actions.includes('revise') ? (
                <>
                  <Link href={`${conv}?edit=1`} className="btn btn-primary">{u('revise')}</Link>
                  <p className="mut">{u('reviseHint')}</p>
                </>
              ) : null}
              {state.accepted && order ? <Link href={`/orders/${order.id}`} className="btn btn-primary">{u('viewAgreement')} · {order.reference}</Link> : null}
            </div>
          </section>
          {versions.length > 1 ? (
            <nav className="card qvers" aria-labelledby="qvers-h">
              <h2 id="qvers-h">{u('versions')}</h2>
              <ol>
                {versionLinks.map(({ x, text }) => (
                  <li key={x.id}>
                    <Link href={`/enquiries/quotation/${quote.id}?v=${x.id}`} aria-current={x.id === v.id ? 'page' : undefined}>
                      <span>{u('version', { n: x.version_number })}</span>
                      <span className="mut">{text}</span>
                    </Link>
                    {x.id !== v.id ? <Link href={`/enquiries/quotation/${quote.id}?v=${v.id}&compare=${x.id}`} className="qvers-cmp" aria-current={x.id === other?.id ? 'true' : undefined}>{d('qcCompare', { n: x.version_number })}</Link> : null}
                  </li>
                ))}
              </ol>
            </nav>
          ) : null}
          <p><Link href={conv} className="btn btn-secondary">{u('openConversation')}</Link></p>
        </aside>
      </div>
      {other ? (
        <section className="card qcmp" aria-labelledby="qcmp-h">
          <div className="qcmp-head">
            <h2 id="qcmp-h">{d('qcTitle')}</h2>
            <Link href={`/enquiries/quotation/${quote.id}?v=${v.id}`} className="btn btn-secondary btn-sm">{d('qcStop')}</Link>
          </div>
          <ResponsiveTable
            caption={d('qcTitle')}
            columns={[{ key: 'k', label: d('qcDetail'), primary: true }, { key: 'a', label: u('version', { n: v.version_number }) }, { key: 'b', label: u('version', { n: other.version_number }) }, { key: 'c', label: d('qcDifference') }]}
            rows={cmpRows.map(([k, a, b]) => ({ id: k, highlight: a !== b, cells: { k, a, b, c: a === b ? <span className="mut">{d('qcSame')}</span> : <strong>{d('qcChanged')}</strong> } }))}
          />
        </section>
      ) : null}
      <section className="card qhist" aria-labelledby="qhist-h">
        <h2 id="qhist-h">{d('qhTitle')}</h2>
        {history.length === 0 ? <p className="mut">{d('qhNone')}</p> : (
          <ol className="qhist-list">
            {history.map((e) => (
              <li key={e.id}>
                <StatusIndicator label={d(`ev_${e.kind.replace('.', '_')}`)} tone={tone(e.kind.slice(6))} />
                {numberOf(e.ref_id) ? <span className="mut"> · {u('version', { n: numberOf(e.ref_id)! })}</span> : null}
                <time dateTime={e.created_at} className="mut"> · {when(e.created_at)}</time>
                {e.note ? <p className="mut qhist-note">{e.note}</p> : null}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}
