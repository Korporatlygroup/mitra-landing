'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, useTransition } from 'react';
import { loadPostsAction, loadSocialAction } from '@/app/[locale]/posts/actions';
import { EMPTY_SOCIAL, type Post, type PostBusiness, type PostSocialMap } from '@/lib/posts';
import PostCard from './PostCard';

/** "Business Updates" on the public profile: pinned first, then newest, ten at a time. */
export default function BusinessUpdates({ slug, business, initial, total, accepting, signedIn, social }: { slug: string; business: PostBusiness; initial: Post[]; total: number; accepting: boolean; signedIn: boolean; social: PostSocialMap }) {
  const t = useTranslations('postsView');
  const locale = useLocale();
  const [more, setMore] = useState<Post[]>([]);
  const [moreSocial, setMoreSocial] = useState<PostSocialMap>({});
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
      const counts = await loadSocialAction(next.map((p) => p.id)).catch(() => ({}));
      setMoreSocial((s) => ({ ...s, ...counts }));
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
              social={social[p.id] ?? moreSocial[p.id] ?? EMPTY_SOCIAL}
              signedIn={signedIn}
              accepting={accepting}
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
