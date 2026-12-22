import { getFormatter, getTranslations } from 'next-intl/server';
import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import ConversationList from '@/components/messages/ConversationList';
import { KeyValues } from '@/components/deals/DealParts';
import DetailsPanel, { DealWorkspace, DetailsToggle } from '@/components/deals/DetailsPanel';
import { versionLabel, versionTone } from '@/components/deals/QuotePreviewCard';
import Breadcrumbs from '@/components/shared/Breadcrumbs';
import { Skeleton } from '@/components/shared/Skeleton';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { initialsOf, paletteFor } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { mytDay, quoteRef, versionState } from '@/lib/deal-view';
import { money } from '@/lib/money';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import { getOrderForEnquiry } from '@/server/services/deals';
import { getEnquiry, getEnquiryParties } from '@/server/services/directory';
import { getQuotationView } from '@/server/services/enquiries';
import { markNotificationRead } from '@/server/services/verification';
import { requireSession } from '@/server/session';
import DealSidebar from './DealSidebar';
import P4Workspace from './P4Workspace';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'enq.title');
}

const ORDER_TONE = (s: string) => (s === 'completed' ? 'green' : s === 'disputed' ? 'red' : s === 'cancelled' ? 'neutral' : 'gold') as 'green' | 'red' | 'neutral' | 'gold';

function ListSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="skel-list">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="skel-row" aria-hidden="true"><Skeleton width={40} height={40} /><span><Skeleton width="70%" height={14} /><Skeleton width="90%" /></span></div>
      ))}
    </div>
  );
}
function ThreadSkeleton({ label }: { label: string }) {
  return (
    <div role="status" aria-busy="true" aria-label={label} className="skel-thread">
      <Skeleton width="55%" height={44} className="skel-bub" /><Skeleton width="40%" height={44} className="skel-bub skel-me" /><Skeleton width="62%" height={64} className="skel-bub" />
    </div>
  );
}

/**
 * One conversation: the list on the left, the thread in the middle and the deal details (enquiry, quotation, agreement) in a collapsible
 * panel on the right. On phones the list is hidden and the thread has its own back link; the details panel opens on request.
 */
export default async function EnquiryPage({ params, searchParams }: { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ before?: string; edit?: string }> }) {
  const { locale, id } = await params;
  const { before, edit } = await searchParams;
  if (!uuidSchema.safeParse(id).success) notFound();
  const session = await requireSession({ locale, requireOrg: true, path: `/enquiries/${id}` });
  const t = await getTranslations({ locale });
  const d = await getTranslations({ locale, namespace: 'deals' });
  const u = await getTranslations({ locale, namespace: 'uiDeal' });
  const fmt = await getFormatter({ locale });
  const db = session.supabase;
  const [e, parties, order] = await Promise.all([getEnquiry(db, id), getEnquiryParties(db, id), getOrderForEnquiry(db, id)]);
  if (!e || !parties.ok) notFound();
  const p = parties.data;
  const { data: qrow } = await db.from('quotations').select('id').eq('enquiry_id', id).maybeSingle();
  const qv = qrow ? await getQuotationView(db, qrow.id) : null;

  // Opening the conversation marks this person's notifications about it (messages, its quotation, its agreement) as read.
  const targets = [`enquiry:${id}`, ...(qv ? [`quotation:${qv.quote.id}`] : []), ...(order ? [`order:${order.id}`] : [])];
  const { data: unread } = await db.from('notifications').select('id,entity_type,entity_id').is('read_at', null).in('entity_id', targets.map((x) => x.split(':')[1]!));
  for (const n of (unread ?? []) as { id: string; entity_type: string; entity_id: string }[]) {
    if (targets.includes(`${n.entity_type}:${n.entity_id}`)) await markNotificationRead(db, n.id);
  }

  const beforeIso = before && !Number.isNaN(Date.parse(before)) ? new Date(before).toISOString() : null;
  const list = <Suspense fallback={<ListSkeleton label={d('loadingList')} />}><ConversationList db={db} locale={locale} activeId={id} myOrgIds={session.memberships.map((m) => m.org.id)} /></Suspense>;
    const buyerName = p.buyer_name ?? t('enq.customerHidden');
  const other = p.you_are === 'buyer' ? p.seller_name : buyerName;
  const pal = paletteFor(other ?? id);
  const day = (x: string) => fmt.dateTime(mytDay(x), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' });

  const cur = qv?.versions.find((v) => v.id === qv.quote.current_version_id) ?? null;
  const curState = qv && cur ? versionState(qv.quote, cur, qv.versions, new Date()) : null;
  const curLabel = curState ? await versionLabel(curState) : null;

  return (
    <div className="wide">
      <DealWorkspace>
        <Link href="/enquiries" className="btn btn-secondary btn-sm dw-back" aria-label={d('back')}><Icon name="back" size={16} /> <span>{d('back')}</span></Link>
        <div className="card dw-list">{list}</div>
        <section className="card dw-thread" aria-labelledby="dw-title">
          <header className="dw-head">
            <span className="av" style={{ background: pal.tint, color: pal.c1 }} aria-hidden="true">{initialsOf(other ?? e.topic)}</span>
            <div className="dw-head-main">
              <h1 id="dw-title">{e.topic}</h1>
              <p className="mut">{other} · <span className="dw-role">{p.you_are === 'buyer' ? u('youBuyer') : u('youSeller')}</span></p>
            </div>
            <span className="chip-x dw-status">{t(`enq.statuses.${e.status}`)}</span>
            {order ? <Link href={`/orders/${order.id}`} className="btn btn-primary btn-sm">{d('viewOrder')}</Link> : null}
            <DetailsToggle showLabel={d('showDetails')} hideLabel={d('hideDetails')} />
          </header>
          <Suspense fallback={<ThreadSkeleton label={d('loadingThread')} />}>
          <P4Workspace db={db} enquiryId={id} side={p.you_are} buyerOrgId={e.buyer_org_id} sellerName={p.seller_name ?? ''} buyerName={buyerName} before={beforeIso} editOpen={edit === '1'} />
          </Suspense>
        </section>
        <DetailsPanel title={u('context')} hideLabel={d('hideDetails')}>
          <KeyValues headingLevel={3} title={u('enquiry')} rows={[
            [t('enq.buyer'), buyerName],
            [t('enq.seller'), p.seller_slug ? <Link href={`/directory/${p.seller_slug}`} locale={locale}>{p.seller_name}</Link> : p.seller_name],
            [d('product'), e.topic],
            [t('enq.started'), `${fmt.dateTime(new Date(e.created_at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })} MYT`],
            [t('enq.status'), t(`enq.statuses.${e.status}`)],
          ]} />
          {e.opening_note ? <p className="mut dpanel-note">{e.opening_note}</p> : null}
          {e.buyer_request_id && p.you_are === 'buyer' ? <p><Link href={`/requests/${e.buyer_request_id}`} className="btn btn-secondary btn-sm">{t('biz2.messages.viewRequest')}</Link></p> : null}

          <section className="dkv dpanel-sec">
            <h3 className="dkv-h">{u('quotation')}</h3>
            {qv && cur && curState ? (
              <>
                <dl className="dkv-list">
                  <div className="dkv-row"><dt>{u('reference')}</dt><dd>{quoteRef(qv.quote.id)} · {u('version', { n: cur.version_number })}</dd></div>
                  <div className="dkv-row"><dt>{t('enq.status')}</dt><dd><span className={`chip-x ${versionTone(curState)}`}>{curLabel}</span></dd></div>
                  <div className="dkv-row"><dt>{u('total')}</dt><dd className="num"><strong>{money(cur.currency, cur.total)}</strong></dd></div>
                  {cur.booking_date ? <div className="dkv-row"><dt>{u('serviceDate')}</dt><dd>{day(cur.booking_date)}</dd></div> : null}
                </dl>
                <p><Link href={`/enquiries/quotation/${qv.quote.id}`} className="btn btn-secondary btn-sm">{u('viewQuotation')}</Link></p>
              </>
            ) : <p className="mut">{u('noQuotation')}</p>}
          </section>

          <section className="dkv dpanel-sec">
            <h3 className="dkv-h">{u('agreement')}</h3>
            {order ? (
              <>
                <dl className="dkv-list">
                  <div className="dkv-row"><dt>{d('reference')}</dt><dd><Link href={`/orders/${order.id}`}>{order.reference}</Link></dd></div>
                  <div className="dkv-row"><dt>{d('orderStatus')}</dt><dd><StatusBadge label={d(`os_${order.status}`)} tone={ORDER_TONE(order.status)} /></dd></div>
                  <div className="dkv-row"><dt>{u('agreedAmount')}</dt><dd className="num"><strong>{money(order.currency, order.total)}</strong></dd></div>
                  {order.service_date ? <div className="dkv-row"><dt>{u('serviceDate')}</dt><dd>{day(order.service_date)}</dd></div> : null}
                </dl>
                <p><Link href={`/orders/${order.id}`} className="btn btn-secondary btn-sm">{u('viewAgreement')}</Link></p>
              </>
            ) : <p className="mut">{u('noAgreement')}</p>}
          </section>

          <p className="mut dpanel-help"><strong>{d('helpLinks')}</strong><br />
            {p.seller_slug ? <><Link href={`/directory/${p.seller_slug}`} locale={locale}>{d('verifyLink')}</Link><br /></> : null}
            <Link href="/complaints" locale={locale}>{d('reportLink')}</Link></p>
          <DealSidebar db={db} enquiryId={id} side={p.you_are} />
        </DetailsPanel>
      </DealWorkspace>
    </div>
  );
}
