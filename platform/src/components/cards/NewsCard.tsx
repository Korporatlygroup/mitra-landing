import Cover from '@/components/insights/Cover';
import { Link } from '@/i18n/navigation';
import type { NewsCategory } from '@/server/services/news';

/** A news card: the article's picture on top, then topic, headline, summary and date. The whole card opens the article. */
export default function NewsCard({ id, title, summary, category, categoryKey, coverPath, publisher, date, readLabel }: { id: string; title: string; summary: string; category: string; categoryKey?: NewsCategory; coverPath?: string | null; publisher?: string | null; date: string; readLabel: string }) {
  return (
    <article className="ncard icard">
      {categoryKey ? <Cover path={coverPath} category={categoryKey} sizes="(max-width: 639px) 100vw, 24rem" /> : null}
      <div className="icard-body">
        <div className="meta">
          <span className="chip-x brand">{category}</span>
          <span>{[publisher, date].filter(Boolean).join(' · ')}</span>
        </div>
        <h3>
          <Link href={`/news/${id}`}>{title}</Link>
        </h3>
        <p>{summary}</p>
        <span className="dcard-go" aria-hidden="true">
          {readLabel}
        </span>
      </div>
    </article>
  );
}
