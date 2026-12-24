import { getFormatter, getTranslations } from 'next-intl/server';
import Tag from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { statusTone, type TicketSummary } from '@/lib/support';

export default async function TicketRows({ tickets, locale }: { tickets: TicketSummary[]; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'support' });
  const fmt = await getFormatter({ locale });
  return (
    <ul className="sup-rows">
      {tickets.map((k) => (
        <li key={k.id}>
          <Link href={`/support/tickets/${k.id}`} data-testid="my-ticket">
            <span className="sup-row-text">
              <strong>{k.subject}</strong>
              <span className="mut">
                {k.ref}, {t(`kinds.${k.kind}`)}, {t('updated', { when: fmt.dateTime(new Date(k.updated_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' }) })}
              </span>
            </span>
            <Tag tone={statusTone(k.status)}>{t(`statuses.${k.status}`)}</Tag>
          </Link>
        </li>
      ))}
    </ul>
  );
}
