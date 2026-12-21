import { getFormatter, getTranslations } from 'next-intl/server';
import { markNotificationReadAction } from '@/app/[locale]/notifications/actions';
import ActionForm from '@/components/ActionForm';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { notificationActionKey, notificationLabelKey, notificationTarget, notificationTone, type NotificationTone } from '@/lib/notification-ui';
import type { NotificationRow } from '@/server/services/verification';

const ICON: Record<NotificationTone, IconName> = { quote: 'file', message: 'message', request: 'board', order: 'check', opportunity: 'target', review: 'shield', team: 'users', sourcing: 'globe', other: 'bell' };
const MYT = 'Asia/Kuala_Lumpur';
const dayKey = (d: Date) => d.toLocaleDateString('en-CA', { timeZone: MYT });
const daysAgo = (n: number) => dayKey(new Date(Date.now() - n * 86_400_000));

/** Notification rows grouped as Today / Earlier: what happened, what to do next, when, a link to the record itself and a "Mark as read" action (RPC mark_notification_read). */
export default async function NotificationList({ locale, items }: { locale: string; items: NotificationRow[] }) {
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const today = dayKey(new Date());
  const groups = [
    { key: 'today', rows: items.filter((n) => dayKey(new Date(n.created_at)) === today) },
    { key: 'yesterday', rows: items.filter((n) => dayKey(new Date(n.created_at)) === daysAgo(1)) },
    { key: 'earlier', rows: items.filter((n) => ![today, daysAgo(1)].includes(dayKey(new Date(n.created_at)))) },
  ].filter((g) => g.rows.length > 0);
  return (
    <div className="stack-x" style={{ gap: 20 }}>
      {groups.map((g) => (
        <section key={g.key} aria-label={t(`notifications.${g.key}`)}>
          <h2 className="nlist-h">{t(`notifications.${g.key}`)}</h2>
          <ul className="nlist">
            {g.rows.map((n) => {
              const label = t(notificationLabelKey(n.kind));
              const target = notificationTarget(n);
              return (
                <li key={n.id} className={`nrow nt${n.read_at ? '' : ' unread'}`}>
                  <span className={`nrow-ico tone-${notificationTone(n.kind)}`} aria-hidden="true">
                    <Icon name={ICON[notificationTone(n.kind)]} size={20} />
                  </span>
                  <div className="nrow-body">
                    <p className="nrow-title">
                      {label}
                      {n.read_at ? null : <span className="chip-x brand">{t('notifications.new')}</span>}
                    </p>
                    <p className="nrow-do">{t(notificationActionKey(n.kind))}</p>
                    <p className="nrow-time">{fmt.dateTime(new Date(n.created_at), { dateStyle: 'medium', timeStyle: 'short', timeZone: MYT })}</p>
                  </div>
                  <div className="nrow-actions">
                    {target ? (
                      <Link href={target} locale={locale} className="btn btn-secondary btn-sm">
                        {t('notifications.open')}
                        <span className="sr">: {label}</span>
                      </Link>
                    ) : null}
                    {n.read_at ? null : (
                      <ActionForm action={markNotificationReadAction} submitLabel={t('notifications.markRead')} variant="secondary" className="inline-form">
                        <input type="hidden" name="locale" value={locale} />
                        <input type="hidden" name="id" value={n.id} />
                      </ActionForm>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
