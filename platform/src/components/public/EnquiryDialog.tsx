'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useActionState, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { sendEnquiryAction } from '@/app/[locale]/directory/actions';
import { FormMessage } from '@/components/ActionForm';
import Icon from '@/components/ui/Icon';
import { Dialog } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import { idle } from '@/lib/form-state';
import { todayMy } from '@/lib/dates';

function Send({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
      {label}
    </button>
  );
}

/**
 * "Message business" and "Ask for a quote". Message business goes straight to the conversation (/directory/<slug>/message opens or
 * creates it, no form first). Ask for a quote opens a dialog that asks what is needed, how many and by when, then starts the same
 * in-app conversation. Signed-out visitors are sent to sign in and come back to the same place.
 */
export default function EnquiryDialog({
  slug,
  name,
  accepting,
  signedIn,
  orgs,
  autoOpen = false,
  prefill,
  messageHref,
  messageNext,
  quoteNext,
  labels,
}: {
  slug: string;
  name: string;
  accepting: boolean;
  signedIn: boolean;
  orgs: { id: string; name: string }[];
  /** Opened straight from "Ask for a quote" on a directory card. */
  autoOpen?: boolean;
  /** From a listing page: what the quotation request starts with (the person can change all of it). */
  prefill?: { topic: string; details: string; quantity?: string };
  /** Where "Message" goes (a listing page adds ?product=<id> so the conversation is about that item). Default: the business message page. */
  messageHref?: string;
  /** Where a signed-out person returns to after signing in (locale-prefixed paths). */
  messageNext?: string;
  quoteNext?: string;
  /** Button texts on a listing page ("Message supplier", "Request quotation"). */
  labels?: { message: string; quote: string };
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [open, setOpen] = useState(autoOpen);
  const [state, action] = useActionState(sendEnquiryAction, idle);
  const formRef = useRef<HTMLFormElement>(null);
  const sent = state.status === 'success';

  useEffect(() => {
    const form = formRef.current;
    if (!form || state.status !== 'error' || !state.values) return;
    for (const [n, v] of Object.entries(state.values)) {
      const el = form.elements.namedItem(n);
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) if (el.type !== 'hidden') el.value = v;
    }
  }, [state]);

  if (!accepting) return <span className="tag t-gray tag-lg">{t('dir2.busyNote')}</span>;
  if (!signedIn) {
    return (
      <>
        <Link className="btn btn-primary" href={`/login?next=${encodeURIComponent(messageNext ?? `/${locale}/directory/${slug}/message`)}`}>
          <Icon name="message" size={18} />
          {labels?.message ?? t('dir2.messageBusiness')}
        </Link>
        <Link className="btn btn-secondary" href={`/login?next=${encodeURIComponent(quoteNext ?? `/${locale}/directory/${slug}?ask=1`)}`}>
          {labels?.quote ?? t('dir2.send')}
        </Link>
      </>
    );
  }
  // Each key is written out so the client message list (scripts/client-namespaces.mjs) can find it.
  const title = sent ? t('dir2.sentTitle', { name }) : t('dir2.dialogTitle', { name });
  return (
    <>
      <Link className="btn btn-primary" href={messageHref ?? `/directory/${slug}/message`} prefetch={false}>
        <Icon name="message" size={18} />
        {labels?.message ?? t('dir2.messageBusiness')}
      </Link>
      <button type="button" className="btn btn-secondary" onClick={() => setOpen(true)}>
        {labels?.quote ?? t('dir2.send')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} closeLabel={t('ws.close')}>
        {sent ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12, padding: '8px 0 4px' }}>
            <span style={{ width: 64, height: 64, borderRadius: 999, background: 'var(--tag-green-bg)', color: 'var(--brand)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={30} stroke={2.6} />
            </span>
            <FormMessage state={state} />
            <span className="mut">{t('dir2.sentSub')}</span>
            <div className="btn-row" style={{ justifyContent: 'center' }}>
              <Link className="btn btn-secondary" href="/requests">
                {t('nav.requests')}
              </Link>
              <button type="button" className="btn btn-primary" onClick={() => setOpen(false)} data-autofocus>
                {t('common.done')}
              </button>
            </div>
          </div>
        ) : (
          <form ref={formRef} action={action} className="form" style={{ maxWidth: 'none' }}>
            <input type="hidden" name="locale" value={locale} />
            <input type="hidden" name="slug" value={slug} />
            {orgs.length > 1 ? (
              <div className="field">
                <label htmlFor="enq-org">{t('dir2.dialogAs')}</label>
                <select id="enq-org" name="buyerOrgId" defaultValue={orgs[0]!.id}>
                  {orgs.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
            <div className="field">
              <label htmlFor="enq-topic">{t('dir2.dialogNeed')}</label>
              <input id="enq-topic" name="topic" type="text" required minLength={3} maxLength={200} placeholder={t('dir2.dialogNeedPh')} defaultValue={prefill?.topic} data-autofocus />
            </div>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <div className="field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="enq-qty">{t('dir2.dialogQty')}</label>
                  <input id="enq-qty" name="quantity" type="text" maxLength={60} defaultValue={prefill?.quantity} />
                </div>
                <div className="field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="enq-by">{t('dir2.dialogBy')}</label>
                  <input id="enq-by" name="neededBy" type="date" min={todayMy()} />
                </div>
            </div>
            <div className="field">
              <label htmlFor="enq-details">{t('dir2.dialogDetails')}</label>
              <textarea id="enq-details" name="details" rows={4} maxLength={800} required placeholder={t('dir2.dialogDetailsPh')} defaultValue={prefill?.details} />
            </div>
            <span className="mut" style={{ fontSize: '0.8125rem' }}>
              {t('dir2.dialogPrivacy')}
            </span>
            <FormMessage state={state} />
            <Send label={t('dir2.send')} />
          </form>
        )}
      </Dialog>
    </>
  );
}
