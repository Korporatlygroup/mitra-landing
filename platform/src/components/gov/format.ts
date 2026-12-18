import type { getFormatter } from 'next-intl/server';
import { formatRm } from '@/lib/gov-ui';

type Formatter = Awaited<ReturnType<typeof getFormatter>>;

/** Dates, money and country names as the pages show them. Calendar days are read as UTC; closing times in Malaysia time. */
export function opportunityFormat(fmt: Formatter, locale: string) {
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'UTC' });
  return {
    date,
    range: (from: string, to: string | null) => (to && to !== from ? `${date(from)} – ${date(to)}` : date(from)),
    dateTime: (iso: string) => fmt.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' }),
    money: (v: string) => formatRm(v),
    country: (code: string) => (/^[A-Z]{2}$/.test(code) ? (new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code) : code),
  };
}
