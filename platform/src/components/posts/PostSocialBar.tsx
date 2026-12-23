'use client';

import { Bookmark, Heart, Link2, MessageCircle, Send, Share2 } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { likePostAction, loadSocialAction, savePostAction, type SocialResult } from '@/app/[locale]/posts/actions';
import { usePopover } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import type { PostSocial } from '@/lib/posts';
import CommentThread from './CommentThread';
import ReportPost from './ReportPost';
import { useSignIn } from './useSignIn';

const noSubscription = () => () => {};
const useCanShare = () => useSyncExternalStore(noSubscription, () => typeof navigator.share === 'function', () => false);

/** Share menu: the phone's share sheet where there is one, and always "Copy link" to the post's own address. */
function ShareMenu({ postId, title }: { postId: string; title: string }) {
  const t = useTranslations('social');
  const locale = useLocale();
  const canShare = useCanShare();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<'copied' | 'copyFailed' | null>(null);
  const ref = usePopover(open, () => setOpen(false));
  const url = () => `${window.location.origin}/${locale}/posts/${postId}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url());
      setNote('copied');
    } catch {
      setNote('copyFailed');
    }
    setOpen(false);
  };
  const share = async () => {
    setOpen(false);
    // Closing the share sheet is not a failure.
    await navigator.share({ title, url: url() }).catch(() => undefined);
  };
  return (
    <div className="post-share" ref={ref}>
      <button type="button" className="post-act" aria-expanded={open} onClick={() => { setNote(null); setOpen((v) => !v); }} data-testid="post-share">
        <Share2 size={18} aria-hidden="true" />
        {t('share')}
      </button>
      {open ? (
        <div className="post-share-menu">
          <button type="button" className="post-act" onClick={copy} data-testid="post-copy-link">
            <Link2 size={18} aria-hidden="true" />
            {t('copyLink')}
          </button>
          {canShare ? (
            <button type="button" className="post-act" onClick={share}>
              <Send size={18} aria-hidden="true" />
              {t('shareVia')}
            </button>
          ) : null}
        </div>
      ) : null}
      <span role="status" className="post-share-note mut">
        {note ? t(note) : ''}
      </span>
    </div>
  );
}

/** Like, comment, save, share, report and message under a post, with the comment thread. */
export default function PostSocialBar({ postId, slug, name, initial, signedIn, accepting }: { postId: string; slug: string | null; name: string; initial: PostSocial; signedIn: boolean; accepting: boolean }) {
  const t = useTranslations('social');
  const te = useTranslations('errors');
  const tp = useTranslations('postsView');
  const signIn = useSignIn();
  const key = `${initial.likes}:${initial.comments}:${initial.liked}:${initial.saved}`;
  const [seen, setSeen] = useState(key);
  const [s, setS] = useState(initial);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'liked' | 'saved' | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Fresh figures from the server replace what is shown (adjusted during render, not in an effect).
  if (seen !== key) {
    setSeen(key);
    setS(initial);
  }

  const toggle = async (field: 'liked' | 'saved', run: (id: string, on: boolean) => Promise<SocialResult>) => {
    if (!signedIn) return signIn.go();
    const on = !s[field];
    const change = (value: boolean) => setS((c) => ({ ...c, [field]: value, likes: field === 'liked' ? Math.max(0, c.likes + (value ? 1 : -1)) : c.likes }));
    change(on);
    setBusy(field);
    setError(null);
    const r = await run(postId, on).catch(() => ({ ok: false as const, errorKey: 'internal' }));
    setBusy(null);
    if (r.ok) return;
    change(!on);
    if (r.errorKey === 'unauthenticated') signIn.go();
    else setError(te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
  };

  const recount = async () => {
    const next = (await loadSocialAction([postId]).catch(() => null))?.[postId];
    if (next) setS(next);
  };

  return (
    <footer className="post-social">
      <div className="post-bar">
        <button type="button" className="post-act post-like" aria-pressed={s.liked} disabled={busy === 'liked'} onClick={() => toggle('liked', likePostAction)} aria-label={t('likeLabel', { n: s.likes })} data-testid="post-like">
          <Heart size={18} aria-hidden="true" />
          {t('like')}
          <span data-testid="post-like-count">{s.likes}</span>
        </button>
        <button type="button" className="post-act" aria-expanded={open} onClick={() => setOpen((v) => !v)} aria-label={t('commentLabel', { n: s.comments })} data-testid="post-comment-toggle">
          <MessageCircle size={18} aria-hidden="true" />
          {t('comment')}
          <span data-testid="post-comment-count">{s.comments}</span>
        </button>
        <button type="button" className="post-act post-keep" aria-pressed={s.saved} disabled={busy === 'saved'} onClick={() => toggle('saved', savePostAction)} data-testid="post-save">
          <Bookmark size={18} aria-hidden="true" />
          {s.saved ? t('saved') : t('save')}
        </button>
        <ShareMenu postId={postId} title={name} />
      </div>
      {error ? (
        <p role="alert" className="post-error">
          {error}
        </p>
      ) : null}
      {open ? <CommentThread postId={postId} signedIn={signedIn} onChanged={recount} /> : null}
      {s.own ? null : (
        <div className="post-actions post-actions-plain">
          {slug && accepting ? (
            <Link className="btn btn-secondary btn-sm" href={`/directory/${slug}/message`} prefetch={false} data-testid="post-message">
              <MessageCircle size={16} aria-hidden="true" />
              {tp('message')}
            </Link>
          ) : null}
          <ReportPost postId={postId} signedIn={signedIn} next={signIn.next} />
        </div>
      )}
    </footer>
  );
}
