import { getFormatter, getTranslations } from 'next-intl/server';
import ActionForm from '@/components/ActionForm';
import { AdminPager, AdminSearch } from '@/components/admin/AdminListControls';
import PostCard from '@/components/posts/PostCard';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import TabsNav from '@/components/shared/TabsNav';
import { Link } from '@/i18n/navigation';
import { adminListState, adminSlice } from '@/lib/admin-list';
import { pageTitle } from '@/lib/metadata';
import { requireModerator } from '@/server/reviewer';
import { adminListPostComments, adminListPosts } from '@/server/services/posts';
import { moderateCommentAction, moderatePostAction } from './actions';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'postsView.adminTitle');
}

const TABS = ['reported', 'hidden', 'recent'] as const;
type Tab = (typeof TABS)[number];

/** Post moderation: reported, hidden and recently published posts; hide (with a reason), restore, or dismiss the reports. */
export default async function AdminPostsPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { locale } = await params;
  const sp = await searchParams;
  const { session, canReviewListings } = await requireModerator(locale, '/admin/posts');
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  if (!canReviewListings) {
    return (
      <>
        <PageHeader title={t('postsView.adminTitle')} />
        <p role="alert" className="message message-error">
          {t('adminList.noAccess')}
        </p>
      </>
    );
  }
  const tab: Tab = TABS.includes(sp.tab as Tab) ? (sp.tab as Tab) : 'reported';
  const r = await adminListPosts(session.supabase, tab);
  if (!r.ok) throw new Error(`database read failed: ${r.errorKey}`);
  const list = adminListState(sp);
  const shown = adminSlice(r.data, list, (p) => `${p.business.name ?? ''} ${p.body}`);
  const cr = tab === 'recent' ? null : await adminListPostComments(session.supabase, tab);
  if (cr && !cr.ok) throw new Error(`database read failed: ${cr.errorKey}`);
  const q = list.q.trim().toLowerCase();
  const comments = (cr?.ok ? cr.data : []).filter((c) => !q || `${c.business.name ?? ''} ${c.author ?? ''} ${c.body}`.toLowerCase().includes(q));

  return (
    <>
      <PageHeader title={t('postsView.adminTitle')} sub={t('postsView.adminIntro')} />
      <TabsNav label={t('postsView.tabsLabel')} items={TABS.map((x) => ({ href: `/admin/posts?tab=${x}`, label: t(`postsView.tabs.${x}`), active: x === tab }))} />
      <AdminSearch locale={locale} action="/admin/posts" q={list.q} total={shown.total} keep={{ tab }} />
      {shown.total === 0 ? (
        <EmptyState icon="flag" title={t(`postsView.empty.${tab}`)} text={t('postsView.adminIntro')} />
      ) : (
        <ul className="stack-x" style={{ listStyle: 'none', padding: 0, margin: 0, maxWidth: 760 }}>
          {shown.rows.map((p) => (
            <li key={p.id} className="rrow" data-testid="admin-post">
              {p.hidden ? (
                <p className="message message-error" style={{ margin: 0 }}>
                  {t('postsView.hiddenBecause', { reason: p.hidden_reason ?? '-' })}
                </p>
              ) : null}
              {p.status && p.status !== 'published' ? <span className="tag t-gray">{t(`postsView.status.${p.status}`)}</span> : null}
              <PostCard post={p} business={p.business} locale={locale} />
              {p.reports.length > 0 ? (
                <div data-testid="admin-post-reports">
                  <h2>{t('postsView.reportsCount', { n: p.reports.length })}</h2>
                  <ul>
                    {p.reports.map((x, i) => (
                      <li key={`${x.created_at}-${i}`}>
                        <strong>{t(`postsView.reasons.${x.reason}`)}</strong> · {fmt.dateTime(new Date(x.created_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}
                        {x.note ? <span style={{ display: 'block', overflowWrap: 'anywhere' }}>{x.note}</span> : null}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {p.hidden ? (
                <ActionForm action={moderatePostAction} submitLabel={t('postsView.restore')}>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="postId" value={p.id} />
                  <input type="hidden" name="action" value="restore" />
                </ActionForm>
              ) : (
                <ActionForm action={moderatePostAction} submitLabel={t('postsView.hide')} variant="danger" restore>
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="postId" value={p.id} />
                  <input type="hidden" name="action" value="hide" />
                  <div className="field">
                    <label htmlFor={`reason-${p.id}`}>{t('postsView.hideReason')}</label>
                    <textarea id={`reason-${p.id}`} name="reason" rows={2} required minLength={5} maxLength={1000} />
                  </div>
                </ActionForm>
              )}
              {p.reports.length > 0 ? (
                <ActionForm action={moderatePostAction} submitLabel={t('postsView.dismiss')} variant="secondary">
                  <input type="hidden" name="locale" value={locale} />
                  <input type="hidden" name="postId" value={p.id} />
                  <input type="hidden" name="action" value="dismiss" />
                </ActionForm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <AdminPager locale={locale} path="/admin/posts" page={shown.page} pages={shown.pages} params={{ tab, q: list.q }} />
      {comments.length > 0 ? (
        <section aria-labelledby="admin-comments" style={{ maxWidth: 760 }}>
          <h2 id="admin-comments">{t('social.adminComments', { n: comments.length })}</h2>
          <ul className="stack-x" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {comments.map((c) => (
              <li key={c.id} className="rrow" data-testid="admin-comment">
                {c.hidden ? (
                  <p className="message message-error" style={{ margin: 0 }}>
                    {t('postsView.hiddenBecause', { reason: c.hidden_reason ?? '-' })}
                  </p>
                ) : null}
                <p style={{ margin: 0 }}>
                  <strong>{c.author ?? t('social.member')}</strong> ·{' '}
                  <Link href={`/posts/${c.post_id}`} prefetch={false}>
                    {t('social.onPostBy', { name: c.business.name ?? '' })}
                  </Link>{' '}
                  · {fmt.dateTime(new Date(c.created_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}
                </p>
                <p style={{ margin: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{c.body}</p>
                {c.reports.length > 0 ? (
                  <ul>
                    {c.reports.map((x, i) => (
                      <li key={`${x.created_at}-${i}`}>
                        <strong>{t(`postsView.reasons.${x.reason}`)}</strong> · {fmt.dateTime(new Date(x.created_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' })}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {c.hidden ? (
                  <ActionForm action={moderateCommentAction} submitLabel={t('social.restoreComment')}>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="commentId" value={c.id} />
                    <input type="hidden" name="action" value="restore" />
                  </ActionForm>
                ) : (
                  <ActionForm action={moderateCommentAction} submitLabel={t('social.hideComment')} variant="danger" restore>
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="commentId" value={c.id} />
                    <input type="hidden" name="action" value="hide" />
                    <div className="field">
                      <label htmlFor={`creason-${c.id}`}>{t('postsView.hideReason')}</label>
                      <textarea id={`creason-${c.id}`} name="reason" rows={2} required minLength={5} maxLength={1000} />
                    </div>
                  </ActionForm>
                )}
                {c.reports.length > 0 ? (
                  <ActionForm action={moderateCommentAction} submitLabel={t('postsView.dismiss')} variant="secondary">
                    <input type="hidden" name="locale" value={locale} />
                    <input type="hidden" name="commentId" value={c.id} />
                    <input type="hidden" name="action" value="dismiss" />
                  </ActionForm>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}
