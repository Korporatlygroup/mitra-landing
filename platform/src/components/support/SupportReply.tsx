'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { replyTicketAction } from '@/app/[locale]/support/actions';
import { useRouter } from '@/i18n/navigation';
import { SUPPORT_LIMITS } from '@/lib/support';
import FilePicker from './FilePicker';
import { useSupportFiles } from './useSupportFiles';

/** The reporter's answer, with more evidence if needed. On a finished ticket the same form reopens it. */
export default function SupportReply({ ticketId, finished }: { ticketId: string; finished: boolean }) {
  const t = useTranslations('support');
  const te = useTranslations('errors');
  const router = useRouter();
  const files = useSupportFiles();
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (files.uploading) return setError(t('form.waitFiles'));
    if (files.failed) return setError(t('form.fixFiles'));
    setBusy(true);
    setError(null);
    setDone(false);
    try {
      const r = await replyTicketAction({ ticket: ticketId, body, files: files.ids, reopen: finished });
      if (r.ok) {
        setBody('');
        files.clear();
        setDone(true);
        router.refresh();
      } else setError(te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
    } catch {
      setError(te('internal'));
    }
    setBusy(false);
  }

  return (
    <form className="sup-form sup-reply" onSubmit={submit} data-testid="support-reply">
      <div className="field">
        <label htmlFor="sup-reply">{t(finished ? 'ticket.reopenLabel' : 'ticket.reply')}</label>
        <textarea id="sup-reply" rows={4} required maxLength={SUPPORT_LIMITS.text} value={body} onChange={(e) => setBody(e.target.value)} />
      </div>
      <FilePicker files={files} />
      {error ? (
        <p role="alert" className="message message-error">
          {error}
        </p>
      ) : null}
      {done ? (
        <p role="status" className="message message-ok">
          {t('ticket.replied')}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary sup-send" disabled={busy} aria-busy={busy}>
        {t(finished ? 'ticket.reopen' : 'ticket.send')}
      </button>
    </form>
  );
}
