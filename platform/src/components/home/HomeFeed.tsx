'use client';

import { FileText, Image as ImageIcon, Video } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type KeyboardEvent } from 'react';
import { loadPostAction, postStatusAction } from '@/app/[locale]/orgs/[id]/business/posts/actions';
import { loadFeedAction } from '@/app/[locale]/posts/actions';
import ConfirmAction from '@/components/business/ConfirmAction';
import FollowButton from '@/components/posts/FollowButton';
import PostCard from '@/components/posts/PostCard';
import { initialsOf } from '@/components/ui/Tag';
import PostComposer from '@/components/workspace/PostComposer';
import { Link } from '@/i18n/navigation';
import type { FormState } from '@/lib/form-state';
import { logoUrl, type FeedFilter, type FeedItem, type FollowState, type Post, type PostBusiness, type PostSocialMap } from '@/lib/posts';
import { loadFollowsAction } from './feed-actions';
import '@/app/[locale]/orgs/[id]/business/posts/owner.css';
import './feed.css';

export interface HomeAuthor { orgId: string; business: PostBusiness; canPublish: boolean }
interface FeedData { items: FeedItem[]; social: PostSocialMap; follows: Record<string, FollowState> }

const PAGE = 10;
const FILTERS: FeedFilter[] = ['latest', 'following', 'saved'];
const slugsOf = (items: FeedItem[]) => items.flatMap((i) => (i.business.slug ? [i.business.slug] : []));

async function readPage(filter: FeedFilter, offset: number): Promise<FeedData | null> {
  const page = await loadFeedAction(filter, offset);
  if (!page) return null;
  return { ...page, follows: await loadFollowsAction(slugsOf(page.items)) };
}

export default function HomeFeed({ author, hasBusiness, initial }: { author: HomeAuthor | null; hasBusiness: boolean; initial: FeedData | null }) {
  const t = useTranslations('feed');
  const tp = useTranslations('posts');
  const locale = useLocale();
  const [filter, setFilter] = useState<FeedFilter>('latest');
  const [data, setData] = useState<FeedData>(initial ?? { items: [], social: {}, follows: {} });
  const [more, setMore] = useState((initial?.items.length ?? 0) === PAGE);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(initial === null);
  const [composing, setComposing] = useState<Post | 'new' | null>(null);
  // The post whose editor is being opened, and whether that failed.
  const [opening, setOpening] = useState<string | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Goes up with every full reload, so that cards start again from the new counts.
  const [round, setRound] = useState(0);
  // The offset counts what was read, so a post that moved between two pages is shown once and nothing is skipped twice.
  const read = useRef(initial?.items.length ?? 0);
  // Only the answer to the newest request is used.
  const latest = useRef(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  async function load(next: FeedFilter, append: boolean) {
    const ticket = ++latest.current;
    setBusy(true);
    setFailed(false);
    const page = await readPage(next, append ? read.current : 0).catch(() => null);
    if (ticket !== latest.current) return;
    setBusy(false);
    if (!page) return setFailed(true);
    read.current = (append ? read.current : 0) + page.items.length;
    setMore(page.items.length === PAGE);
    if (!append) setRound((n) => n + 1);
    setData((old) => {
      if (!append) return page;
      const seen = new Set(old.items.map((i) => i.post.id));
      return {
        items: [...old.items, ...page.items.filter((i) => !seen.has(i.post.id))],
        social: { ...old.social, ...page.social },
        follows: { ...old.follows, ...page.follows },
      };
    });
  }

  function choose(next: FeedFilter) {
    if (next === filter) return;
    setFilter(next);
    setData({ items: [], social: {}, follows: {} });
    setMore(false);
    void load(next, false);
  }

  function onTabKey(e: KeyboardEvent, i: number) {
    const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + FILTERS.length) % FILTERS.length;
    tabs.current[n]?.focus();
    choose(FILTERS[n]!);
  }

  const open = () => {
    setNotice(null);
    setOpenFailed(false);
    setComposing('new');
  };

  /** The feed carries the public version of a post; editing needs the owner's own (with its version and files still being checked). */
  async function openEdit(postId: string) {
    if (!author || opening) return;
    setNotice(null);
    setOpenFailed(false);
    setOpening(postId);
    const own = await loadPostAction(author.orgId, postId).catch(() => null);
    setOpening(null);
    if (own) setComposing(own);
    else setOpenFailed(true);
  }

  async function remove(prev: FormState, fd: FormData): Promise<FormState> {
    const result = await postStatusAction(prev, fd);
    if (result.status === 'success') {
      const gone = fd.get('postId');
      read.current = Math.max(0, read.current - 1);
      setData((d) => ({ ...d, items: d.items.filter((i) => i.post.id !== gone) }));
      setOpenFailed(false);
      setNotice(tp('done.remove'));
    }
    return result;
  }

  const ownActions = (postId: string) =>
    author?.canPublish ? (
      <div className="feed-own" data-testid="feed-own">
        <button type="button" className="btn btn-sm btn-secondary" onClick={() => void openEdit(postId)} disabled={opening !== null} aria-busy={opening === postId} data-testid="feed-edit">
          {tp('actions.edit')}
        </button>
        <ConfirmAction action={remove} label={tp('actions.remove')} title={tp('removeTitle')} text={tp('removeText')} confirmLabel={tp('removeYes')} cancelLabel={tp('cancel')}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="orgId" value={author.orgId} />
          <input type="hidden" name="postId" value={postId} />
          <input type="hidden" name="action" value="remove" />
        </ConfirmAction>
      </div>
    ) : undefined;
  const business = author?.business;

  return (
    <>
      {author && business ? (
        <section className="acard feed-composer" data-testid="home-composer" aria-label={t('composerLabel')}>
          <div className="feed-composer-row">
            {business.logo_id ? (
              // eslint-disable-next-line @next/next/no-img-element -- served by our own file route after a permission check
              <img className="post-logo" src={logoUrl(business.logo_id)} alt="" width={44} height={44} />
            ) : (
              <span className="post-logo" aria-hidden="true">
                {initialsOf(business.name ?? '')}
              </span>
            )}
            <button type="button" className="feed-prompt" onClick={open} data-testid="home-composer-open">
              {t('prompt', { name: business.name ?? '' })}
            </button>
          </div>
          <div className="feed-hints">
            {([['photo', ImageIcon], ['video', Video], ['document', FileText]] as const).map(([key, Hint]) => (
              <button key={key} type="button" onClick={open}>
                <Hint size={18} aria-hidden="true" />
                {t(`hint.${key}`)}
              </button>
            ))}
          </div>
        </section>
      ) : !hasBusiness ? (
        <section className="acard feed-create" data-testid="home-composer" aria-label={t('composerLabel')}>
          <p>{t('noBusiness')}</p>
          <Link href="/orgs/new?purpose=sell" className="btn btn-secondary btn-sm">
            {t('createBusiness')}
          </Link>
        </section>
      ) : null}

      <div role="status" className="form-message-slot">
        {notice ? <p className="message message-ok">{notice}</p> : null}
      </div>
      {openFailed ? (
        <p className="message message-error" role="alert">
          {tp('err.network')}
        </p>
      ) : null}

      <a href="#home-side" className="feed-jump">
        {t('jump')}
      </a>

      <section className="feed" aria-labelledby="home-feed">
        <h2 id="home-feed" className="sr">
          {t('title')}
        </h2>
        <div className="feed-tabs" role="tablist" aria-label={t('tabsLabel')}>
          {FILTERS.map((f, i) => (
            <button
              key={f}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`feed-tab-${f}`}
              aria-selected={filter === f}
              aria-controls="home-feed-panel"
              tabIndex={filter === f ? 0 : -1}
              onClick={() => choose(f)}
              onKeyDown={(e) => onTabKey(e, i)}
              data-testid={`feed-tab-${f}`}
            >
              {t(`tabs.${f}`)}
            </button>
          ))}
        </div>

        <div id="home-feed-panel" role="tabpanel" aria-labelledby={`feed-tab-${filter}`} aria-busy={busy}>
          {data.items.length > 0 ? (
            <ul className="post-list">
              {data.items.map((i, n) => {
                const slug = i.business.slug;
                // One Follow button per business, on its newest post here, so that two buttons can never disagree.
                const follow = slug && data.items.findIndex((x) => x.business.slug === slug) === n ? data.follows[slug] : undefined;
                return (
                  <li key={`${round}-${i.post.id}`} className="feed-item" data-testid="feed-item">
                    <PostCard
                      post={i.post}
                      business={i.business}
                      locale={locale}
                      social={data.social[i.post.id]}
                      signedIn
                      headerAction={slug && slug === business?.slug ? ownActions(i.post.id) : slug && follow && !follow.own ? <FollowButton slug={slug} initial={follow.following} followers={follow.followers} signedIn small /> : undefined}
                    />
                  </li>
                );
              })}
            </ul>
          ) : null}

          {busy ? (
            <p className="mut feed-note" role="status">
              {t('loading')}
            </p>
          ) : failed ? (
            <div className="message message-error" role="alert">
              <p>{t('loadFailed')}</p>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void load(filter, data.items.length > 0)}>
                {t('retry')}
              </button>
            </div>
          ) : data.items.length === 0 ? (
            <div className="empty-x">
              <h3>{t(`empty.${filter}Title`)}</h3>
              <p>{t(`empty.${filter}Text`)}</p>
              {filter === 'saved' ? null : (
                <Link href="/directory" className="btn btn-secondary btn-sm">
                  {t('browse')}
                </Link>
              )}
            </div>
          ) : more ? (
            <button type="button" className="btn btn-secondary feed-more" onClick={() => void load(filter, true)} data-testid="feed-more">
              {t('showMore')}
            </button>
          ) : null}
        </div>
      </section>

      {composing && author ? (
        <PostComposer
          key={composing === 'new' ? 'new' : composing.id}
          orgId={author.orgId}
          post={composing === 'new' ? null : composing}
          business={author.business}
          canPublish={author.canPublish}
          onClose={(message) => {
            const wasNew = composing === 'new';
            setComposing(null);
            setNotice(message);
            if (!message) return;
            // A new post is at the top of Latest; after an edit the reader stays in the list they were in.
            const next = wasNew ? 'latest' : filter;
            setFilter(next);
            void load(next, false);
          }}
        />
      ) : null}
    </>
  );
}
