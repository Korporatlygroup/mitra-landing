'use client';

import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Pin } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { initialsOf } from '@/components/ui/Tag';
import { Dialog } from '@/components/ui/Overlay';
import VerifiedMark from '@/components/ui/VerifiedMark';
import { Link } from '@/i18n/navigation';
import { logoUrl, postMediaUrl, postTextParts, type Post, type PostBusiness, type PostMedia, type PostSocial } from '@/lib/posts';
import PostSocialBar from './PostSocialBar';
import './posts.css';

const sizeLabel = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function hostOf(url: string): string | null {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.host : null;
  } catch {
    return null;
  }
}

/** One business post: used on the public profile, the single-post page, the owner's preview and moderation. Text is never rendered as HTML. */
export default function PostCard({
  post,
  business,
  locale,
  actions,
  headerAction,
  social,
  signedIn = false,
  accepting = true,
}: {
  post: Post;
  business: PostBusiness;
  locale: string;
  actions?: ReactNode
  /** Shown at the top right of the card (the feed's Follow button). */
  headerAction?: ReactNode;
  /** Counts and the viewer's own state; when given, the card shows likes, comments, save, share, report and message. */
  social?: PostSocial;
  signedIn?: boolean;
  /** False hides "Message business" (the business is not taking enquiries). */
  accepting?: boolean;
}) {
  const t = useTranslations('postsView');
  const td = useTranslations('dir2');
  const fmt = useFormatter();
  const [expanded, setExpanded] = useState(false);
  const [at, setAt] = useState<number | null>(null);
  // Files that did not load (moderators cannot open files that are still being checked).
  const [broken, setBroken] = useState<string[]>([]);
  const name = business.name ?? '';
  const date = post.published_at ?? post.created_at ?? post.updated_at;
  const long = post.body.length > 400 || post.body.split('\n').length > 6;
  const linkHost = post.link_url ? hostOf(post.link_url) : null;

  const showImage = (m: PostMedia) => !broken.includes(m.id);
  const images = post.media.filter((m) => m.kind === 'image');
  const viewable = images.filter(showImage);
  const videos = post.media.filter((m) => m.kind === 'video');
  const documents = post.media.filter((m) => m.kind === 'document');
  const current = at === null ? null : viewable[at];
  const go = (d: number) => setAt((i) => (i === null ? i : (i + d + viewable.length) % viewable.length));
  const failed = (id: string) => setBroken((b) => (b.includes(id) ? b : [...b, id]));
  const alt = (m: PostMedia, n: number) => m.caption ?? t('photoAlt', { n, name });

  const logo = business.logo_id ? (
    // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
    <img className="post-logo" src={logoUrl(business.logo_id)} alt="" width={44} height={44} loading="lazy" />
  ) : (
    <span className="post-logo" aria-hidden="true">
      {initialsOf(name)}
    </span>
  );

  return (
    <article className="card post-card" data-testid="post-card" data-post-id={post.id}>
      <header className="post-head">
        {business.slug ? (
          <Link href={`/directory/${business.slug}`} locale={locale} prefetch={false} className="post-logo-link" tabIndex={-1} aria-hidden="true">
            {logo}
          </Link>
        ) : (
          logo
        )}
        <div className="post-id">
          <span className="post-name">
            {business.slug ? (
              <Link href={`/directory/${business.slug}`} locale={locale} prefetch={false}>
                {name}
              </Link>
            ) : (
              <strong>{name}</strong>
            )}
            {business.verified ? <VerifiedMark label={td('verifiedLabel')} /> : null}
          </span>
          <time className="mut" dateTime={date}>
            {fmt.dateTime(new Date(date), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}
          </time>
        </div>
        {post.pinned ? (
          <span className="tag t-gold post-pin" data-testid="post-pinned">
            <Pin size={14} aria-hidden="true" />
            {t('pinned')}
          </span>
        ) : null}
        {headerAction ? <div className="post-head-action">{headerAction}</div> : null}
      </header>

      {post.body ? (
        <div>
          <p className={long && !expanded ? 'post-body post-clamp' : 'post-body'} data-testid="post-body">
            {postTextParts(post.body).map((p, i) =>
              p.type === 'link' ? (
                <a key={i} href={p.value} target="_blank" rel="noopener noreferrer nofollow ugc">
                  {p.value}
                </a>
              ) : p.type === 'tag' ? (
                <span key={i} className="post-tag">
                  {p.value}
                </span>
              ) : (
                p.value
              ),
            )}
          </p>
          {long ? (
            <button type="button" className="post-more" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} data-testid="post-see-more">
              {expanded ? t('seeLess') : t('seeMore')}
            </button>
          ) : null}
        </div>
      ) : null}

      {post.link_url && linkHost ? (
        <a className="post-link" href={post.link_url} target="_blank" rel="noopener noreferrer nofollow ugc" data-testid="post-link">
          <ExternalLink size={18} aria-hidden="true" />
          <span>
            <strong>{linkHost}</strong>
            <span className="mut">{post.link_url}</span>
          </span>
        </a>
      ) : null}

      {images.length > 0 ? (
        <ul className={images.length === 1 ? 'gal-grid post-single' : 'gal-grid'} data-testid="post-images">
          {images.map((m, i) => (
            <li key={m.id}>
              {showImage(m) ? (
                <figure>
                  <button type="button" className="gal-thumb" onClick={() => setAt(viewable.indexOf(m))} aria-label={t('viewPhoto', { n: i + 1, total: images.length })}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
                    <img
                      src={postMediaUrl(m.id)}
                      alt={alt(m, i + 1)}
                      width={400}
                      height={300}
                      loading="lazy"
                      onError={() => failed(m.id)}
                      ref={(el) => {
                        if (el?.complete && el.naturalWidth === 0 && el.getAttribute('loading') !== 'lazy') failed(m.id);
                      }}
                    />
                  </button>
                  {m.caption ? <figcaption className="mut">{m.caption}</figcaption> : null}
                </figure>
              ) : (
                <div className="post-state">{m.file_name}</div>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {videos.map((m) => (
        <figure key={m.id}>
          <video className="post-video" controls preload="metadata" playsInline src={postMediaUrl(m.id)} aria-label={m.caption ?? m.file_name} data-testid="post-video" />
          {m.caption ? <figcaption className="mut">{m.caption}</figcaption> : null}
        </figure>
      ))}

      {documents.length > 0 ? (
        <ul className="post-docs">
          {documents.map((m) => (
            <li key={m.id} data-testid="post-document">
              <FileText size={20} aria-hidden="true" />
              <span className="post-doc-name">
                <strong>{m.file_name}</strong>
                <span className="mut">
                  {sizeLabel(m.size_bytes)}
                  {m.caption ? ` · ${m.caption}` : ''}
                </span>
              </span>
              <span className="post-doc-actions">
                <a className="btn btn-secondary btn-sm" href={postMediaUrl(m.id)} target="_blank" rel="noopener noreferrer" aria-label={`${t('open')}: ${m.file_name}`}>
                  {t('open')}
                </a>
                <a className="btn btn-secondary btn-sm" href={postMediaUrl(m.id, true)} aria-label={`${t('download')}: ${m.file_name}`}>
                  <Download size={16} aria-hidden="true" />
                  {t('download')}
                </a>
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {actions ? <footer className="post-actions">{actions}</footer> : null}

      {social ? <PostSocialBar postId={post.id} slug={business.slug} name={name} initial={social} signedIn={signedIn} accepting={accepting} /> : null}

      <Dialog open={current !== null && current !== undefined} onClose={() => setAt(null)} title={name} closeLabel={t('closePhoto')}>
        {current && at !== null ? (
          <div className="gal-view">
            {/* eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route */}
            <img src={postMediaUrl(current.id)} alt={alt(current, at + 1)} />
            {current.caption ? <p style={{ margin: 0 }}>{current.caption}</p> : null}
            <div className="gal-nav">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(-1)} disabled={viewable.length < 2} aria-label={t('prevPhoto')}>
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
              <span className="mut" aria-live="polite">
                {at + 1} / {viewable.length}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => go(1)} disabled={viewable.length < 2} aria-label={t('nextPhoto')}>
                <ChevronRight size={18} aria-hidden="true" />
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </article>
  );
}
