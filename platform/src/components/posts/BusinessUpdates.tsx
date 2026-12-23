'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { loadPostsAction } from '@/app/[locale]/posts/actions';
import type { Post, PostBusiness } from '@/lib/posts';
import PostCard from './PostCard';
import PublicPostActions from './PublicPostActions';

/** "Business Updates" on the public profile: pinned first, then newest, ten at a time. */
export default function BusinessUpdates({ slug, business, initial, total, accepting, signedIn }: { slug: string; business: PostBusiness; initial: Post[]; total: number; accepting: boolean; signedIn: boolean }) {
  const t = useTranslations('postsView');
  const locale = useLocale();
  const [more, setMore] = useState<Post[]>([]);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const posts = [...initial, ...more.filter((m) => !initial.some((p) => p.id === m.id))];

  const showMore = () =>
    start(async () => {
      setFailed(false);
      const next = await loadPostsAction(slug, initial.length + more.length).catch(() => null);
      if (!next) return setFailed(true);
      if (next.length === 0) setDone(true);
      setMore((m) => [...m, ...next]);
    });

  return (
    <section className="card pf-card" aria-labelledby="pf-updates" id="updates" data-testid="business-updates">
      <h2 id="pf-updates">{t('updates')}</h2>
      <ul className="post-list">
        {posts.map((p) => (
          <li key={p.id}>
            <PostCard
              post={p}
              business={business}
              locale={locale}
              actions={<PublicPostActions postId={p.id} slug={slug} name={business.name ?? ''} accepting={accepting} signedIn={signedIn} next={`/${locale}/directory/${slug}`} />}
            />
          </li>
        ))}
      </ul>
      {!done && initial.length + more.length < total ? (
        <button type="button" className="btn btn-secondary" onClick={showMore} disabled={pending} aria-busy={pending} data-testid="posts-show-more">
          {t('showMore')}
        </button>
      ) : null}
      {failed ? (
        <p role="alert" className="message message-error">
          {t('loadFailed')}
        </p>
      ) : null}
    </section>
  );
}
