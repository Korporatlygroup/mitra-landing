import { getTranslations } from 'next-intl/server';
import {
  removeDocumentAction,
  submitClaimAction,
  uploadDocumentAction,
  withdrawClaimAction,
} from '@/app/[locale]/orgs/[id]/business/actions';
import { scannerConfigured } from '@/server/scanner';
import { needsReplacement, scanLabelKey } from '@/lib/scan-status';
import { CLAIM_DOC_TYPES, type ClaimType } from '@/lib/schemas';
import {
  EDITABLE_STATUSES,
  WITHDRAWABLE_STATUSES,
  type Claim,
  type DocumentRow,
} from '@/server/services/verification';
import ActionForm from './ActionForm';
import ClaimFileField from './ClaimFileField';
import { SelectField, TextArea } from './Field';
import StatusChip from './StatusChip';

/** Documents, upload, send-for-review and withdraw controls for one claim type (owner / manager view). */
export default async function ClaimDocuments({
  locale,
  orgId,
  claimType,
  claim,
  docs,
  canSubmit,
}: {
  locale: string;
  orgId: string;
  claimType: ClaimType;
  claim: Claim | null;
  docs: DocumentRow[];
  canSubmit: boolean;
}) {
  const t = await getTranslations({ locale });
  const status = claim?.status ?? 'none';
  const editable = EDITABLE_STATUSES.includes(status);
  const unscanned = docs.some((d) => !needsReplacement(d) && (d.scan_status === 'pending' || d.scan_status === 'failed'));
  const sent = status === 'submitted' || status === 'in_review';
  const withdrawable = claim ? WITHDRAWABLE_STATUSES.includes(claim.status) : false;
  const hidden = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="claimType" value={claimType} />
    </>
  );

  return (
    <section className="card" aria-labelledby={`claim-${claimType}`}>
      <h3 id={`claim-${claimType}`}>
        {t(`claimTypes.${claimType}`)} <StatusChip status={status} label={t(`claimStatus.${status}`)} />
      </h3>

      {docs.length === 0 ? (
        <p>{t('documents.none')}</p>
      ) : (
        <ul className="card-list">
          {docs.map((d) => (
            <li key={d.id} className="card">
              <p style={{ margin: 0 }}>
                <strong>{d.display_name}</strong> &middot; {t(`docTypes.${d.doc_type}`)}
              </p>
              <p style={{ margin: '4px 0' }}>{t(`documents.${scanLabelKey(d)}`)}</p>
              <p className="link-row">
                {d.scan_status === 'clean' ? <a href={`/api/v1/documents/${d.id}`}>{t('documents.download')}</a> : null}
              </p>
              {canSubmit && editable ? (
                <ActionForm action={removeDocumentAction} submitLabel={t('ob.s5.remove')} variant="danger" className="inline-form">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="orgId" value={orgId} />
                  <input type="hidden" name="docId" value={d.id} />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {sent && unscanned ? (
        <p className="message" role="note">
          <strong>{t('ver.sentPending')}</strong>
        </p>
      ) : null}
      {!scannerConfigured() && (unscanned || (canSubmit && editable)) ? (
        <p className="hint" role="note">
          {t('documents.noScanner')}
        </p>
      ) : null}
      {canSubmit && editable ? (
        <ActionForm action={uploadDocumentAction} submitLabel={t('ob.s5.upload')} variant="secondary">
          {hidden}
          <SelectField id={`dt-${claimType}`} name="docType" label={t('ob.s5.docType')}>
            {CLAIM_DOC_TYPES[claimType].map((dt) => (
              <option key={dt} value={dt}>
                {t(`docTypes.${dt}`)}
              </option>
            ))}
          </SelectField>
          <ClaimFileField id={`file-${claimType}`} label={t('ob.s5.file')} hint={t('ob.s5.fileHint')} />
        </ActionForm>
      ) : null}
      {canSubmit && editable ? (
        <ActionForm action={submitClaimAction} submitLabel={claim && claim.version > 0 ? t('ver.resubmit') : t('ob.s5.submit')}>
          {hidden}
          {claim && claim.version > 0 ? <p className="hint">{t('ver.resubmitHint')}</p> : null}
          <TextArea id={`note-${claimType}`} name="note" label={t('ob.s5.noteLabel')} hint={t('ob.s5.noteHint')} maxLength={1000} />
        </ActionForm>
      ) : null}

      {canSubmit && withdrawable && claim ? (
        <ActionForm action={withdrawClaimAction} submitLabel={t('ver.withdraw')} variant="danger" className="inline-form">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="orgId" value={orgId} />
          <input type="hidden" name="claimId" value={claim.id} />
        </ActionForm>
      ) : null}
      {!editable && !withdrawable ? <p className="muted">{t('ob.s5.alreadySent')}</p> : null}
    </section>
  );
}
