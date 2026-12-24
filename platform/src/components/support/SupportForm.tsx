'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useRef, useState, type FormEvent } from 'react';
import { submitTicketAction } from '@/app/[locale]/support/actions';
import { useRouter } from '@/i18n/navigation';
import { describeAgent, DIAGNOSTIC_KEYS, safePage, SUPPORT_AREAS, SUPPORT_KINDS, SUPPORT_LIMITS, type Diagnostics, type SupportArea, type SupportKind } from '@/lib/support';
import FilePicker from './FilePicker';
import { LAST_PAGE_KEY } from './LastPage';
import { useSupportFiles } from './useSupportFiles';

export default function SupportForm({ kind: firstKind, area: firstArea, orgId, release, errorRef }: { kind: SupportKind; area: SupportArea | ''; orgId: string | null; release: string; errorRef: string | null }) {
  const t = useTranslations('support');
  const te = useTranslations('errors');
  const locale = useLocale();
  const router = useRouter();
  const files = useSupportFiles();
  const [kind, setKind] = useState(firstKind);
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The same form always carries the same key, so a double tap or a retry can never make a second ticket.
  const clientKey = useRef<string | null>(null);

  function collect(): Diagnostics {
    let page: string | null = null;
    try {
      page = safePage(sessionStorage.getItem(LAST_PAGE_KEY));
    } catch {
      // Storage switched off: no page.
    }
    const agent = describeAgent(navigator.userAgent);
    return {
      ...(page ? { page } : {}),
      ...agent,
      device: t(window.matchMedia('(pointer: coarse)').matches ? 'diag.phone' : 'diag.computer'),
      screen: `${window.screen.width} x ${window.screen.height}`,
      language: locale,
      time: new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
      release,
      ...(errorRef ? { error: errorRef } : {}),
    };
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (sending) return;
    if (files.uploading) return setError(t('form.waitFiles'));
    if (files.failed) return setError(t('form.fixFiles'));
    const f = new FormData(e.currentTarget);
    const text = (k: string) => String(f.get(k) ?? '');
    setSending(true);
    setError(null);
    clientKey.current ??= crypto.randomUUID();
    try {
      const r = await submitTicketAction({
        client_key: clientKey.current, kind, area: text('area'), subject: text('subject'), description: text('description'),
        steps: kind === 'problem' ? text('steps') : '', org_id: orgId, files: files.ids, diagnostics: diag,
      });
      if (r.ok) return router.replace(`/support/tickets/${r.id}?sent=1`);
      setError(te.has(r.errorKey) ? te(r.errorKey) : te('internal'));
    } catch {
      setError(te('internal'));
    }
    setSending(false);
  }

  return (
    <form className="sup-form" onSubmit={submit} data-testid="support-form">
      <fieldset className="sup-kinds">
        <legend className="lbl">{t('form.type')}</legend>
        {SUPPORT_KINDS.map((k) => (
          <label key={k}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <span>{t(`kinds.${k}`)}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="sup-area">{t('form.area')}</label>
        <select id="sup-area" name="area" required defaultValue={firstArea}>
          <option value="" disabled>
            {t('form.areaPick')}
          </option>
          {SUPPORT_AREAS.map((a) => (
            <option key={a} value={a}>
              {t(`areas.${a}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="sup-subject">{t('form.subject')}</label>
        <input id="sup-subject" name="subject" type="text" required minLength={3} maxLength={SUPPORT_LIMITS.subject} autoComplete="off" />
      </div>
      <div className="field">
        <label htmlFor="sup-text">{t(`form.description.${kind}`)}</label>
        <textarea id="sup-text" name="description" rows={5} required minLength={5} maxLength={SUPPORT_LIMITS.text} aria-describedby="sup-text-hint" />
        <p id="sup-text-hint" className="hint">
          {t('form.noPasswords')}
        </p>
      </div>
      {kind === 'problem' ? (
        <div className="field">
          <label htmlFor="sup-steps">{t('form.steps')}</label>
          <textarea id="sup-steps" name="steps" rows={3} maxLength={SUPPORT_LIMITS.steps} aria-describedby="sup-steps-hint" />
          <p id="sup-steps-hint" className="hint">
            {t('form.stepsHint')}
          </p>
        </div>
      ) : null}
      <FilePicker files={files} />
      <div>
        <div className="field check">
          <input id="sup-diag" type="checkbox" checked={diag !== null} onChange={(e) => setDiag(e.target.checked ? collect() : null)} aria-describedby="sup-diag-hint" />
          <label htmlFor="sup-diag">{t('form.diag')}</label>
        </div>
        <p id="sup-diag-hint" className="hint">
          {t('form.diagHint')}
        </p>
        {diag ? (
          <dl className="sup-diag" data-testid="support-diagnostics">
            {DIAGNOSTIC_KEYS.filter((k) => diag[k]).map((k) => (
              <div key={k}>
                <dt>{t(`diag.${k}`)}</dt>
                <dd>{diag[k]}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="message message-error">
          {error}
        </p>
      ) : null}
      <button type="submit" className="btn btn-primary sup-send" disabled={sending} aria-busy={sending} data-testid="support-send">
        {sending ? t('form.sending') : t('form.send')}
      </button>
    </form>
  );
}
