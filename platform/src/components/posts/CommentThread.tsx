'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { addCommentAction, deleteCommentAction, editCommentAction, loadCommentsAction, reportCommentAction, type SocialResult } from '@/app/[locale]/posts/actions';
import { Dialog } from '@/components/ui/Overlay';
import { initialsOf } from '@/components/ui/Tag';
import { Link } from '@/i18n/navigation';
import { COMMENT_MAX, logoUrl, postTextParts, type PostComment } from '@/lib/posts';
import { REPORT_REASONS } from '@/lib/schemas';
import { useSignIn } from './useSignIn';

const PAGE = 20;

/** The first `pages` pages (newest threads first from the server), oldest first on screen. Null when they could not be read. */
async function fetchPages(postId: string, pages: number) {
  const byId = new Map<string, PostComment>();
  let total = 0;
  for (let i = 0; i < pages; i++) {
    const r = await loadCommentsAction(postId, i * PAGE).catch(() => null);
    if (!r) return null;
    total = r.total;
    for (const c of r.comments) byId.set(c.id, c);
    if ((i + 1) * PAGE >= total) break;
  }
  return { total, pages, comments: [...byId.values()].sort((a, b) => a.created_at.localeCompare(b.created_at)) };
}

/** A write box for a new comment, a reply or an edit. */
function CommentForm({ label, initial = '', send, onSend, onCancel, autoFocus }: { label: string; initial?: string; send: string; onSend: (body: string) => Promise<boolean>; onCancel?: () => void; autoFocus?: boolean }) {
  const t = useTranslations('social');
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim() || busy) return;
    setBusy(true);
    if (await onSend(body)) setBody('');
    setBusy(false);
  };
  return (
    <form className="cmt-form" onSubmit={submit}>
      <textarea aria-label={label} placeholder={label} value={body} onChange={(e) => setBody(e.target.value)} maxLength={COMMENT_MAX} rows={2} autoFocus={autoFocus} data-testid="comment-input" />
      <div className="cmt-form-actions">
        {onCancel ? (
          <button type="button" className="post-act" onClick={onCancel}>
            {t('cancel')}
          </button>
        ) : null}
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !body.trim()} aria-busy={busy} data-testid="comment-send">
          {send}
        </button>
      </div>
    </form>
  );
}

/** Comments and one level of replies under a post. Loaded when opened; text is rendered as elements, never as HTML. */
export default function CommentThread({ postId, signedIn, onChanged }: { postId: string; signedIn: boolean; onChanged: () => void }) {
  const t = useTranslations('social');
  const tp = useTranslations('postsView');
  const te = useTranslations('errors');
  const fmt = useFormatter();
  const signIn = useSignIn();
  const [data, setData] = useState<{ total: number; pages: number; comments: PostComment[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);

  const load = useCallback(
    async (pages: number) => {
      const next = await fetchPages(postId, pages);
      setFailed(!next);
      if (next) setData(next);
    },
    [postId],
  );

  useEffect(() => {
    let live = true;
    void fetchPages(postId, 1).then((next) => {
      if (!live) return;
      setFailed(!next);
      if (next) setData(next);
    });
    return () => {
      live = false;
    };
  }, [postId]);

  /** Runs a change, then reads the thread and the counts again. */
  const act = async (run: () => Promise<SocialResult>) => {
    if (!signedIn) {
      signIn.go();
      return false;
    }
    setError(null);
    setNotice(null);
    const r = await run().catch(() => ({ ok: false as const, errorKey: 'internal' }));
    if (!r.ok) {
      if (r.errorKey === 'unauthenticated') signIn.go();
      else setError(r.errorKey === 'post_too_many_links' ? t('tooManyLinks') : te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
      return false;
    }
    await load(data?.pages ?? 1);
    onChanged();
    return true;
  };

  const showMore = async () => {
    setLoading(true);
    await load((data?.pages ?? 1) + 1);
    setLoading(false);
  };

  const comment = (c: PostComment) => {
    const name = c.author?.name ?? t('member');
    const profile = c.author ? `/directory/${c.author.slug}` : null;
    return (
      <div className="cmt" data-testid="comment" data-comment-id={c.id}>
        {profile && c.author?.logo_id ? (
          <Link href={profile} prefetch={false} className="cmt-logo" tabIndex={-1} aria-hidden="true">
            {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
            <img src={logoUrl(c.author.logo_id)} alt="" width={32} height={32} loading="lazy" />
          </Link>
        ) : (
          <span className="cmt-logo" aria-hidden="true">
            {initialsOf(name)}
          </span>
        )}
        <div className="cmt-main">
          {c.deleted ? (
            <p className="cmt-gone mut">{t('deleted')}</p>
          ) : (
            <>
              <div className="cmt-head">
                {profile ? (
                  <Link href={profile} prefetch={false} className="cmt-name">
                    {name}
                  </Link>
                ) : (
                  <strong className="cmt-name">{name}</strong>
                )}
                <time className="mut" dateTime={c.created_at}>
                  {fmt.dateTime(new Date(c.created_at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kuala_Lumpur' })}
                </time>
                {c.edited ? <span className="mut">{t('edited')}</span> : null}
              </div>
              {editing === c.id ? (
                <CommentForm
                  label={t('editLabel')}
                  initial={c.body}
                  send={t('saveEdit')}
                  autoFocus
                  onCancel={() => setEditing(null)}
                  onSend={async (body) => {
                    const ok = await act(() => editCommentAction(c.id, body));
                    if (ok) setEditing(null);
                    return ok;
                  }}
                />
              ) : (
                <p className="cmt-body">
                  {postTextParts(c.body).map((p, i) =>
                    p.type === 'link' ? (
                      <a key={i} href={p.value} target="_blank" rel="noopener noreferrer nofollow ugc">
                        {p.value}
                      </a>
                    ) : (
                      p.value
                    ),
                  )}
                </p>
              )}
              <div className="cmt-actions">
                <button
                  type="button"
                  className="post-act"
                  onClick={() => {
                    if (!signedIn) return signIn.go();
                    setReplyTo(c.id);
                  }}
                  data-testid="comment-reply"
                >
                  {t('reply')}
                </button>
                {c.mine ? (
                  <button type="button" className="post-act" onClick={() => setEditing(c.id)} data-testid="comment-edit">
                    {t('edit')}
                  </button>
                ) : null}
                {c.can_delete ? (
                  deleting === c.id ? (
                    <>
                      <button
                        type="button"
                        className="post-act cmt-danger"
                        onClick={async () => {
                          await act(() => deleteCommentAction(c.id));
                          setDeleting(null);
                        }}
                        data-testid="comment-delete-confirm"
                      >
                        {t('deleteYes')}
                      </button>
                      <button type="button" className="post-act" onClick={() => setDeleting(null)}>
                        {t('cancel')}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="post-act" onClick={() => setDeleting(c.id)} data-testid="comment-delete">
                      {t('delete')}
                    </button>
                  )
                ) : null}
                {c.mine ? null : (
                  <button
                    type="button"
                    className="post-act"
                    onClick={() => {
                      if (!signedIn) return signIn.go();
                      setError(null);
                      setReporting(c.id);
                    }}
                    data-testid="comment-report"
                  >
                    {tp('report')}
                  </button>
                )}
                {c.author && !c.mine ? (
                  <Link className="post-act" href={`/directory/${c.author.slug}/message`} prefetch={false} aria-label={t('messageName', { name })}>
                    {t('message')}
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    );
  };

  const comments = data?.comments ?? [];
  const threads = comments.filter((c) => !c.parent_id);

  return (
    <section className="cmt-thread" aria-label={t('comments')}>
      {failed ? (
        <p role="alert" className="post-error">
          {t('commentsFailed')}{' '}
          <button type="button" className="post-act" onClick={() => load(data?.pages ?? 1)}>
            {t('retry')}
          </button>
        </p>
      ) : null}
      {!data && !failed ? (
        <p role="status" className="mut">
          {t('loading')}
        </p>
      ) : null}
      {data && threads.length < data.total ? (
        <button type="button" className="post-more" onClick={showMore} disabled={loading} aria-busy={loading}>
          {t('showMore')}
        </button>
      ) : null}
      {data && threads.length === 0 ? <p className="mut cmt-empty">{t('noComments')}</p> : null}
      <ul className="cmt-list">
        {threads.map((c) => {
          const replies = comments.filter((r) => r.parent_id === c.id);
          const target = replyTo === c.id || replies.some((r) => r.id === replyTo) ? replyTo : null;
          return (
            <li key={c.id}>
              {comment(c)}
              {replies.length > 0 || target ? (
                <div className="cmt-replies">
                  {replies.length > 0 ? (
                    <ul className="cmt-list">
                      {replies.map((r) => (
                        <li key={r.id}>{comment(r)}</li>
                      ))}
                    </ul>
                  ) : null}
                  {target ? (
                    <CommentForm
                      key={target}
                      label={t('replyLabel')}
                      send={t('send')}
                      autoFocus
                      onCancel={() => setReplyTo(null)}
                      onSend={async (body) => {
                        const ok = await act(() => addCommentAction(postId, target, body));
                        if (ok) setReplyTo(null);
                        return ok;
                      }}
                    />
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      {error && !reporting ? (
        <p role="alert" className="post-error">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="message message-ok">
          {notice}
        </p>
      ) : null}
      {signedIn ? (
        <CommentForm label={t('writeLabel')} send={t('send')} onSend={(body) => act(() => addCommentAction(postId, null, body))} />
      ) : (
        <Link className="btn btn-secondary btn-sm cmt-signin" href={signIn.href}>
          {t('signInToComment')}
        </Link>
      )}
      <Dialog open={reporting !== null} onClose={() => setReporting(null)} title={t('reportTitle')} closeLabel={tp('close')}>
        <form
          className="cmt-report"
          onSubmit={async (e) => {
            e.preventDefault();
            const id = reporting;
            if (id && (await act(() => reportCommentAction(id, reason)))) {
              setReporting(null);
              setNotice(tp('reportSent'));
            }
          }}
        >
          <div className="field">
            <label htmlFor={`cmt-reason-${postId}`}>{tp('reportReason')}</label>
            <select id={`cmt-reason-${postId}`} value={reason} onChange={(e) => setReason(e.target.value)}>
              {REPORT_REASONS.map((x) => (
                <option key={x} value={x}>
                  {tp(`reasons.${x}`)}
                </option>
              ))}
            </select>
          </div>
          {error ? (
            <p role="alert" className="post-error">
              {error}
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary">
            {tp('reportSend')}
          </button>
        </form>
      </Dialog>
    </section>
  );
}
