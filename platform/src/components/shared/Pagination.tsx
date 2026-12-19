import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';

/** Pages to show: the first, the last, and a window around the current page, with gaps marked by null. */
export function pageWindow(current: number, total: number, around = 1): (number | null)[] {
  const keep = new Set([1, total, ...Array.from({ length: around * 2 + 1 }, (_, i) => current - around + i)].filter((n) => n >= 1 && n <= total));
  const sorted = [...keep].sort((a, b) => a - b);
  const out: (number | null)[] = [];
  sorted.forEach((n, i) => {
    if (i > 0 && n - sorted[i - 1]! > 1) out.push(null);
    out.push(n);
  });
  return out;
}

/**
 * Link-based pagination (works without JavaScript, keeps filters in the address). `hrefFor(page)` returns the address of a page.
 * Labels are passed already translated: `label` names the landmark, `prev`/`next` the arrows, `pageLabel(n)` a number's accessible name.
 */
export default function Pagination({
  page,
  pages,
  hrefFor,
  label,
  prev,
  next,
  pageLabel,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
  label: string;
  prev: string;
  next: string;
  pageLabel: (n: number) => string;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label} className="pgn">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="pgn-i pgn-arrow" rel="prev">
          <ChevronLeft size={16} aria-hidden="true" />
          <span>{prev}</span>
        </Link>
      ) : (
        <span className="pgn-i pgn-arrow pgn-off" aria-hidden="true">
          <ChevronLeft size={16} />
          <span>{prev}</span>
        </span>
      )}
      <ol>
        {pageWindow(page, pages).map((n, i) =>
          n === null ? (
            <li key={`gap-${i}`} aria-hidden="true" className="pgn-gap">
              …
            </li>
          ) : (
            <li key={n}>
              <Link href={hrefFor(n)} className="pgn-i" aria-current={n === page ? 'page' : undefined} aria-label={pageLabel(n)}>
                {n}
              </Link>
            </li>
          ),
        )}
      </ol>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className="pgn-i pgn-arrow" rel="next">
          <span>{next}</span>
          <ChevronRight size={16} aria-hidden="true" />
        </Link>
      ) : (
        <span className="pgn-i pgn-arrow pgn-off" aria-hidden="true">
          <span>{next}</span>
          <ChevronRight size={16} />
        </span>
      )}
    </nav>
  );
}
