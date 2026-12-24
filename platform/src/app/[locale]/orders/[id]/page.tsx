import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ActionForm from '@/components/ActionForm';
import BookingTerms from '@/components/deals/BookingTerms';
import { KeyValues, LineItemsTable, MoneySummary } from '@/components/deals/DealParts';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { mytDay, orderActions, orderTimeline, quoteRef } from '@/lib/deal-view';
import { money } from '@/lib/money';
import { decodeIssueNote, ISSUE_REASONS } from '@/lib/issue-note';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import { formatMyt } from '@/lib/time';
import { getEnquiryParties } from '@/server/services/directory';
import { getOrder, listDealEvents } from '@/server/services/deals';
import { requireSession } from '@/server/session';
import { orderActionAction, orderDetailsAction } from '../actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'deals.ordersTitle');
}

/**
 * One agreement: a summary of what was accepted (an exact quotation version), its progress, the few actions allowed to each side, the agreed
 * items and conditions, and the full history with exact times. Nothing here says or implies that INOK holds money or guarantees delivery.
 */
export default async function OrderPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const s = await requireSession({ locale, requireOrg: true, path: `/orders/${id}`, requireMfaIfNeeded: false });
  const d = await getTranslations({ locale, namespace: 'deals' });
  const u = await getTranslations({ locale, namespace: 'uiDeal' });
  const fmt = await getFormatter({ locale });
  const o = await getOrder(s.supabase, id);
  if (!o) notFound();
  const parties = await getEnquiryParties(s.supabase, o.enquiry_id);
  if (!parties.ok) notFound();
  const side = parties.data.you_are;
  // The agreement stores the total only; the breakdown comes from the accepted (immutable) quotation version.
  const { data: quoted } = await s.supabase.from('quotation_versions').select('version_number,subtotal,delivery_fee,tax_amount,tax_treatment').eq('id', o.quote_version_id).maybeSingle();
  const events = (await listDealEvents(s.supabase, o.enquiry_id)).filter((e) => e.order_id === o.id);
  const noteText = (n: string) => { const x = decodeIssueNote(n); return x.reason ? `${d(`ir_${x.reason}`)}: ${x.details}` : n; };
  const tone = o.status === 'completed' ? 'green' : o.status === 'disputed' ? 'red' : o.status === 'cancelled' ? 'neutral' : 'gold';
  const mine = orderActions(side, o.status);
  const timeline = orderTimeline(o.status, events);
  const day = (x: string) => fmt.dateTime(mytDay(x), { dateStyle: 'long', timeZone: 'Asia/Kuala_Lumpur' });
  const quoteHref = `/enquiries/quotation/${o.quotation_id}?v=${o.quote_version_id}`;

  return (
    <div className="wide deal-order dorder">
      <p><Link href="/orders" className="btn btn-secondary btn-sm"><Icon name="back" size={16} /> {d('tabOrders')}</Link></p>
      <header className="dhead">
        <span className="dhead-icon" aria-hidden="true"><Icon name="check" size={24} /></span>
        <div className="dhead-main">
          <h1>{d('orderTitle', { ref: o.reference })}</h1>
          <p className="mut">{side === 'buyer' ? u('youBuyer') : u('youSeller')}</p>
        </div>
        <StatusBadge label={d(`os_${o.status}`)} tone={tone} />
        <Link href={`/enquiries/${o.enquiry_id}`} className="btn btn-secondary btn-sm">{d('openConversation')}</Link>
      </header>
      <p className="banner">{d('paymentNote')}</p>

      <div className="dorder-grid">
        <div className="dorder-main">
          <section className="card" aria-labelledby="o-sum">
            <h2 id="o-sum">{u('summary')}</h2>
            <div className="dorder-amount"><span>{u('agreedAmount')}</span><strong className="num">{money(o.currency, o.total)}</strong></div>
            <KeyValues rows={[
              [d('reference'), o.reference],
              [d('buyer'), parties.data.buyer_name ?? '-'],
              [d('seller'), parties.data.seller_name],
              [u('serviceDate'), o.service_date ? day(o.service_date) : null],
              [u('acceptedQuotation'), <Link key="q" href={quoteHref}>{quoteRef(o.quotation_id)} · {u('version', { n: quoted?.version_number ?? '?' })}</Link>],
              [u('acceptedAt'), formatMyt(o.created_at, locale)],
              [d('orderStatus'), d(`os_${o.status}`)],
            ]} />
          </section>

          <section className="card" aria-labelledby="o-prog">
            <h2 id="o-prog">{u('progress')}</h2>
            <ol className="otl">
              {timeline.steps.map((st) => (
                <li key={st.key} className={`otl-step is-${st.state}`}>
                  <span className="otl-dot" aria-hidden="true">{st.state === 'done' ? <Icon name="check" size={14} stroke={2.4} /> : st.state === 'cancelled' ? <Icon name="x" size={12} stroke={2.4} /> : null}</span>
                  <span className="otl-body">
                    <strong>{u(`st_${st.key}`)}</strong>
                    <span className="mut">{st.at ? <time dateTime={st.at}>{formatMyt(st.at, locale)}</time> : u(`ss_${st.state}`)}</span>
                  </span>
                </li>
              ))}
              {timeline.end ? (
                <li className={`otl-step is-end is-${timeline.end.kind}`}>
                  <span className="otl-dot" aria-hidden="true"><Icon name={timeline.end.kind === 'cancelled' ? 'x' : 'alert'} size={14} stroke={2.4} /></span>
                  <span className="otl-body">
                    <strong>{u(`end_${timeline.end.kind}`)}</strong>
                    <span className="mut">{timeline.end.at ? <time dateTime={timeline.end.at}>{formatMyt(timeline.end.at, locale)}</time> : null}</span>
                  </span>
                </li>
              ) : null}
            </ol>
          </section>

          <section className="card" aria-labelledby="o-items">
            <h2 id="o-items">{d('agreedItems')}</h2>
            <p className="qdoc-text">{o.scope_text}</p>
            <LineItemsTable lines={o.items} currency={o.currency} caption={d('agreedItems')} />
            <MoneySummary currency={o.currency} subtotal={quoted?.subtotal} deliveryFee={quoted?.delivery_fee} taxAmount={quoted?.tax_amount} taxTreatment={quoted?.tax_treatment} total={o.total} totalLabel={d('agreedTotal')} />
          </section>

          <section className="card" aria-labelledby="o-cond">
            <h2 id="o-cond">{u('conditions')}</h2>
            <KeyValues rows={[[d('orderDelivery'), o.delivery_timing]]} />
            {o.terms_locked ? (
              <>
                <BookingTerms title={d('acceptedTerms')} terms={{ booking_date: o.service_date, completion_by: o.completion_by, deposit_terms: o.deposit_note, cancellation_option: o.cancellation_option, cancellation_text: o.cancellation_text }} />
                <p className="mut">{d('termsChange')}</p>
              </>
            ) : o.service_date || o.deposit_note ? (
              <div className="dorder-legacy">
                <KeyValues rows={[[d('serviceDate'), o.service_date ? day(o.service_date) : null], [d('deposit'), o.deposit_note]]} />
                <p className="mut"><Icon name="info" size={16} /> {u('legacyTerms')}</p>
              </div>
            ) : null}
            {o.terms_text ? <><h3>{d('orderTerms')}</h3><p className="qdoc-text">{o.terms_text}</p></> : null}
            {o.exclusions ? <p className="mut">{d('quoteExclusions')}: {o.exclusions}</p> : null}
            <p className="mut">{d('notPromise')}</p>
          </section>
        </div>

        <aside className="dorder-side">
          <section className="card deal-actions-panel" aria-labelledby="o-actions">
            <h2 id="o-actions">{u('actions')}</h2>
            {mine.length === 0 ? <p className="mut">{u('noActions')}</p> : null}
            <div className="deal-actions">
              {mine.map((m) => {
                const form = (
                <ActionForm key={m.action} action={orderActionAction} submitLabel={d(`act_${m.action}`)} variant={m.action === 'dispute' || m.action === 'cancel' ? 'secondary' : 'primary'}>
                  <input type="hidden" name="orderId" value={o.id} /><input type="hidden" name="action" value={m.action} />
                  {m.action === 'dispute' ? (
                    <>
                      <p className="mut">{d('issueHelp')}</p>
                      <div className="field">
                        <label htmlFor="issue-reason">{d('issueReason')}</label>
                        <select id="issue-reason" name="reason" required defaultValue="">
                          <option value="" disabled>{d('issueReasonChoose')}</option>
                          {ISSUE_REASONS.map((r) => <option key={r} value={r}>{d(`ir_${r}`)}</option>)}
                        </select>
                      </div>
                    </>
                  ) : null}
                  {m.note ? (
                    <div className="field">
                      <label htmlFor={`note-${m.action}`}>{m.action === 'mark_delivered' ? d('evidence') : m.action === 'dispute' ? d('issueNote') : d('cancelNote')}</label>
                      <textarea id={`note-${m.action}`} name="note" maxLength={2000} required={m.note === 'required'} />
                    </div>
                  ) : null}
                </ActionForm>
                );
                // Reporting an issue is the exception, so its form opens on request and the main step stays the clear one.
                return m.action === 'dispute' ? <details key={m.action} className="dorder-issue"><summary className="btn btn-secondary">{d('act_dispute')}</summary>{form}</details> : form;
              })}
            </div>
            <p className="mut dorder-help"><Link href="/support/new?type=complaint&area=quotations" locale={locale}>{d('reportLink')}</Link></p>
          </section>

          {side === 'seller' && o.status === 'agreed' && !o.terms_locked ? (
            <section className="card">
              <h2>{d('serviceDate')}</h2>
              <ActionForm action={orderDetailsAction} submitLabel={d('saveDetails')} variant="secondary">
                <input type="hidden" name="orderId" value={o.id} />
                <div className="field"><label htmlFor="serviceDate">{d('serviceDate')}</label><input id="serviceDate" name="serviceDate" type="date" defaultValue={o.service_date ?? ''} /></div>
                <div className="field"><label htmlFor="deposit">{d('deposit')}</label><textarea id="deposit" name="deposit" maxLength={500} defaultValue={o.deposit_note ?? ''} /></div>
                <p className="mut">{u('legacyTerms')}</p>
              </ActionForm>
            </section>
          ) : null}

          <section className="card" aria-labelledby="o-act">
            <h2 id="o-act">{u('history')}</h2>
            <ol className="deal-timeline">
              {events.map((e) => (
                <li key={e.id}><strong>{d(`ev_${e.kind.replace('.', '_')}`)}</strong>{e.note ? <span> · {noteText(e.note)}</span> : null}<time className="mut" dateTime={e.created_at}> · {formatMyt(e.created_at, locale)}</time></li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </div>
  );
}
