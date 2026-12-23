import { getFormatter, getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import StatusChip from '@/components/StatusChip';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon from '@/components/ui/Icon';
import { humanizeCode } from '@/lib/admin-display';
import { scanNowAction, startReviewAction } from '@/app/[locale]/admin/verification/actions';
import type { Db } from '@/server/services/result';
import { scannerConfigured } from '@/server/scanner';
import { scanLabelKey } from '@/lib/scan-status';
import { getClaim, getOrgName, listAttachedDocuments, listEvents } from '@/server/services/verification';
import DecisionForm from './DecisionForm';

/** One verification claim for a reviewer: snapshot, owner note, documents, decision, history. Used by the full page and by the queue drawer. */
export default async function ClaimReview({ claimId, locale, db, canDecide, headingLevel = 2 }: { claimId: string; locale: string; db: Db; canDecide: boolean; headingLevel?: 1 | 2 }) {
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const claim = await getClaim(db, claimId);
  if (!claim) return <p className="message message-error">{t('adm2.noClaim')}</p>;
  const [orgName, docs, events] = await Promise.all([getOrgName(db, claim.org_id), listAttachedDocuments(db, claim.id, claim.version), listEvents(db, [claim.id])]);
  const open = claim.status === 'submitted' || claim.status === 'in_review';
  // Mirrors decide_claim: approval needs at least one document and every one of them clean.
  const approveBlocked = docs.length === 0 || docs.some((d) => d.scan_status !== 'clean');
  const unscanned = docs.some((d) => d.scan_status === 'pending' || d.scan_status === 'failed');
  const H = headingLevel === 1 ? 'h1' : 'h2';
  // Sections sit one level below the title: h2 on the full page, h3 inside the queue drawer.
  const S = headingLevel === 1 ? 'h2' : 'h3';
  const hiddenIds = (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="claimId" value={claim.id} />
    </>
  );
  const fields = t.raw('adminVer.fields') as Record<string, string>;
  // Identifiers stay out of the reading view; an administrator can still open them under "Technical record".
  const isId = (k: string) => k === 'id' || k.endsWith('_id');
  const snapshot = Object.entries(claim.snapshot ?? {});
  const readable = snapshot.filter(([k]) => !isId(k));
  const technical = [['claim', claim.id], ['organisation', claim.org_id], ...snapshot.filter(([k]) => isId(k))] as [string, unknown][];

  return (
    <div className="adm-pane">
      <div>
        <H style={{ margin: 0, fontSize: '1.4rem' }}>
          {orgName} &middot; {t(`claimTypes.${claim.claim_type}`)}
        </H>
        <p style={{ margin: '6px 0 0' }}>
          <StatusChip status={claim.status} label={t(`claimStatus.${claim.status}`)} /> &middot; {t('adminVer.version', { n: claim.version })}
        </p>
      </div>

      <section>
        <S style={{ margin: '0 0 8px' }}>{t('adminVer.snapshotTitle')}</S>
        <dl className="dl">
          {readable.map(([k, v]) => (
            <div key={k} style={{ display: 'contents' }}>
              <dt>{k in fields ? t(`adminVer.fields.${k}`) : humanizeCode(k)}</dt>
              <dd>{v === null || v === '' ? '-' : typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd>
            </div>
          ))}
        </dl>
        <details className="adm-tech">
          <summary>{t('adminUx.list.technical')}</summary>
          <dl className="adm-kv">
            {technical.map(([k, v]) => (
              <div key={k}>
                <dt>{humanizeCode(k)}</dt>
                <dd>{String(v)}</dd>
              </div>
            ))}
          </dl>
        </details>
      </section>

      <section>
        <S style={{ margin: '0 0 8px' }}>{t('adminVer.ownerNote')}</S>
        <div className="notice">{claim.owner_note ?? t('adminVer.noNote')}</div>
        {claim.decision_reason ? (
          <p>
            <strong>{t('adminVer.decisionReason')}:</strong> {claim.decision_reason}
          </p>
        ) : null}
      </section>

      <section>
        <S style={{ margin: '0 0 8px' }}>{t('adminVer.docsTitle')}</S>
        {docs.length === 0 ? (
          <p>{t('adminVer.noDocs')}</p>
        ) : (
          <ul className="adm-docs">
            {docs.map((d) => (
              <li key={d.id} className="adm-doc">
                <span className="adm-doc-ic" aria-hidden="true">
                  <Icon name="file" size={18} />
                </span>
                <span className="adm-doc-main">
                  <strong>{d.display_name}</strong>
                  <small>{t(`docTypes.${d.doc_type}`)}</small>
                </span>
                <StatusBadge label={`${t('adminVer.scan')}: ${t(`documents.${scanLabelKey(d)}`)}`} tone={d.scan_status === 'clean' ? 'green' : d.scan_status === 'infected' ? 'red' : 'gold'} />
                {d.scan_status === 'clean' ? (
                  <a className="btn btn-secondary btn-sm" href={`/api/v1/documents/${d.id}`}>
                    {t('adminVer.download')}
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {open && docs.length > 0 && docs.some((d) => d.scan_status !== 'clean') ? (
          <p role="alert" className="message message-error">
            <strong>{t('common.error')}: </strong>
            {t('adminVer.evidenceWarning')}
          </p>
        ) : null}
        {unscanned && !scannerConfigured() ? <p role="note">{t('adminVer.noScanner')}</p> : null}
        {unscanned && scannerConfigured() ? <ActionForm action={scanNowAction} submitLabel={t('adminVer.scanNow')} variant="secondary" className="inline-form">{hiddenIds}</ActionForm> : null}
      </section>

      {claim.status === 'submitted' ? (
        <ActionForm action={startReviewAction} submitLabel={t('adminVer.startReview')} variant="secondary">
          {hiddenIds}
        </ActionForm>
      ) : null}

      {open && canDecide ? (
        <section>
          <h3 style={{ margin: '0 0 8px' }}>{t('adminVer.decisionTitle')}</h3>
          <DecisionForm claimId={claim.id} version={claim.version} approveBlocked={approveBlocked} />
        </section>
      ) : open ? (
        <p className="muted">{t('adminVer.readOnly')}</p>
      ) : null}

      <section>
        <S style={{ margin: '0 0 8px' }}>{t('adminVer.historyTitle')}</S>
        <ol className="timeline">
          {events.map((e) => (
            <li key={e.id}>
              <strong>{t(`events.${e.event}`)}</strong>
              <br />
              <span className="muted">{fmt.dateTime(new Date(e.at), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' })} UTC</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
