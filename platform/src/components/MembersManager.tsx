import { getFormatter, getTranslations } from 'next-intl/server';
import {
  inviteAction,
  leaveOrgAction,
  removeMemberAction,
  revokeInvitationAction,
  setRoleAction,
} from '@/app/[locale]/orgs/[id]/members/actions';
import ConfirmAction from '@/components/business/ConfirmAction';
import StatusBadge from '@/components/shared/StatusBadge';
import { invitationState } from '@/lib/business-ui';
import { ADMIN_ROLES, ORG_ROLES, roleRank, type MemberRole } from '@/lib/permissions';
import type { MemberRow, OrgSummary, PendingInvitation } from '@/server/services/orgs';
import ActionForm from './ActionForm';
import UserAvatar from './ui/UserAvatar';
import { Field } from './Field';

interface Props {
  locale: string;
  /** People in this list whose picture the viewer may see. */
  avatars?: Set<string>;
  org: OrgSummary;
  meId: string;
  myRole: MemberRole;
  /** Permissions of myRole as stored in public.role_permissions. */
  perms: Set<string>;
  members: MemberRow[];
  invitations: PendingInvitation[];
}

/**
 * Members, invitations and role management. Controls are hidden when the user lacks the permission,
 * but this is only a convenience: every mutation is re-checked by the database RPCs.
 */
export default async function MembersManager({ locale, avatars, org, meId, myRole, perms, members, invitations }: Props) {
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const isMitra = org.type === 'mitra';
  const can = (orgPerm: string) => perms.has(isMitra ? 'admin:users' : orgPerm);
  const canInvite = can('member:invite');
  const canRemove = can('member:remove');
  const canSetRole = can('member:set_role');

  const assignable: readonly MemberRole[] = isMitra ? ADMIN_ROLES : ORG_ROLES.filter((r) => roleRank(r) <= roleRank(myRole));
  const canActOn = (m: MemberRow) => m.userId !== meId && (isMitra || myRole === 'owner' || roleRank(m.role) < roleRank(myRole));
  const hidden = (extra: Record<string, string>) => (
    <>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={org.id} />
      {Object.entries(extra).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
    </>
  );

  return (
    <>
      <div className="sechead">
        <h2>{t('members.membersTitle')}</h2>
        {canInvite ? (
          <a href="#invite-h" className="btn btn-primary">
            {t('uiBiz.team.inviteCta')}
          </a>
        ) : null}
      </div>
      {!canInvite && !canRemove && !canSetRole ? <p className="muted">{t('members.readOnly')}</p> : null}
      <div className="table-wrap" style={{ marginBottom: 28 }}>
        <table className="stack biz-table">
          <thead>
            <tr>
              <th scope="col">{t('members.name')}</th>
              <th scope="col">{t('members.role')}</th>
              <th scope="col">{t('biz2.products.colStatus')}</th>
              <th scope="col">{t('members.since')}</th>
              <th scope="col">{t('members.actions')}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => {
              const isMe = m.userId === meId;
              const actable = canActOn(m);
              return (
                <tr key={m.userId}>
                  <td data-label={t('members.name')}>
                    <span className="member-who">
                      <UserAvatar userId={m.userId} name={m.displayName || '?'} has={avatars?.has(m.userId)} size={32} />
                      <span>
                        {m.displayName || t('members.noName')} {isMe ? <span className="muted">{t('members.you')}</span> : null}
                      </span>
                    </span>
                  </td>
                  <td data-label={t('members.role')}>{t(`roles.${m.role}`)}</td>
                  <td data-label={t('biz2.products.colStatus')}>
                    <StatusBadge label={t('uiBiz.team.active')} tone="green" />
                  </td>
                  <td data-label={t('members.since')}>{fmt.dateTime(new Date(m.since), { dateStyle: 'medium', timeZone: 'UTC' })}</td>
                  <td data-label={t('members.actions')}>
                    <div className="biz-actions">
                    {canSetRole && actable ? (
                      <ActionForm action={setRoleAction} submitLabel={t('members.changeRole')} variant="secondary" className="inline-form">
                        {hidden({ userId: m.userId })}
                        <div className="field">
                          <label htmlFor={`role-${m.userId}`}>{t('members.newRole')}</label>
                          <select id={`role-${m.userId}`} name="role" defaultValue={m.role}>
                            {assignable.map((r) => (
                              <option key={r} value={r}>
                                {t(`roles.${r}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </ActionForm>
                    ) : null}
                    {canRemove && actable ? (
                      <ConfirmAction
                        action={removeMemberAction}
                        label={t('members.remove')}
                        title={t('uiBiz.team.removeTitle', { name: m.displayName || t('members.noName') })}
                        text={t('uiBiz.team.removeText')}
                        confirmLabel={t('uiBiz.team.removeYes')}
                        cancelLabel={t('uiBiz.team.cancel')}
                      >
                        {hidden({ userId: m.userId })}
                      </ConfirmAction>
                    ) : null}
                    {isMe ? (
                      <ConfirmAction
                        action={leaveOrgAction}
                        label={t('members.leave')}
                        title={t('uiBiz.team.leaveTitle', { name: org.name })}
                        text={t('uiBiz.team.leaveText')}
                        confirmLabel={t('uiBiz.team.leaveYes')}
                        cancelLabel={t('uiBiz.team.cancel')}
                      >
                        {hidden({})}
                      </ConfirmAction>
                    ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="mut biz-note" style={{ marginBottom: 20 }}>
        {t('uiBiz.team.emailNote')} {canSetRole ? t('uiBiz.team.changeHelp') : null}
      </p>

      {!isMitra ? (
        <details className="acard biz-how" style={{ marginBottom: 20 }}>
          <summary>{t('uiBiz.team.rolesTitle')}</summary>
          <dl className="biz-dl biz-roles">
            {(['owner', 'manager', 'staff', 'viewer'] as const).map((r) => (
              <div key={r} className="biz-dl-row">
                <dt>{t(`roles.${r}`)}</dt>
                <dd>{t(`uiBiz.team.role.${r}`)}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}

      {canInvite ? (
        <div className="xgrid xgrid-2" style={{ alignItems: 'start' }}>
          <section className="acard" aria-labelledby="invite-h">
          <h2 id="invite-h" className="biz-section">{t('members.inviteTitle')}</h2>
          {!isMitra ? <p className="mut biz-note">{t('uiBiz.team.inviteHelp')}</p> : null}
          <ActionForm action={inviteAction} submitLabel={t('members.inviteSubmit')}>
            {hidden({})}
            <Field id="invite-email" name="email" type="email" label={t('members.inviteEmail')} required autoComplete="off" inputMode="email" maxLength={254} />
            <div className="field">
              <label htmlFor="invite-role">{t('members.inviteRole')}</label>
              <select id="invite-role" name="role" defaultValue={isMitra ? assignable[0] : assignable[assignable.length - 1]}>
                {assignable.map((r) => (
                  <option key={r} value={r}>
                    {t(`roles.${r}`)}
                  </option>
                ))}
              </select>
            </div>
          </ActionForm>
          </section>

          <section className="acard" aria-labelledby="pending-h">
          <h2 id="pending-h">{t('members.pendingTitle')}</h2>
          {invitations.length === 0 ? (
            <p>{t('members.pendingNone')}</p>
          ) : (
            <ul className="card-list">
              {invitations.map((i) => (
                <li key={i.id} className="card">
                  <p style={{ margin: 0 }}>
                    <strong>{i.email}</strong> &middot; {t(`roles.${i.role}`)}{' '}
                    {invitationState(i.expiresAt) === 'expired' ? <StatusBadge label={t('uiBiz.team.expired')} tone="red" /> : <StatusBadge label={t('uiBiz.team.waiting')} tone="gold" />}
                  </p>
                  <p className="muted" style={{ margin: '0 0 8px' }}>
                    {t('members.expires')}: {fmt.dateTime(new Date(i.expiresAt), { dateStyle: 'medium', timeZone: 'UTC' })}
                  </p>
                  <ActionForm action={revokeInvitationAction} submitLabel={t('members.revoke')} variant="secondary" className="inline-form">
                    {hidden({ invitationId: i.id })}
                  </ActionForm>
                </li>
              ))}
            </ul>
          )}
          </section>
        </div>
      ) : null}
    </>
  );
}
