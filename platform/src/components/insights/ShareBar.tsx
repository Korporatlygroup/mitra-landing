'use client';

import { useEffect, useState } from 'react';

export interface ShareLabels {
  share: string;
  copy: string;
  copied: string;
}

function send(postId: string, metric: string) {
  const utm = new URLSearchParams(window.location.search).get('utm_source');
  void fetch('/api/v1/insights/event', {
    method: 'POST',
    keepalive: true,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ postId, metric, utm, referrer: document.referrer.slice(0, 300) }),
  }).catch(() => {});
}

/** Counts one anonymous view and clicks on marked links (data-metric). No cookie or identifier is set. */
export function ArticleBeacon({ postId }: { postId: string }) {
  useEffect(() => {
    send(postId, 'view');
    const onClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-metric]');
      if (el?.dataset.metric) send(postId, el.dataset.metric);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [postId]);
  return null;
}

export function CopyButton({ text, label, copied, metric }: { text: string; label: string; copied: string; metric?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-secondary btn-sm"
      data-metric={metric}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => setDone(true));
      }}
    >
      <span aria-live="polite">{done ? copied : label}</span>
    </button>
  );
}

export function ShareBar({ url, title, labels }: { url: string; title: string; labels: ShareLabels }) {
  const u = encodeURIComponent(url);
  const links = [
    { name: 'LinkedIn', href: `https://www.linkedin.com/sharing/share-offsite/?url=${u}` },
    { name: 'Facebook', href: `https://www.facebook.com/sharer/sharer.php?u=${u}` },
    { name: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}` },
  ];
  return (
    <div className="btn-row" role="group" aria-label={labels.share}>
      {links.map((l) => (
        <a key={l.name} className="btn btn-secondary btn-sm" href={l.href} target="_blank" rel="noopener noreferrer" data-metric="share">
          {l.name}
        </a>
      ))}
      <CopyButton text={url} label={labels.copy} copied={labels.copied} metric="share" />
    </div>
  );
}
