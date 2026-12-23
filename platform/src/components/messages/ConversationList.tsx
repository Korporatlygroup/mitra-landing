import { getFormatter, getTranslations } from 'next-intl/server';
import ConversationFilter from './ConversationFilter';
import { initialsOf, paletteFor } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { dayRelation, mytDayKey, unreadByConversation } from '@/lib/deal-view';
import { listConversationNames } from '@/server/services/enquiries';
import type { Db } from '@/server/services/result';

interface Row {
  id: string;
  topic: string;
  status: string;
  created_at: string;
  opening_note: string | null;
  buyer_org_id: string;
  seller_org_id: string;
}

/**
 * Left pane of Messages: the user's conversations, newest activity first: who it is with, what it is about, the last message and its time, the person's role,
 * the conversation status and how many of their notifications about it are still unread (INOK has no per-message read receipts).
 */
export default async function ConversationList({ db, locale, activeId, myOrgIds = [] }: { db: Db; locale: string; activeId?: string; myOrgIds?: string[] }) {
  const t = await getTranslations({ locale });
  const u = await getTranslations({ locale, namespace: 'uiDeal' });
  const d = await getTranslations({ locale, namespace: 'deals' });
  const fmt = await getFormatter({ locale });
  const now = new Date();
  // Today shows the time, yesterday says so, anything older shows the date: the list stays short and scannable.
  const when = (at: string) => {
    const rel = dayRelation(mytDayKey(at), now);
    return rel === 'yesterday' ? d('yesterday') : fmt.dateTime(new Date(at), rel === 'today' ? { timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' } : { day: 'numeric', month: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  };
  const { data } = await db.from('enquiries').select('id, topic, status, created_at, opening_note, buyer_org_id, seller_org_id').order('created_at', { ascending: false }).limit(50);
  const rows = (data ?? []) as Row[];
  const ids = rows.map((r) => r.id);
  const last = new Map<string, { body: string; at: string; org: string }>();
  if (ids.length) {
    const { data: msgs } = await db.from('enquiry_messages').select('enquiry_id, body, created_at, sender_org_id').in('enquiry_id', ids).order('created_at', { ascending: false }).limit(300);
    for (const m of msgs ?? []) if (!last.has(m.enquiry_id)) last.set(m.enquiry_id, { body: m.body, at: m.created_at, org: m.sender_org_id as string });
  }
  const names = await listConversationNames(db, rows, myOrgIds);
  let unread = new Map<string, number>();
  if (ids.length) {
    const [quotes, orders, notes] = await Promise.all([
      db.from('quotations').select('id, enquiry_id').in('enquiry_id', ids),
      db.from('orders').select('id, enquiry_id').in('enquiry_id', ids),
      db.from('notifications').select('entity_type, entity_id').is('read_at', null).in('entity_type', ['enquiry', 'quotation', 'order']).limit(500),
    ]);
    unread = unreadByConversation(
      (notes.data ?? []) as { entity_type: string | null; entity_id: string | null }[],
      new Map((quotes.data ?? []).map((q) => [q.id as string, q.enquiry_id as string])),
      new Map((orders.data ?? []).map((o) => [o.id as string, o.enquiry_id as string])),
    );
  }
  const sorted = [...rows].sort((a, b) => (last.get(b.id)?.at ?? b.created_at).localeCompare(last.get(a.id)?.at ?? a.created_at));

  if (sorted.length === 0) return null;
  return (
    <ConversationFilter label={t('biz2.messages.search')} noMatch={t('biz2.messages.noMatch')}>
    <nav aria-label={t('biz2.messages.list')} className="chat-list">
      {sorted.map((r) => {
        const l = last.get(r.id);
        const n = r.id === activeId ? 0 : (unread.get(r.id) ?? 0);
        const name = names.get(r.id) ?? t('enq.customerHidden');
        const pal = paletteFor(name);
        const role = myOrgIds.length ? (myOrgIds.includes(r.buyer_org_id) ? u('youBuyer') : u('youSeller')) : null;
        return (
          <Link key={r.id} href={`/enquiries/${r.id}`} className={`chat${n ? ' has-new' : ''}`} data-chat={`${name} ${r.topic} ${l ? (l.body || d('attPreview')) : r.opening_note ?? ''}`} aria-current={r.id === activeId ? 'page' : undefined}>
            <span className="av chat-av" style={{ background: pal.tint, color: pal.c1 }} aria-hidden="true">
              {initialsOf(name)}
              {n ? <i className="chat-dot" /> : null}
            </span>
            <span className="chat-main">
              <span className="chat-row">
                <strong className="chat-name">{name}</strong>
                <time dateTime={l?.at ?? r.created_at} title={fmt.dateTime(new Date(l?.at ?? r.created_at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })}>{when(l?.at ?? r.created_at)}</time>
              </span>
              <span className="chat-topic">{r.topic}</span>
              <span className="chat-last">
                <span className="ellipsis">{l && myOrgIds.includes(l.org) ? d('youPrefix') : ''}{l ? (l.body || d('attPreview')) : r.opening_note ?? t(`enq.statuses.${r.status}`)}</span>
                {n ? <span className="chat-new" aria-label={u('newSr', { n })}>{n}</span> : null}
              </span>
              <span className="chat-tags">
                <span className="chip-x">{t(`enq.statuses.${r.status}`)}</span>
                {role && myOrgIds.length > 1 ? <span className="chat-role">{role}</span> : null}
              </span>
            </span>
          </Link>
        );
      })}
    </nav>
    </ConversationFilter>
  );
}
