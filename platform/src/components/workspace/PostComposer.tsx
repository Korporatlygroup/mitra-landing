'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadPostAction, postStatusAction, savePostAction } from '@/app/[locale]/orgs/[id]/business/posts/actions';
import PostCard from '@/components/posts/PostCard';
import Icon from '@/components/ui/Icon';
import { Dialog } from '@/components/ui/Overlay';
import { initialsOf } from '@/components/ui/Tag';
import { useRouter } from '@/i18n/navigation';
import { prepareImage } from '@/lib/attachment-client';
import { formatFileSize } from '@/lib/attachments';
import { idle } from '@/lib/form-state';
import {
  logoUrl, POST_DOCUMENT_ACCEPT, POST_IMAGE_ACCEPT, POST_LIMITS, POST_VIDEO_ACCEPT, postMediaUrl,
  type Post, type PostBusiness, type PostMediaKind,
} from '@/lib/posts';

interface Item {
  key: string;
  kind: PostMediaKind;
  name: string;
  size: number;
  mime: string;
  caption: string;
  /** Set once the file is on the server. */
  id?: string;
  /** Set while the file still has to be uploaded. */
  file?: File;
  url?: string;
  phase: 'preparing' | 'waiting' | 'uploading' | 'saved' | 'error';
  percent: number;
  errorKey?: string;
}

const LINK_RE = /^https?:\/\/[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9-]+)+(:[0-9]{1,5})?([/?#][^\s<>"'\\]*)?$/i;
const fullLink = (v: string) => (!v.trim() || /^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`);
let counter = 0;
const newKey = () => `p${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Length of a chosen video in seconds, or null when this browser cannot tell. */
function videoSeconds(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    const done = (n: number | null) => {
      clearTimeout(timer);
      v.removeAttribute('src');
      resolve(n);
    };
    const timer = setTimeout(() => done(null), 8000);
    v.preload = 'metadata';
    v.onloadedmetadata = () => done(Number.isFinite(v.duration) ? v.duration : null);
    v.onerror = () => done(null);
    v.src = url;
  });
}

export default function PostComposer({ orgId, post, business, canPublish, onClose }: {
  orgId: string;
  post: Post | null;
  business: PostBusiness;
  canPublish: boolean;
  onClose: (notice: string | null) => void;
}) {
  const t = useTranslations('posts');
  const te = useTranslations('errors');
  const locale = useLocale();
  const router = useRouter();
  const published = post?.status === 'published';

  const [body, setBody] = useState(post?.body ?? '');
  const [link, setLink] = useState(post?.link_url ?? '');
  const [showLink, setShowLink] = useState(Boolean(post?.link_url));
  const [items, setItems] = useState<Item[]>(() =>
    (post?.media ?? []).map((m) => ({ key: m.id, id: m.id, kind: m.kind, name: m.file_name, size: m.size_bytes, mime: m.mime_type, caption: m.caption ?? '', phase: 'saved', percent: 100 })),
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [preview, setPreview] = useState<Post | null>(null);

  // Held in refs as well, because a save runs over several requests and a retry must never create a second post.
  const itemsRef = useRef(items);
  const saved = useRef({ id: post?.id ?? null, version: post?.version ?? 0 });
  const removed = useRef<string[]>([]);
  const xhrRef = useRef<XMLHttpRequest | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const docInput = useRef<HTMLInputElement>(null);

  const update = (fn: (prev: Item[]) => Item[]) => {
    itemsRef.current = fn(itemsRef.current);
    setItems(itemsRef.current);
  };
  const patch = (key: string, p: Partial<Item>) => update((l) => l.map((i) => (i.key === key ? { ...i, ...p } : i)));

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [body, preview]);

  useEffect(
    () => () => {
      xhrRef.current?.abort();
      for (const i of itemsRef.current) if (i.url) URL.revokeObjectURL(i.url);
    },
    [],
  );

  const errorText = (key: string) =>
    key === 'file_type_not_allowed' ? t('err.type') : key === 'file_too_large' ? t('err.big') : key === 'network_error' ? t('err.network') : te.has(key) ? te(key) : te('internal');

  async function add(kind: PostMediaKind, chosen: File[]) {
    setError(null);
    setLeaving(false);
    for (const original of chosen) {
      const max = POST_LIMITS[kind].count;
      if (itemsRef.current.filter((i) => i.kind === kind).length >= max) {
        setError(t(`err.count_${kind}`, { max }));
        return;
      }
      const okType =
        kind === 'document'
          ? POST_DOCUMENT_ACCEPT.split(',').some((ext) => original.name.toLowerCase().endsWith(ext))
          : (kind === 'image' ? POST_IMAGE_ACCEPT : POST_VIDEO_ACCEPT).split(',').includes(original.type);
      if (!okType) {
        setError(t('err.named', { name: original.name, reason: t('err.type') }));
        continue;
      }
      const key = newKey();
      const tooBig = () => t('err.named', { name: original.name, reason: t(`err.size_${kind}`, { max: POST_LIMITS[kind].bytes / 1048576 }) });
      if (kind !== 'image' && original.size > POST_LIMITS[kind].bytes) {
        setError(tooBig());
        continue;
      }
      update((l) => [...l, { key, kind, name: original.name, size: original.size, mime: original.type, caption: '', phase: 'preparing', percent: 0 }]);
      setDirty(true);
      let file = original;
      if (kind === 'image') {
        // Large phone photos are made smaller first.
        const r = await prepareImage(original);
        if (!r.file || r.file.size > POST_LIMITS.image.bytes) {
          update((l) => l.filter((i) => i.key !== key));
          setError(tooBig());
          continue;
        }
        file = r.file;
      }
      const url = kind === 'document' ? undefined : URL.createObjectURL(file);
      if (kind === 'video' && url) {
        const seconds = await videoSeconds(url);
        if (seconds !== null && seconds > POST_LIMITS.video.seconds) {
          URL.revokeObjectURL(url);
          update((l) => l.filter((i) => i.key !== key));
          setError(t('err.long', { max: POST_LIMITS.video.seconds / 60 }));
          continue;
        }
      }
      patch(key, { file, url, name: file.name, size: file.size, mime: file.type, phase: 'waiting' });
    }
  }

  function remove(item: Item) {
    if (item.url) URL.revokeObjectURL(item.url);
    if (item.id) removed.current.push(item.id);
    update((l) => l.filter((i) => i.key !== item.key));
    setError(null);
    setDirty(true);
  }

  function upload(postId: string, item: Item): Promise<boolean> {
    return new Promise((resolve) => {
      const xhr = new XMLHttpRequest();
      xhrRef.current = xhr;
      const fail = (errorKey: string) => {
        patch(item.key, { phase: 'error', errorKey });
        resolve(false);
      };
      xhr.open('POST', `/api/v1/orgs/${orgId}/posts/${postId}/media`);
      xhr.responseType = 'json';
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) patch(item.key, { percent: Math.round((e.loaded / e.total) * 100) });
      };
      xhr.onerror = () => fail('network_error');
      xhr.onabort = () => resolve(false);
      xhr.onload = () => {
        const res = xhr.response as { ok?: boolean; id?: string; errorKey?: string } | null;
        if (!res?.ok || !res.id) return fail(res?.errorKey && /^[a-z_]+$/.test(res.errorKey) ? res.errorKey : 'internal');
        patch(item.key, { id: res.id, file: undefined, phase: 'saved', percent: 100 });
        resolve(true);
      };
      patch(item.key, { phase: 'uploading', percent: 0, errorKey: undefined });
      const form = new FormData();
      form.append('file', item.file!);
      xhr.send(form);
    });
  }

  async function saveText(): Promise<boolean> {
    const captions = Object.fromEntries(itemsRef.current.filter((i) => i.id && i.kind === 'image').map((i) => [i.id!, i.caption]));
    const r = await savePostAction({ orgId, postId: saved.current.id, version: saved.current.version, body, link: fullLink(link), captions });
    if (!r.ok) {
      setError(errorText(r.errorKey));
      return false;
    }
    saved.current = { id: r.id, version: r.version };
    return true;
  }

  async function removeMedia(id: string): Promise<string | null> {
    try {
      const res = await fetch(`/api/v1/orgs/${orgId}/posts/${saved.current.id}/media?media=${id}`, { method: 'DELETE' });
      const json = (await res.json()) as { ok?: boolean; errorKey?: string };
      return json.ok || json.errorKey === 'not_found' ? null : (json.errorKey ?? 'internal');
    } catch {
      return 'network_error';
    }
  }

  /**
   * Saves everything: the draft row first (files need it), then removals, then each new file, then the words and captions.
   * Returns the post id, or null when something failed; what did succeed is kept, so saving again only repeats the rest.
   */
  async function persist(): Promise<string | null> {
    const isNew = !saved.current.id;
    if (isNew && !(await saveText())) return null;
    const postId = saved.current.id!;
    // A published post may not be emptied, so a removal refused for that reason is repeated after the new files and words are in.
    const later: string[] = [];
    for (const id of [...removed.current]) {
      const problem = await removeMedia(id);
      if (problem === 'post_empty') later.push(id);
      else if (problem) {
        setError(errorText(problem));
        return null;
      } else removed.current = removed.current.filter((x) => x !== id);
    }
    const failed: string[] = [];
    for (const item of itemsRef.current.filter((i) => i.file)) {
      if (!(await upload(postId, item))) failed.push(item.name);
    }
    const captioned = itemsRef.current.some((i) => i.id && i.caption);
    if ((!isNew || captioned) && !(await saveText())) return null;
    for (const id of later) {
      const problem = await removeMedia(id);
      if (problem) {
        setError(errorText(problem));
        return null;
      }
      removed.current = removed.current.filter((x) => x !== id);
    }
    if (failed.length) {
      setError(t('err.uploads', { files: failed.join(', ') }));
      return null;
    }
    return postId;
  }

  function problem(): string | null {
    if (!body.trim() && !link.trim() && !itemsRef.current.length) return te('post_empty');
    if (link.trim() && !LINK_RE.test(fullLink(link))) return te('invalid_url');
    return null;
  }

  async function run(work: () => Promise<void>) {
    const bad = problem();
    setLeaving(false);
    setError(bad);
    if (bad) return;
    setBusy(true);
    try {
      await work();
    } catch {
      setError(errorText('network_error'));
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      if (!(await persist())) return;
      router.refresh();
      onClose(published ? t('done.changes') : t('done.draft'));
    });

  const publish = () =>
    run(async () => {
      const postId = await persist();
      if (!postId) return;
      const f = new FormData();
      f.set('locale', locale);
      f.set('orgId', orgId);
      f.set('postId', postId);
      f.set('action', 'publish');
      const r = await postStatusAction(idle, f);
      if (r.status === 'error') {
        setError(errorText((r.messageKey ?? '').replace(/^errors\./, '')));
        return;
      }
      router.refresh();
      onClose(t('done.publish'));
    });

  const showPreview = () =>
    run(async () => {
      // New files can only be shown by the post card once they are uploaded: a draft is saved first. A published post is never
      // changed by looking at it, so there the new files are listed under the card instead.
      if (!published && itemsRef.current.some((i) => i.file)) {
        const postId = await persist();
        if (!postId) return;
        const fresh = await loadPostAction(orgId, postId);
        router.refresh();
        setDirty(false);
        if (fresh) {
          setPreview(fresh);
          return;
        }
      }
      setPreview({
        id: saved.current.id ?? 'preview',
        body: body.trim(),
        link_url: fullLink(link) || null,
        pinned: post?.pinned ?? false,
        published_at: post?.published_at ?? null,
        updated_at: new Date().toISOString(),
        status: post?.status ?? 'draft',
        media: itemsRef.current
          .filter((i) => i.id)
          .map((i) => ({ id: i.id!, kind: i.kind, mime_type: i.mime, size_bytes: i.size, file_name: i.name, caption: i.caption || null })),
      });
    });

  const close = () => {
    if (busy) return;
    if (preview) return setPreview(null);
    if (dirty && !leaving) return setLeaving(true);
    if (saved.current.id) router.refresh();
    onClose(null);
  };

  const count = (kind: PostMediaKind) => items.filter((i) => i.kind === kind).length;
  const preparing = items.some((i) => i.phase === 'preparing');
  const disabled = busy || preparing;
  function picked(kind: PostMediaKind, input: HTMLInputElement) {
    const files = Array.from(input.files ?? []);
    input.value = '';
    void add(kind, files);
  }
  const pending = items.filter((i) => i.file);

  const footer = (
    <div className="bp-foot">
      {preview ? (
        <button type="button" className="btn btn-secondary" onClick={() => setPreview(null)} data-testid="composer-back">
          {t('composer.back')}
        </button>
      ) : (
        <>
          {!published ? (
            <button type="button" className="btn btn-secondary" onClick={save} disabled={disabled} data-testid="composer-save">
              {t('composer.saveDraft')}
            </button>
          ) : null}
          <button type="button" className="btn btn-secondary" onClick={showPreview} disabled={disabled} data-testid="composer-preview">
            {t('actions.preview')}
          </button>
        </>
      )}
      {published ? (
        <button type="button" className="btn btn-primary" onClick={save} disabled={disabled} aria-busy={busy} data-testid="composer-save">
          {busy ? t('composer.working') : t('composer.saveChanges')}
        </button>
      ) : canPublish ? (
        <button type="button" className="btn btn-primary" onClick={publish} disabled={disabled} aria-busy={busy} data-testid="composer-publish">
          {busy ? t('composer.working') : t('actions.publish')}
        </button>
      ) : null}
    </div>
  );

  return (
    <Dialog open onClose={close} title={preview ? t('actions.preview') : post ? t('composer.editTitle') : t('create')} closeLabel={t('close')}>
      <div className="bp-page-dialog" data-testid="post-composer">
        {leaving ? (
          <div className="message message-warn" role="alert">
            <p>{t('composer.discardText')}</p>
            <button type="button" className="btn btn-sm btn-danger" onClick={() => { setLeaving(false); if (saved.current.id) router.refresh(); onClose(null); }}>
              {t('composer.discard')}
            </button>
          </div>
        ) : null}
        {error ? (
          <p className="message message-error" role="alert" data-testid="composer-error">
            {error}
          </p>
        ) : null}

        {preview ? (
          <>
            <PostCard post={preview} business={business} locale={locale} />
            {published && pending.length ? (
              <p className="bp-note">
                {t('composer.newFiles')} {pending.map((i) => i.name).join(', ')}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <div className="bp-who">
              {business.logo_id ? (
                // eslint-disable-next-line @next/next/no-img-element -- served by our own file route after a permission check
                <img className="bp-logo" src={logoUrl(business.logo_id)} alt="" width={44} height={44} />
              ) : (
                <span className="bp-logo" aria-hidden="true">
                  {initialsOf(business.name ?? '')}
                </span>
              )}
              <span>{business.name}</span>
            </div>
            <textarea
              ref={area}
              className="bp-area"
              value={body}
              rows={4}
              maxLength={POST_LIMITS.body}
              placeholder={t('composer.placeholder')}
              aria-label={t('composer.text')}
              data-testid="composer-text"
              data-autofocus
              onChange={(e) => {
                setBody(e.target.value);
                setDirty(true);
                setLeaving(false);
              }}
            />
            <p className="bp-count" data-testid="composer-count">
              {body.length} / {POST_LIMITS.body}
            </p>

            {showLink ? (
              <div className="bp-linkrow">
                <input
                  type="url"
                  inputMode="url"
                  value={link}
                  maxLength={500}
                  placeholder="https://"
                  aria-label={t('composer.linkLabel')}
                  data-testid="composer-link"
                  onChange={(e) => {
                    setLink(e.target.value);
                    setDirty(true);
                  }}
                />
                <button type="button" className="bp-x" aria-label={t('composer.removeLink')} onClick={() => { setLink(''); setShowLink(false); setDirty(true); }} disabled={busy}>
                  <Icon name="x" size={18} />
                </button>
              </div>
            ) : null}

            {items.length ? (
              <ul className="bp-items">
                {items.map((i) => (
                  <li key={i.key} className="bp-item" data-testid="composer-item" data-phase={i.phase}>
                    {i.kind === 'image' && (i.url || i.id) ? (
                      // eslint-disable-next-line @next/next/no-img-element -- a local object URL, or our own file route
                      <img className="bp-thumb" src={i.url ?? postMediaUrl(i.id!)} alt="" />
                    ) : i.kind === 'video' && i.url ? (
                      <video className="bp-thumb" src={i.url} muted preload="metadata" />
                    ) : (
                      <span className="bp-thumb" aria-hidden="true">
                        <Icon name={i.kind === 'image' ? 'image' : 'file'} size={24} />
                      </span>
                    )}
                    <span className="bp-info">
                      <strong>{i.name}</strong>
                      <span className={i.phase === 'error' ? 'bp-err' : 'mut'}>
                        {formatFileSize(i.size, locale)}
                        {' · '}
                        {i.phase === 'preparing'
                          ? t('composer.preparing')
                          : i.phase === 'waiting'
                            ? t('composer.waiting')
                            : i.phase === 'uploading'
                              ? t('composer.uploading', { percent: i.percent })
                              : i.phase === 'error'
                                ? errorText(i.errorKey ?? 'internal')
                                : t('composer.uploaded')}
                      </span>
                      {i.phase === 'uploading' ? <progress max={100} value={i.percent} aria-label={i.name} /> : null}
                      {i.kind === 'image' ? (
                        <input
                          value={i.caption}
                          maxLength={POST_LIMITS.caption}
                          placeholder={t('composer.caption')}
                          aria-label={t('composer.captionFor', { name: i.name })}
                          data-testid="composer-caption"
                          onChange={(e) => {
                            patch(i.key, { caption: e.target.value });
                            setDirty(true);
                          }}
                        />
                      ) : null}
                      {i.phase === 'error' ? (
                        <button type="button" className="btn btn-sm btn-secondary" onClick={save} disabled={disabled}>
                          {t('composer.retry')}
                        </button>
                      ) : null}
                    </span>
                    <button type="button" className="bp-x" aria-label={t('composer.remove', { name: i.name })} onClick={() => remove(i)} disabled={busy}>
                      <Icon name="x" size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className="bp-add">
              <button type="button" className="btn btn-sm btn-secondary" disabled={busy || count('image') >= POST_LIMITS.image.count} onClick={() => imageInput.current?.click()}>
                <Icon name="image" size={18} />
                {t('composer.photo')}
              </button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={busy || count('video') >= POST_LIMITS.video.count} onClick={() => videoInput.current?.click()}>
                <Icon name="camera" size={18} />
                {t('composer.video')}
              </button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={busy || count('document') >= POST_LIMITS.document.count} onClick={() => docInput.current?.click()}>
                <Icon name="file" size={18} />
                {t('composer.document')}
              </button>
              <button type="button" className="btn btn-sm btn-secondary" disabled={busy || showLink} onClick={() => setShowLink(true)} data-testid="composer-add-link">
                <Icon name="external" size={18} />
                {t('composer.link')}
              </button>
              <input ref={imageInput} type="file" accept={POST_IMAGE_ACCEPT} multiple hidden tabIndex={-1} onChange={(e) => picked('image', e.currentTarget)} data-testid="composer-file-image" />
              <input ref={videoInput} type="file" accept={POST_VIDEO_ACCEPT} hidden tabIndex={-1} onChange={(e) => picked('video', e.currentTarget)} data-testid="composer-file-video" />
              <input ref={docInput} type="file" accept={POST_DOCUMENT_ACCEPT} multiple hidden tabIndex={-1} onChange={(e) => picked('document', e.currentTarget)} data-testid="composer-file-document" />
            </div>
            <p className="bp-note">{t('composer.limits')}</p>
          </>
        )}
        {footer}
      </div>
    </Dialog>
  );
}
