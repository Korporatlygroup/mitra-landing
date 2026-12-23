'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useActionState, useState } from 'react';
import { postStatusAction } from '@/app/[locale]/orgs/[id]/business/posts/actions';
import { FormMessage } from '@/components/ActionForm';
import ConfirmAction from '@/components/business/ConfirmAction';
import PostCard from '@/components/posts/PostCard';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import { Dialog } from '@/components/ui/Overlay';
import { idle } from '@/lib/form-state';
import type { Post, PostBusiness } from '@/lib/posts';
import { postMediaUrl } from '@/lib/posts';
import PostComposer from './PostComposer';

interface Props {
  orgId: string;
  posts: Post[];
  business: PostBusiness;
  isPublic: boolean;
  canEdit: boolean;
  canPublish: boolean;
}

function PostRow({ orgId, post, canEdit, canPublish, onEdit, onPreview }: { orgId: string; post: Post; canEdit: boolean; canPublish: boolean; onEdit: () => void; onPreview: () => void }) {
  const t = useTranslations('posts');
  const ts = useTranslations('social');
  const locale = useLocale();
  const fmt = useFormatter();
  const [state, action, pending] = useActionState(postStatusAction, idle);
  const status = post.status ?? 'draft';
  const published = status === 'published';
  const hidden = (value: string) => (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="postId" value={post.id} />
      <input type="hidden" name="action" value={value} />
    </>
  );
  const button = (value: 'publish' | 'unpublish' | 'pin' | 'unpin', primary = false) => (
    <form action={action}>
      {hidden(value)}
      <button type="submit" className={`btn btn-sm ${primary ? 'btn-primary' : 'btn-secondary'}`} disabled={pending} aria-busy={pending} data-testid={`post-${value}`}>
        {t(`actions.${value}`)}
      </button>
    </form>
  );
  return (
    <li className="acard" data-testid="post-row" data-status={status}>
      <div className="bp-chips">
        <span className={`chip-x${published ? ' green' : status === 'unpublished' ? ' gold' : ''}`} data-testid="post-status">
          {t(`status.${status}`)}
        </span>
        {post.pinned ? <span className="chip-x brand">{t('status.pinned')}</span> : null}
        {post.hidden ? <span className="chip-x bp-bad">{t('status.hidden')}</span> : null}
        <span className="bp-date">{fmt.dateTime(new Date(post.published_at ?? post.updated_at), { dateStyle: 'medium' })}</span>
      </div>
      {post.hidden ? (
        <p className="message message-error">
          {t('hiddenNote')} {post.hidden_reason}
        </p>
      ) : null}
      {post.body ? <p className="bp-text">{post.body}</p> : null}
      {post.link_url ? <p className="bp-link">{post.link_url}</p> : null}
      {post.media.length > 0 ? (
        <ul className="bp-files">
          {post.media.map((m) => (
            <li key={m.id}>
              {m.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
                <img className="bp-thumb" src={postMediaUrl(m.id)} alt={m.caption ?? m.file_name} width={72} height={72} loading="lazy" />
              ) : (
                <span>{m.file_name}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      {post.media.some((m) => m.scan_status === 'pending' || m.scan_status === 'failed') ? (
        <p className="bp-note" data-testid="post-scan-pending">
          {ts('scanChecking')}
        </p>
      ) : null}
      {post.media.some((m) => m.scan_status === 'infected') ? (
        <p className="message message-error" data-testid="post-scan-blocked">
          {ts('scanBlocked')}
        </p>
      ) : null}
      <FormMessage state={state} />
      <div className="btn-row">
        {canEdit && (!published || canPublish) ? (
          <button type="button" className="btn btn-sm btn-secondary" onClick={onEdit} data-testid="post-edit">
            {t('actions.edit')}
          </button>
        ) : null}
        <button type="button" className="btn btn-sm btn-secondary" onClick={onPreview} data-testid="post-preview">
          {t('actions.preview')}
        </button>
        {canPublish ? (
          <>
            {published ? button('unpublish') : button('publish', true)}
            {published && !post.hidden ? button(post.pinned ? 'unpin' : 'pin') : null}
            <ConfirmAction action={postStatusAction} label={t('actions.remove')} title={t('removeTitle')} text={t('removeText')} confirmLabel={t('removeYes')} cancelLabel={t('cancel')}>
              {hidden('remove')}
            </ConfirmAction>
          </>
        ) : null}
      </div>
    </li>
  );
}

export default function PostsView({ orgId, posts, business, isPublic, canEdit, canPublish }: Props) {
  const t = useTranslations('posts');
  const locale = useLocale();
  const wantsNew = useSearchParams().get('new') === '1' && canEdit;
  const [editing, setEditing] = useState<Post | 'new' | null>(wantsNew ? 'new' : null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // A link to ?new=1 while this page is already open must open the composer too (adjusted during render, not in an effect).
  const [seenNew, setSeenNew] = useState(wantsNew);
  if (wantsNew !== seenNew) {
    setSeenNew(wantsNew);
    if (wantsNew) setEditing('new');
  }
  const preview = posts.find((p) => p.id === previewId);
  const open = (post: Post | 'new') => {
    setNotice(null);
    setEditing(post);
  };
  const createButton = canEdit ? (
    <button type="button" className="btn btn-primary" onClick={() => open('new')} data-testid="post-create">
      {t('create')}
    </button>
  ) : null;

  return (
    <>
      <PageHeader title={t('title')} />
      {!isPublic ? (
        <p className="message message-warn" data-testid="posts-not-public">
          {t('notPublic')}
        </p>
      ) : null}
      {!canPublish && canEdit ? <p className="bp-note">{t('draftOnly')}</p> : null}
      <div role="status" className="form-message-slot">
        {notice ? <p className="message message-ok">{notice}</p> : null}
      </div>
      {posts.length === 0 ? (
        <>
          <EmptyState icon="news" title={t('emptyTitle')} text={t('emptyText')} />
          <div className="btn-row">{createButton}</div>
        </>
      ) : (
        <>
          <div className="btn-row">{createButton}</div>
          <ul className="bp-list">
            {posts.map((p) => (
              <PostRow key={p.id} orgId={orgId} post={p} canEdit={canEdit} canPublish={canPublish} onEdit={() => open(p)} onPreview={() => setPreviewId(p.id)} />
            ))}
          </ul>
        </>
      )}
      {editing ? (
        <PostComposer
          key={editing === 'new' ? 'new' : editing.id}
          orgId={orgId}
          post={editing === 'new' ? null : editing}
          business={business}
          canPublish={canPublish}
          onClose={(message) => {
            setEditing(null);
            setNotice(message);
            // Drops ?new=1 so that the Create menu can open the composer again.
            window.history.replaceState(null, '', window.location.pathname);
          }}
        />
      ) : null}
      <Dialog open={Boolean(preview)} onClose={() => setPreviewId(null)} title={t('actions.preview')} closeLabel={t('close')}>
        {preview ? <PostCard post={preview} business={business} locale={locale} /> : null}
      </Dialog>
    </>
  );
}
