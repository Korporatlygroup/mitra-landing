import Icon from '@/components/ui/Icon';
import { attachmentUrl, categoryOfMime, extLabelOfMime, formatFileSize, type AttachmentView } from '@/lib/attachments';

export interface AttachmentLabels {
  scanning: string; blocked: string; replace: string; download: string;
  downloadName: (name: string) => string; openPhoto: (name: string) => string;
}

/**
 * The files of one message. Photos are thumbnails that open the viewer (and open the photo itself without JavaScript); other files are a row
 * with the name, type, size and a download link. A file still being checked shows "Scanning"; a blocked one shows why. Nothing here ever links
 * to storage: every link goes through the authorised route, which checks the conversation and the scan result each time.
 */
export default function AttachmentList({ items, labels, locale }: { items: AttachmentView[]; labels: AttachmentLabels; locale: string }) {
  if (!items.length) return null;
  const photos = items.filter((a) => a.status === 'clean' && categoryOfMime(a.mime) === 'image');
  const rest = items.filter((a) => !photos.includes(a));
  return (
    <div className="att" data-count={items.length}>
      {photos.length ? (
        <div className={`att-grid att-n${Math.min(photos.length, 4)}`}>
          {photos.map((a) => (
            <a key={a.id} className="att-photo" href={attachmentUrl(a.id)} target="_blank" rel="noopener" data-att-open data-att-id={a.id} data-att-name={a.name} data-att-size={formatFileSize(a.size, locale)} aria-label={labels.openPhoto(a.name)}
              style={a.width && a.height && photos.length === 1 ? { aspectRatio: `${a.width} / ${a.height}` } : undefined}>
              {/* eslint-disable-next-line @next/next/no-img-element -- served through the authorised route (a short-lived redirect), so next/image cannot optimise it */}
              <img src={attachmentUrl(a.id)} alt={a.name} loading="lazy" decoding="async" width={a.width ?? undefined} height={a.height ?? undefined} />
            </a>
          ))}
        </div>
      ) : null}
      {rest.map((a) => {
        const isImage = categoryOfMime(a.mime) === 'image';
        const ok = a.status === 'clean';
        const body = (
          <>
            <span className={`att-ico${isImage ? ' is-image' : ''}`} data-ext={extLabelOfMime(a.mime)}><Icon name={isImage ? 'image' : 'file'} size={20} /></span>
            <span className="att-info">
              <span className="att-name" title={a.name}>{a.name}</span>
              <span className="att-sub">
                <span>{extLabelOfMime(a.mime)} · {formatFileSize(a.size, locale)}</span>
                {a.status === 'scanning' ? <span className="att-state is-scan" role="status"><span className="att-spin" aria-hidden="true" />{labels.scanning}</span> : null}
                {a.status === 'blocked' ? <span className="att-state is-blocked"><Icon name="alert" size={14} />{labels.blocked}</span> : null}
                {a.status === 'replace' ? <span className="att-state is-blocked"><Icon name="alert" size={14} />{labels.replace}</span> : null}
              </span>
            </span>
            {ok ? <span className="att-dl" aria-hidden="true"><Icon name="download" size={18} /></span> : null}
          </>
        );
        return ok ? (
          <a key={a.id} className="att-doc" href={attachmentUrl(a.id, true)} aria-label={labels.downloadName(a.name)} data-testid="att-doc" data-status={a.status}>{body}</a>
        ) : (
          <div key={a.id} className={`att-doc is-${a.status}`} data-testid="att-doc" data-status={a.status}>{body}</div>
        );
      })}
    </div>
  );
}
