import { randomUUID } from 'node:crypto';
import { Fragment, type ReactNode } from 'react';
import { getFormatter, getLocale, getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import AttachmentList from '@/components/messages/AttachmentList';
import AttachmentViewer from '@/components/messages/AttachmentViewer';
import MessageComposer from '@/components/messages/MessageComposer';
import ScanWatcher from '@/components/messages/ScanWatcher';
import type { AttachmentView } from '@/lib/attachments';
import BookingTerms from '@/components/deals/BookingTerms';
import QuotePreviewCard from '@/components/deals/QuotePreviewCard';
import ScrollToLatest from '@/components/messages/ScrollToLatest';
import Icon from '@/components/ui/Icon';
import QuoteDialog from '@/components/deals/QuoteDialog';
import QuoteEstimate from '@/components/deals/QuoteEstimate';
import QuoteLines from '@/components/deals/QuoteLines';
import QuoteSums from '@/components/deals/QuoteSums';
import UnsavedGuard from '@/components/deals/UnsavedGuard';
import { Link } from '@/i18n/navigation';
import { dayRelation, mytDay, mytDayKey, quoteRef, versionState } from '@/lib/deal-view';
import { decodeIssueNote } from '@/lib/issue-note';
import { formatAmount, money } from '@/lib/money';
import { draftFromVersion } from '@/lib/quote-draft';
import { formatMyt } from '@/lib/time';
import { CANCELLATION_OPTIONS, listDealEvents } from '@/server/services/deals';
import UserAvatar from '@/components/ui/UserAvatar';
import { visibleAvatars } from '@/server/services/avatars';
import { getEnquiryWorkspace, listMessageAttachments, type QuoteVersionRow } from '@/server/services/enquiries';
import { calculateQuote } from '@/server/services/quote-calculation';
import { canDraftQuote, type QuoteStatus } from '@/server/services/quote-state';
import type { Db } from '@/server/services/result';
import { messageAction, saveQuoteAction, sendQuoteAction } from './actions';

const field = (value: unknown) => (typeof value === 'string' ? value : '');

type Item =
  | { at: string; kind: 'msg'; id: string; body: string; fromBuyer: boolean; attachments: AttachmentView[]; senderId: string | null }
  | { at: string; kind: 'quote'; id: string; version: QuoteVersionRow }
  | { at: string; kind: 'event'; id: string; event: string; orderId: string | null; note: string | null };

/**
 * The conversation: messages, quotation cards and real transaction events in time order, then the composer. Every card and event
 * comes from a stored record (messages, quotation versions, deal_events); nothing is invented for display.
 */
export default async function P4Workspace({ db, enquiryId, side, buyerOrgId, sellerName, buyerName, before, editOpen = false }: {
  db: Db; enquiryId: string; side: 'buyer' | 'seller'; buyerOrgId: string; sellerName: string; buyerName: string; before?: string | null; editOpen?: boolean;
}) {
  const t = await getTranslations('p4');
  const d = await getTranslations('deals');
  const tc = await getTranslations('enq');
  const locale = await getLocale();
  const fmt = await getFormatter({ locale });
  // Messages sit under a day separator, so each carries only its time of day (Malaysian time, as everywhere on INOK).
  const shortTime = (at: string) => `${fmt.dateTime(new Date(at), { timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })} MYT`;
  const noteText = (n: string) => { const x = decodeIssueNote(n); return x.reason ? `${d(`ir_${x.reason}`)}: ${x.details}` : n; };
  const [w, events] = await Promise.all([getEnquiryWorkspace(db, enquiryId, before), listDealEvents(db, enquiryId)]);
  const attachmentsOf = await listMessageAttachments(db, w.messages.map((m) => m.id));
  const anyScanning = Array.from(attachmentsOf.values()).some((l) => l.some((a) => a.status === 'scanning'));
  const draft = w.draft;
  const linesOf = (data: Record<string, unknown> | null) => (Array.isArray(data?.lines) ? (data.lines as Record<string, unknown>[]) : []);
  const savedLines = linesOf(draft);
  const now = new Date();
  const current = w.versions.find((v) => v.id === w.quote?.current_version_id);
  // The editor starts from the saved draft, else from the version the buyer last saw. The preview and Send use the saved draft only.
  const initial = draft ?? (current ? draftFromVersion(current, w.items.filter((i) => i.quote_version_id === current.id), new Date(now.getTime() + 8 * 3600_000).toISOString().slice(0, 10)) : null);
  const draftLines = linesOf(initial);
  let preview: ReturnType<typeof calculateQuote> | null = null;
  if (draft && savedLines.length) {
    try {
      preview = calculateQuote({ currency: 'MYR', lines: savedLines.map((l) => ({ description: field(l.description), quantity: field(l.quantity), unit: field(l.unit), unitPrice: field(l.unit_price) })),
        deliveryFee: field(draft.delivery_fee), taxAmount: field(draft.tax_amount) });
    } catch { /* an invalid saved draft stays editable; the server rejects sending it */ }
  }

  const pictures = await visibleAvatars(db, w.messages.map((m) => m.sender_user_id));
  const firstShown = w.messages[0]?.created_at ?? null;
  const items: Item[] = [
    ...w.messages.map((m): Item => ({ at: m.created_at, kind: 'msg', id: m.id, body: m.body, fromBuyer: m.sender_org_id === buyerOrgId, attachments: attachmentsOf.get(m.id) ?? [], senderId: m.sender_user_id })),
    // The latest page always keeps the current quotation card, however many messages came after it.
    ...events.filter((e) => !(w.hasEarlier || before) || !firstShown || e.created_at >= firstShown
      || (!before && e.kind === 'quote.sent' && e.ref_id === w.quote?.current_version_id)).flatMap((e): Item[] => {
      if (e.kind === 'quote.sent') {
        const v = w.versions.find((x) => x.id === e.ref_id);
        return v ? [{ at: e.created_at, kind: 'quote', id: e.id, version: v }] : [];
      }
      return [{ at: e.created_at, kind: 'event', id: e.id, event: e.kind, orderId: e.order_id, note: e.note }];
    }),
  ].sort((a, b) => a.at.localeCompare(b.at));

  const attLabels = {
    scanning: d('attScanning'), blocked: d('attBlocked'), replace: d('attReplace'), download: d('attDownload'),
    downloadName: (name: string) => d('attDownloadName', { name }), openPhoto: (name: string) => d('attOpenPhoto', { name }),
  };
  const viewerLabels = {
    title: d('attViewer'), close: d('close'), prev: d('attPrev'), next: d('attNext'), zoomIn: d('attZoomIn'), zoomOut: d('attZoomOut'), fit: d('attZoomFit'),
    download: d('attDownload'), counter: d('attCounter', { n: '{n}', total: '{total}' }), failed: d('attErr_unreadable'),
  };
  const quoteCard = (v: QuoteVersionRow, id: string) => {
    if (!w.quote) return null;
    const st = versionState(w.quote, v, w.versions, now);
    return <QuotePreviewCard key={id} quotationId={w.quote.id} version={v} state={st} sellerName={sellerName} />;
  };

  const canEditQuote = side === 'seller' && (!w.quote || canDraftQuote(w.quote.status as QuoteStatus, current?.valid_until ?? null, now));
  const filledLines = draftLines.filter((l) => field(l.description)).length;
  const itemRow = (n: number) => {
    const line = draftLines[n - 1] ?? {};
    return (
      <fieldset className="qe-item">
        <legend>{d('qeItem', { n })}</legend>
        <div className="field qe-desc"><label htmlFor={`description${n}`}>{t('description')}</label><input id={`description${n}`} name={`description${n}`} maxLength={500} required={n === 1} defaultValue={field(line.description)} /></div>
        <div className="field"><label htmlFor={`quantity${n}`}>{t('quantity')}</label><input id={`quantity${n}`} name={`quantity${n}`} inputMode="decimal" required={n === 1} defaultValue={field(line.quantity)} /></div>
        <div className="field"><label htmlFor={`unit${n}`}>{t('unit')}</label><input id={`unit${n}`} name={`unit${n}`} maxLength={40} required={n === 1} defaultValue={field(line.unit)} /></div>
        <div className="field"><label htmlFor={`unitPrice${n}`}>{t('unitPrice')}</label><input id={`unitPrice${n}`} name={`unitPrice${n}`} inputMode="decimal" required={n === 1} defaultValue={field(line.unit_price)} /></div>
      </fieldset>
    );
  };
  const form = (
      <ActionForm action={saveQuoteAction} submitLabel={t('saveDraft')} variant="secondary" restore className="form qe-form">
        <input type="hidden" name="enquiryId" value={enquiryId} /><input type="hidden" name="expectedVersion" value={w.quote?.version ?? 0} />
        <section className="qe-sec">
          <h3>{d('qeScopeTitle')}</h3>
          <div className="field"><label htmlFor="scope">{t('scope')}</label><textarea id="scope" name="scope" minLength={3} maxLength={2000} required defaultValue={field(initial?.scope)} /></div>
        </section>
        <section className="qe-sec">
          <h3>{d('qeItemsTitle')}</h3>
          <QuoteLines rows={[1, 2, 3, 4, 5].map((n) => itemRow(n))} initial={filledLines} addLabel={d('qeAddItem')} limitNote={d('qeItemLimit')} />
        </section>
        <section className="qe-sec">
          <h3>{d('qeChargesTitle')}</h3>
          <div className="qe-grid">
            <div className="field"><label htmlFor="deliveryFee">{t('deliveryFee')}</label><input id="deliveryFee" name="deliveryFee" inputMode="decimal" defaultValue={field(initial?.delivery_fee) || '0'} /></div>
            <div className="field"><label htmlFor="taxAmount">{t('taxAmount')}</label><input id="taxAmount" name="taxAmount" inputMode="decimal" defaultValue={field(initial?.tax_amount) || '0'} /></div>
          </div>
          <div className="field"><label htmlFor="taxTreatment">{t('taxTreatment')}</label><input id="taxTreatment" name="taxTreatment" minLength={3} maxLength={500} required defaultValue={field(initial?.tax_treatment)} /></div>
        </section>
        <section className="qe-sec">
          <h3>{d('qeDeliveryTitle')}</h3>
          <div className="qe-grid">
            <div className="field"><label htmlFor="deliveryTiming">{t('deliveryTiming')}</label><input id="deliveryTiming" name="deliveryTiming" minLength={3} maxLength={500} required defaultValue={field(initial?.delivery_timing)} /></div>
            <div className="field"><label htmlFor="validUntil">{t('validUntil')}</label><input id="validUntil" type="date" name="validUntil" required defaultValue={field(initial?.valid_until).slice(0, 10)} /></div>
          </div>
          <fieldset className="booking-fields">
            <legend>{d('termsTitle')}</legend>
            <p className="mut">{d('termsHelp')}</p>
            <div className="qe-grid">
              <div className="field"><label htmlFor="bookingDate">{d('bookingDate')}</label><input id="bookingDate" type="date" name="bookingDate" required defaultValue={field(initial?.booking_date)} /></div>
              <div className="field"><label htmlFor="completionBy">{d('completionBy')}</label><input id="completionBy" type="date" name="completionBy" defaultValue={field(initial?.completion_by)} /></div>
            </div>
            <div className="field"><label htmlFor="depositTerms">{d('depositTerms')}</label><textarea id="depositTerms" name="depositTerms" minLength={3} maxLength={500} required defaultValue={field(initial?.deposit_terms)} /><small className="mut">{d('depositHint')}</small></div>
            <div className="field"><label htmlFor="cancellationOption">{d('cancellation')}</label>
              <select key={field(initial?.cancellation_option)} id="cancellationOption" name="cancellationOption" required defaultValue={field(initial?.cancellation_option)}>
                <option value="" disabled>{d('cancellationChoose')}</option>
                {CANCELLATION_OPTIONS.map((o) => <option key={o} value={o}>{d(`canc_${o}`)}</option>)}
              </select>
            </div>
            <div className="field"><label htmlFor="cancellationText">{d('cancellationText')}</label><textarea id="cancellationText" name="cancellationText" maxLength={500} defaultValue={field(initial?.cancellation_text)} /></div>
          </fieldset>
        </section>
        <section className="qe-sec">
          <h3>{d('qeMoreTitle')}</h3>
          <div className="field"><label htmlFor="terms">{t('terms')}</label><textarea id="terms" name="terms" maxLength={2000} defaultValue={field(initial?.terms)} /></div>
          <div className="field"><label htmlFor="exclusions">{t('exclusions')}</label><textarea id="exclusions" name="exclusions" maxLength={2000} defaultValue={field(initial?.exclusions)} /></div>
        </section>
        <QuoteEstimate title={d('qeEstimate')} note={d('qeEstimateNote')} subtotalLabel={d('quoteSubtotal')} deliveryLabel={d('quoteDeliveryFee')} taxLabel={d('quoteTax')} totalLabel={d('quoteTotal')} incomplete={d('qeEstimateEmpty')} />
      </ActionForm>
  );
  const editor = (
    <UnsavedGuard savedKey={draft ? `v${w.quote?.version}` : 'none'} message={d('unsavedChanges')} editor={form}>
      {draft && w.quote ? (
        <div className="qcard" style={{ marginTop: 12 }}>
          <strong>{d('previewTitle')}</strong>
          <p className="mut" style={{ margin: '4px 0' }}>{d('previewNote')}</p>
          <p style={{ margin: '0 0 6px' }}>{field(draft.scope)}</p>
          {preview ? (
            <>
              <ul className="qcard-lines">{preview.lines.map((l, i) => <li key={i}><span>{l.description} · {l.quantity} {l.unit} × {formatAmount(l.unitPrice)}</span><span>{money('MYR', l.lineTotal)}</span></li>)}</ul>
              <QuoteSums currency="MYR" subtotal={preview.subtotal} deliveryFee={preview.deliveryFee} taxAmount={preview.taxAmount} taxTreatment={field(draft.tax_treatment)} />
            </>
          ) : null}
          <p className="qcard-total"><span>{d('quoteTotal')}</span><strong>{preview ? money('MYR', preview.total) : 'MYR —'}</strong></p>
          <p className="mut" style={{ margin: 0 }}>{d('quoteDelivery')}: {field(draft.delivery_timing)}</p>
          <p className="mut" style={{ margin: '4px 0 0' }}>{d('validUntil', { date: field(draft.valid_until) ? fmt.dateTime(new Date(field(draft.valid_until)), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }) : '—' })}</p>
          {field(draft.terms) ? <p className="mut" style={{ margin: '4px 0 0' }}>{d('quoteTerms')}: {field(draft.terms)}</p> : null}
          {field(draft.exclusions) ? <p className="mut" style={{ margin: '4px 0 0' }}>{d('quoteExclusions')}: {field(draft.exclusions)}</p> : null}
          <BookingTerms headingLevel={4} terms={{ booking_date: field(draft.booking_date) || null, completion_by: field(draft.completion_by) || null, deposit_terms: field(draft.deposit_terms) || null,
            cancellation_option: field(draft.cancellation_option) || null, cancellation_text: field(draft.cancellation_text) || null }} />
          {draft.booking_date ? null : <p className="message message-error" role="note">{d('termsMissing')}</p>}
          <ActionForm action={sendQuoteAction} submitLabel={t('sendQuote')}>
            <input type="hidden" name="enquiryId" value={enquiryId} /><input type="hidden" name="quotationId" value={w.quote.id} />
            <input type="hidden" name="expectedVersion" value={w.quote.version} />
          </ActionForm>
        </div>
      ) : null}
    </UnsavedGuard>
  );

  return (
    <section aria-labelledby="conversation-title" className="conv">
      <h2 id="conversation-title" className="sr">{t('conversation')}</h2>
      <div className="msg-body" data-testid="conversation">
        {w.hasEarlier && w.messages[0] ? (
          <p className="deal-earlier"><Link href={`/enquiries/${enquiryId}?before=${encodeURIComponent(w.messages[0].created_at)}`} className="btn btn-secondary btn-sm">{d('earlier')}</Link></p>
        ) : null}
        {items.length === 0 ? (
          <div className="thread-empty">
            <span className="thread-empty-ico" aria-hidden="true"><Icon name="message" size={22} /></span>
            <strong>{d('threadEmptyTitle', { name: side === 'buyer' ? sellerName : buyerName })}</strong>
            <span className="mut">{d('noMessages')}</span>
          </div>
        ) : null}
        {items.map((it, i) => {
          // A day separator whenever the Malaysian calendar day changes; the sender's name only at the start of a run of their messages.
          const day = mytDayKey(it.at);
          const newDay = i === 0 || day !== mytDayKey(items[i - 1]!.at);
          const rel = newDay ? dayRelation(day, now) : null;
          const sep = newDay ? (
            <div key={`day-${day}`} className="dsep" role="separator" aria-label={rel === 'date' ? undefined : d(rel === 'today' ? 'today' : 'yesterday')}>
              <span>{rel === 'today' ? d('today') : rel === 'yesterday' ? d('yesterday') : fmt.dateTime(mytDay(day), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}</span>
            </div>
          ) : null;
          const prev = items[i - 1];
          let node: ReactNode;
          if (it.kind === 'msg') {
            const mine = it.fromBuyer === (side === 'buyer');
            const sameRun = !newDay && prev?.kind === 'msg' && prev.fromBuyer === it.fromBuyer;
            node = <div key={it.id} className={`${mine ? 'bub me' : 'bub them'}${sameRun ? ' bub-cont' : ''}`}>
              {sameRun ? null : mine ? <span className="sr">{d('youPrefix')}</span> : <span className="bub-who">{it.senderId && pictures.has(it.senderId) ? <UserAvatar userId={it.senderId} name={it.fromBuyer ? buyerName : sellerName} has size={22} /> : null}{it.fromBuyer ? buyerName : sellerName} <span className="bub-role">· {it.fromBuyer ? tc('buyer') : tc('seller')}</span></span>}
              {it.attachments.length ? <AttachmentList items={it.attachments} locale={locale} labels={attLabels} /> : null}
              {it.body ? <span className="bub-text">{it.body}</span> : null}
              <time className="bub-meta" dateTime={it.at} title={formatMyt(it.at, locale)}>{shortTime(it.at)}</time>
            </div>;
          } else if (it.kind === 'quote') {
            node = quoteCard(it.version, it.id);
          } else {
            const isOrder = it.event.startsWith('order.');
            node = <p key={it.id} className={`deal-event dev-line${isOrder ? ' is-order' : ''}`} data-event={it.event}>
              <Icon name={isOrder ? 'check' : 'file'} size={16} />
              <span className="dev-text">
                <strong>{d(`ev_${it.event.replace('.', '_')}`)}</strong>
                {it.note ? <span className="dev-note"> · {noteText(it.note)}</span> : null}
                <time dateTime={it.at} title={formatMyt(it.at, locale)}> · {shortTime(it.at)}</time>
              </span>
              {it.orderId && it.event === 'order.created' ? <Link href={`/orders/${it.orderId}`} className="dev-link">{d('viewOrder')}</Link> : null}
            </p>;
          }
          return <Fragment key={it.id}>{sep}{node}</Fragment>;
        })}
        <ScrollToLatest skip={Boolean(before)} />
        <AttachmentViewer labels={viewerLabels} />
        {anyScanning ? <ScanWatcher /> : null}
      </div>
      <div className="msg-composer">
        <MessageComposer action={messageAction} enquiryId={enquiryId} sendKey={randomUUID()} labels={{ composer: d('composerLabel'), send: d('send') }} />
        {canEditQuote ? (
          <p className="msg-tools">
            <QuoteDialog defaultOpen={editOpen} buttonLabel={initial ? d('editQuote') : d('createQuote')} title={d('quoteEditorTitle')} hint={d('quoteEditorHint')} closeLabel={d('close')}>
              <dl className="qe-info">
                <div><dt>{d('qeFrom')}</dt><dd>{sellerName}</dd></div>
                <div><dt>{d('qeTo')}</dt><dd>{buyerName}</dd></div>
                <div><dt>{d('reference')}</dt><dd>{w.quote ? quoteRef(w.quote.id) : d('qeRefNew')}</dd></div>
                <div><dt>{d('qeCurrency')}</dt><dd>MYR</dd></div>
              </dl>
              {editor}
            </QuoteDialog>
          </p>
        ) : null}
      </div>
    </section>
  );
}
