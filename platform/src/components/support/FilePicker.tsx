'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import Icon from '@/components/ui/Icon';
import { formatFileSize } from '@/lib/attachments';
import { SUPPORT_DOCUMENT_ACCEPT, SUPPORT_LIMITS, SUPPORT_MEDIA_ACCEPT } from '@/lib/support';
import type { SupportFiles } from './useSupportFiles';

/** Add files by choosing, dropping, pasting a screenshot or (on a phone) taking a photo. Shows each file's progress. */
export default function FilePicker({ files }: { files: SupportFiles }) {
  const t = useTranslations('support.files');
  const locale = useLocale();
  const [over, setOver] = useState(false);
  const media = useRef<HTMLInputElement>(null);
  const doc = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  const onPaste = useEffectEvent((e: ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData?.files ?? []);
    if (pasted.length === 0) return;
    e.preventDefault();
    void files.add(pasted);
  });
  useEffect(() => {
    const listener = (e: ClipboardEvent) => onPaste(e);
    document.addEventListener('paste', listener);
    return () => document.removeEventListener('paste', listener);
  }, []);

  const input = (ref: typeof media, accept: string, testid: string, capture = false) => (
    <input
      ref={ref}
      type="file"
      hidden
      multiple={!capture}
      accept={accept}
      capture={capture ? 'environment' : undefined}
      data-testid={testid}
      onChange={(e) => {
        const chosen = Array.from(e.target.files ?? []);
        e.target.value = '';
        void files.add(chosen);
      }}
    />
  );

  return (
    <div
      role="group"
      aria-labelledby="sup-files"
      className="sup-files"
      data-over={over}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void files.add(Array.from(e.dataTransfer.files));
      }}
    >
      <p id="sup-files" className="lbl">
        {over ? t('drop') : t('label')}
      </p>
      <div className="sup-files-add">
        <button type="button" className="btn btn-secondary btn-sm sup-camera" onClick={() => camera.current?.click()}>
          <Icon name="camera" size={18} /> {t('camera')}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => media.current?.click()}>
          <Icon name="image" size={18} /> {t('media')}
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => doc.current?.click()}>
          <Icon name="paperclip" size={18} /> {t('document')}
        </button>
      </div>
      {input(camera, 'image/*', 'support-camera', true)}
      {input(media, SUPPORT_MEDIA_ACCEPT, 'support-media')}
      {input(doc, SUPPORT_DOCUMENT_ACCEPT, 'support-document')}
      <p className="hint">{t('hint', { n: SUPPORT_LIMITS.files })}</p>
      {files.error ? (
        <p role="alert" className="message message-error" data-testid="support-file-error">
          {files.error}
        </p>
      ) : null}
      {files.items.length > 0 ? (
        <ul className="sup-items">
          {files.items.map((i) => (
            <li key={i.key} data-testid="support-item" data-phase={i.phase}>
              {i.url && i.kind === 'image' ? (
                // eslint-disable-next-line @next/next/no-img-element -- local preview of a file the person just chose
                <img src={i.url} alt="" className="sup-thumb" />
              ) : i.url ? (
                <video src={i.url} className="sup-thumb" muted playsInline preload="metadata" aria-hidden="true" />
              ) : (
                <span className="sup-thumb" aria-hidden="true">
                  <Icon name={i.kind === 'video' ? 'camera' : 'file'} size={22} />
                </span>
              )}
              <div className="sup-item-text">
                <strong>{i.name}</strong>
                {i.phase === 'uploading' ? (
                  <>
                    <progress max={100} value={i.percent} aria-label={i.name} />
                    <span className="mut">{t('uploading', { n: i.percent })}</span>
                  </>
                ) : i.phase === 'done' ? (
                  <span className="mut" role="status">
                    {t('uploaded')}, {formatFileSize(i.size, locale)}
                  </span>
                ) : (
                  <span className="sup-bad" role="alert">
                    {i.error}
                  </span>
                )}
              </div>
              {i.phase === 'error' && i.file ? (
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => files.retry(i)}>
                  {t('retry')}
                </button>
              ) : null}
              <button type="button" className="sup-x" aria-label={t('remove', { name: i.name })} onClick={() => files.remove(i)}>
                <Icon name="x" size={18} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
