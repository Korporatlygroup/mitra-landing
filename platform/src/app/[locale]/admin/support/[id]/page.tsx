import { getFormatter, getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import ActionForm from '@/components/ActionForm';
import PageHeader from '@/components/shared/PageHeader';
import { DiagnosticsList, Entry, TicketFiles } from '@/components/support/TicketParts';
import Tag from '@/components/ui/Tag';
import { pageTitle } from '@/lib/metadata';
import { uuidSchema } from '@/lib/schemas';
import { statusTone, SUPPORT_PRIORITIES, SUPPORT_STATUSES, type AdminTicket } from '@/lib/support';
import { requireSupportStaff } from '@/server/reviewer';
import { adminGetTicket } from '@/server/services/support';
import { retryEmailAction, ticketMessageAction, updateTicketAction } from '../actions';

type Props = { params: Promise<{ locale: string; id: string }> };

export async function generateMetadata({ params }: Props) {
  return pageTitle((await params).locale, 'supportAdmin.title');
}

export default async function AdminTicketPage({ params }: Props) {
  const { locale, id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const { session, allowed } = await requireSupportStaff(locale, `/admin/support/${id}`);
  const t = await getTranslations({ locale });
  const a = (k: string, v?: Record<string, string | number>) => t(`supportAdmin.${k}`, v);
  if (!allowed) {
    return (
      <>
        <PageHeader title={a('title')} />
        <p role="alert" className="message message-error">
          {t('adminList.noAccess')}
        </p>
      </>
    );
  }
  const r = await adminGetTicket(session.supabase, id);
  if (!r.ok) {
    if (r.errorKey === 'not_found') notFound();
    throw new Error(`database read failed: ${r.errorKey}`);
  }
  const k = r.data;
  const fmt = await getFormatter({ locale });
  const when = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' });
  const reporter = k.reporter?.name || k.reporter?.email || a('system');
  // Staff read "Waiting for the user" where the user reads "Awaiting your response".
  const statusLabel = (v: string) => (v === 'awaiting_user' ? a('waitingUser') : t(`support.statuses.${v}`));
  const eventText = (e: AdminTicket['events'][number]) => {
    const label = (v: string | null) => (v ? (e.action === 'priority' ? a(`priorities.${v}`) : statusLabel(v)) : '-');
    if (e.action === 'status' || e.action === 'priority') return a(`events.${e.action}`, { from: label(e.from), to: label(e.to) });
    return e.action === 'assigned' ? a('events.assigned', { to: e.to ?? a('unassigned') }) : a(`events.${e.action}`);
  };
  const statusOptions = SUPPORT_STATUSES.map((v) => (
    <option key={v} value={v}>
      {statusLabel(v)}
    </option>
  ));
  return (
    <>
      <PageHeader title={k.subject} breadcrumbs={{ label: a('title'), items: [{ href: '/admin/support', label: a('back') }, { label: k.ref }] }} />
      <p className="sup-meta">
        <span data-testid="ticket-status">
          <Tag tone={statusTone(k.status)}>{statusLabel(k.status)}</Tag>
        </span>
        <span className="mut">
          {t(`support.kinds.${k.kind}`)}, {t(`support.areas.${k.area}`)}
        </span>
      </p>
      <div className="sup-admin">
        <div>
          <ol className="sup-thread">
            <Entry who={reporter} when={when(k.created_at)} tone="user">
              <p className="sup-body">{k.description}</p>
              {k.steps ? (
                <>
                  <h2>{t('support.ticket.steps')}</h2>
                  <p className="sup-body">{k.steps}</p>
                </>
              ) : null}
              <TicketFiles files={k.files} locale={locale} />
            </Entry>
            {k.messages.map((m) => (
              <Entry key={m.id} who={m.from_staff ? m.author || t('support.ticket.team') : reporter} when={when(m.created_at)} tone={m.internal ? 'note' : m.from_staff ? 'staff' : 'user'} badge={m.internal ? a('internal') : undefined}>
                <p className="sup-body">{m.body}</p>
                <TicketFiles files={m.files} locale={locale} />
              </Entry>
            ))}
          </ol>
          <section className="sup-answer" aria-labelledby="sup-answer-h" data-testid="admin-reply">
            <h2 id="sup-answer-h">{a('reply')}</h2>
            <ActionForm action={ticketMessageAction} submitLabel={a('sendReply')} restore>
              <input type="hidden" name="id" value={k.id} />
              <input type="hidden" name="mode" value="reply" />
              <div className="field">
                <label htmlFor="reply-body">{t('support.ticket.reply')}</label>
                <p className="hint" id="reply-hint">
                  {a('replyHint')}
                </p>
                <textarea id="reply-body" name="body" rows={5} required maxLength={5000} aria-describedby="reply-hint" />
              </div>
              <div className="field">
                <label htmlFor="reply-status">{a('thenStatus')}</label>
                <select id="reply-status" name="status" defaultValue="">
                  <option value="">{a('keepStatus')}</option>
                  {statusOptions}
                </select>
              </div>
            </ActionForm>
          </section>
          <details className="sup-answer" data-testid="admin-note">
            <summary>{a('note')}</summary>
            <ActionForm action={ticketMessageAction} submitLabel={a('saveNote')} variant="secondary" restore>
              <input type="hidden" name="id" value={k.id} />
              <input type="hidden" name="mode" value="note" />
              <div className="field">
                <label htmlFor="note-body">{a('internal')}</label>
                <p className="hint" id="note-hint">
                  {a('noteHint')}
                </p>
                <textarea id="note-body" name="body" rows={3} required maxLength={5000} aria-describedby="note-hint" />
              </div>
            </ActionForm>
          </details>
        </div>
        <div className="sup-side">
          <section aria-labelledby="h-handle" data-testid="admin-handle">
            <h2 id="h-handle">{a('handle')}</h2>
            {/* The key puts the saved values back into the fields after an update. */}
            <ActionForm key={`${k.status}${k.priority}${k.assigned_to}`} action={updateTicketAction} submitLabel={a('save')}>
              <input type="hidden" name="id" value={k.id} />
              <div className="field">
                <label htmlFor="h-status">{a('status')}</label>
                <select id="h-status" name="status" defaultValue={k.status}>
                  {statusOptions}
                </select>
              </div>
              <div className="field">
                <label htmlFor="h-priority">{a('priority')}</label>
                <select id="h-priority" name="priority" defaultValue={k.priority}>
                  {SUPPORT_PRIORITIES.map((v) => (
                    <option key={v} value={v}>
                      {a(`priorities.${v}`)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="h-assigned">{a('assigned')}</label>
                <select id="h-assigned" name="assigned_to" defaultValue={k.assigned_to ?? ''}>
                  <option value="">{a('unassigned')}</option>
                  {k.staff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </ActionForm>
          </section>
          <section aria-labelledby="h-who">
            <h2 id="h-who">{a('reporter')}</h2>
            <p>{k.reporter?.name}</p>
            <p>{k.reporter?.email}</p>
            {k.org_name ? (
              <p>
                {a('business')}: {k.org_name}
              </p>
            ) : null}
          </section>
          <section aria-labelledby="h-tech">
            <h2 id="h-tech">{a('technical')}</h2>
            {k.diagnostics ? <DiagnosticsList diagnostics={k.diagnostics} locale={locale} /> : <p className="mut">{a('noTechnical')}</p>}
          </section>
          <section aria-labelledby="h-mail" data-testid="admin-emails">
            <h2 id="h-mail">{a('emails')}</h2>
            <ul className="sup-log">
              {k.emails.map((e) => (
                <li key={e.id} data-kind={e.kind} data-status={e.status}>
                  <strong>{a(`emailKind.${e.kind}`)}</strong>
                  <span className="mut">
                    {a(`emailStatus.${e.status}`)}
                    {e.sent_at ? `, ${when(e.sent_at)}` : ''}
                    {e.delivery ? `. ${a(`delivery.${e.delivery}`)}` : ''}
                    {e.status !== 'skipped' && e.attempts > 1 ? `, ${a('attempts', { n: e.attempts })}` : ''}
                    {e.last_error && e.status !== 'skipped' ? ` (${e.last_error})` : ''}
                  </span>
                  {e.status === 'failed' ? (
                    <ActionForm action={retryEmailAction} submitLabel={a('retry')} variant="secondary">
                      <input type="hidden" name="id" value={e.id} />
                    </ActionForm>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="h-hist">
            <h2 id="h-hist">{a('history')}</h2>
            <ol className="sup-log">
              {k.events.map((e, i) => (
                <li key={`${e.created_at}-${i}`}>
                  <span>{eventText(e)}</span>
                  <span className="mut">
                    {e.actor || a('system')}, {when(e.created_at)}
                  </span>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
