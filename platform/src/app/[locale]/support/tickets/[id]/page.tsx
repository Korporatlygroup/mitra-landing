import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import PageHeader from '@/components/shared/PageHeader';
import SupportReply from '@/components/support/SupportReply';
import { DiagnosticsList, Entry, TicketFiles } from '@/components/support/TicketParts';
import Tag from '@/components/ui/Tag';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import { isFinished, statusTone } from '@/lib/support';
import { getTicket } from '@/server/services/support';
import { requireSession } from '@/server/session';

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props) {
  return pageTitle((await params).locale, 'support.my');
}

export default async function TicketPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const s = await requireSession({ locale, path: `/support/tickets/${id}`, requireMfaIfNeeded: false });
  const r = await getTicket(s.supabase, id);
  if (!r.ok) {
    if (r.errorKey === 'not_found') notFound();
    throw new Error(`database read failed: ${r.errorKey}`);
  }
  const k = r.data;
  const t = await getTranslations({ locale, namespace: 'support' });
  const fmt = await getFormatter({ locale });
  const when = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  const finished = isFinished(k.status);
  return (
    <div className="sup">
      <PageHeader title={k.subject} breadcrumbs={{ label: t('title'), items: [{ href: '/support', label: t('title') }, { href: '/support/tickets', label: t('my') }, { label: k.ref }] }} />
      {(await searchParams).sent === '1' ? (
        <p role="status" className="message message-ok" data-testid="support-sent">
          {t('ticket.sent', { ref: k.ref })}
        </p>
      ) : null}
      <p className="sup-meta">
        <span data-testid="ticket-status">
          <Tag tone={statusTone(k.status)}>{t(`statuses.${k.status}`)}</Tag>
        </span>
        <span className="mut">
          {t(`kinds.${k.kind}`)}, {t(`areas.${k.area}`)}
        </span>
      </p>
      <ol className="sup-thread">
        <Entry who={t('ticket.you')} when={when(k.created_at)} tone="user">
          <p className="sup-body">{k.description}</p>
          {k.steps ? (
            <>
              <h2>{t('ticket.steps')}</h2>
              <p className="sup-body">{k.steps}</p>
            </>
          ) : null}
          <TicketFiles files={k.files} locale={locale} />
          {k.diagnostics ? (
            <details>
              <summary>{t('ticket.details')}</summary>
              <DiagnosticsList diagnostics={k.diagnostics} locale={locale} />
            </details>
          ) : null}
        </Entry>
        {k.messages.map((m) => (
          <Entry key={m.id} who={t(m.from_staff ? 'ticket.team' : 'ticket.you')} when={when(m.created_at)} tone={m.from_staff ? 'staff' : 'user'}>
            <p className="sup-body">{m.body}</p>
            <TicketFiles files={m.files} locale={locale} />
          </Entry>
        ))}
      </ol>
      {finished ? <p>{t('ticket.finished', { status: t(`statuses.${k.status}`).toLocaleLowerCase(locale) })}</p> : null}
      <SupportReply ticketId={k.id} finished={finished} />
    </div>
  );
}
