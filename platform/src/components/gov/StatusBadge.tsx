import { getTranslations } from 'next-intl/server';
import { publicStatus, type PublicStatus, type StatusInput } from '@/lib/gov-status';

const CLASS: Record<PublicStatus, string> = { open: 'chip chip-good', closing_soon: 'chip chip-warn', upcoming: 'chip', check: 'chip', closed: 'chip' };

/** The status shown to the public. The words carry the meaning; the colour only reinforces it. */
export default async function StatusBadge({ locale, input }: { locale: string; input: StatusInput }) {
  const t = await getTranslations({ locale, namespace: 'gov' });
  const s = publicStatus(input);
  return (
    <span className={CLASS[s]} data-status={s}>
      <span className="p5b-sr">{t('card.status')}: </span>
      {t(`pstatus.${s}`)}
    </span>
  );
}
