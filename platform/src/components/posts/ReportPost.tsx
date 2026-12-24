'use client';

import { Flag } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { reportPostAction } from '@/app/[locale]/posts/actions';
import ActionForm from '@/components/ActionForm';
import { SelectField, TextArea } from '@/components/Field';
import { Dialog } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import { REPORT_REASONS } from '@/lib/schemas';

/** "Report" on a post. Signed-out visitors are sent to sign in and come back to `next`. */
export default function ReportPost({ postId, signedIn, next }: { postId: string; signedIn: boolean; next: string }) {
  const t = useTranslations('postsView');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const label = (
    <>
      <Flag size={16} aria-hidden="true" />
      {t('report')}
    </>
  );
  if (!signedIn) {
    return (
      <Link className="btn btn-secondary btn-sm" href={`/login?next=${encodeURIComponent(next)}`} data-testid="post-report">
        {label}
      </Link>
    );
  }
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOpen(true)} data-testid="post-report">
        {label}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('reportTitle')} closeLabel={t('close')}>
        <ActionForm action={reportPostAction} submitLabel={t('reportSend')} restore>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="postId" value={postId} />
          <SelectField id={`reason-${postId}`} name="reason" label={t('reportReason')} defaultValue="misleading">
            {REPORT_REASONS.map((x) => (
              <option key={x} value={x}>
                {t(`reasons.${x}`)}
              </option>
            ))}
          </SelectField>
          <TextArea id={`note-${postId}`} name="note" label={t('reportNote')} maxLength={500} />
        </ActionForm>
      </Dialog>
    </>
  );
}
