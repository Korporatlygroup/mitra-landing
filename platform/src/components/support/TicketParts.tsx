import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import Icon from '@/components/ui/Icon';
import { formatFileSize } from '@/lib/attachments';
import { DIAGNOSTIC_KEYS, type Diagnostics, type SupportFile } from '@/lib/support';

/** Files on a ticket. One that has not passed the virus scan is named but cannot be opened, by anyone. */
export async function TicketFiles({ files, locale }: { files: SupportFile[]; locale: string }) {
  if (files.length === 0) return null;
  const t = await getTranslations({ locale, namespace: 'support.files' });
  return (
    <ul className="sup-attached">
      {files.map((f) => {
        const href = `/api/v1/support-files/${f.id}`;
        const clean = f.scan_status === 'clean';
        return (
          <li key={f.id} data-testid="ticket-file" data-scan={f.scan_status}>
            {clean && f.kind === 'image' ? (
              <a href={href} target="_blank" rel="noopener noreferrer" aria-label={t('open', { name: f.file_name })}>
                {/* eslint-disable-next-line @next/next/no-img-element -- private file behind a permission check */}
                <img src={href} alt="" loading="lazy" className="sup-shot" />
              </a>
            ) : clean && f.kind === 'video' ? (
              <video src={href} controls preload="none" className="sup-shot" aria-label={f.file_name} />
            ) : null}
            <span className="sup-file-line">
              <Icon name={f.kind === 'image' ? 'image' : f.kind === 'video' ? 'camera' : 'file'} size={16} />
              {clean ? (
                <a href={`${href}?dl=1`} aria-label={t('open', { name: f.file_name })}>
                  {f.file_name}
                </a>
              ) : (
                <span>{f.file_name}</span>
              )}
              <span className="mut">{clean ? formatFileSize(f.size_bytes, locale) : t(f.scan_status === 'infected' ? 'blocked' : 'checking')}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** One entry in the conversation. */
export function Entry({ who, when, tone, badge, children }: { who: string; when: string; tone: 'user' | 'staff' | 'note'; badge?: string; children: ReactNode }) {
  return (
    <li className={`sup-entry sup-${tone}`} data-testid={`entry-${tone}`}>
      <p className="sup-entry-head">
        <strong>{who}</strong>
        {badge ? <span className="chip-x gold">{badge}</span> : null}
        <span className="mut">{when}</span>
      </p>
      {children}
    </li>
  );
}

export async function DiagnosticsList({ diagnostics, locale }: { diagnostics: Diagnostics; locale: string }) {
  const t = await getTranslations({ locale, namespace: 'support.diag' });
  return (
    <dl className="sup-diag">
      {DIAGNOSTIC_KEYS.filter((k) => diagnostics[k]).map((k) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{diagnostics[k]}</dd>
        </div>
      ))}
    </dl>
  );
}
