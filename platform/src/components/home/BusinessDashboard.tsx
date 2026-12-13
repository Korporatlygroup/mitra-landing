import { deliveryPlace } from '@/lib/request-place';
import { getFormatter, getTranslations } from 'next-intl/server';
import RecentActivity from '@/components/deals/RecentActivity';
import StatusBadge from '@/components/shared/StatusBadge';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { isEstablished, nextStepIndex, setupPath, showMedianReply, type SetupKey } from '@/lib/business-ui';
import { matchProgramme, rankMatches, type MatchResult } from '@/lib/gov-matching';
import { toProgramme } from '@/lib/gov-relevance';
import { listOrgProducts } from '@/server/services/biz-products';
import { getOwnerListing, listSellerRequests, type SellerInboxRow } from '@/server/services/directory';
import { sellerLeadMetrics } from '@/server/services/enquiries';
import { getMatchProfile, listGovProgrammes } from '@/server/services/gov';
import type { MemberRole } from '@/lib/permissions';
import { getRolePermissions } from '@/server/services/orgs';
import type { Db } from '@/server/services/result';
import { getBusinessProfile, getRepresentative, getVerificationSummary } from '@/server/services/verification';

const STEP_ICON: Record<SetupKey, IconName> = { business: 'store', listing: 'eye', offers: 'box', customers: 'search', assistance: 'money', opportunities: 'target' };

interface Props {
  locale: string;
  db: Db;
  userId: string;
  userName: string;
  org: { id: string; name: string };
  isStaff: boolean;
  adminWaiting: number;
}

/**
 * The business owner's Home. A new owner sees one short ordered setup path; an established owner (listing published, or customers,
 * quotations or agreements exist) sees the work waiting: enquiries, conversations, quotations, agreements, opportunities, activity and
 * next actions. Every figure is a count of stored rows the member may read, and a tile is only shown when it has something to count.
 */
export default async function BusinessDashboard({ locale, db, userId, userName, org, isStaff, adminWaiting }: Props) {
  const t = await getTranslations({ locale });
  const fmt = await getFormatter({ locale });
  const u = (k: string, v?: Record<string, string | number>) => t(`uiBiz.home.${k}`, v);
  const base = `/orgs/${org.id}/business`;

  const { data: me } = await db.from('memberships').select('role').eq('org_id', org.id).eq('user_id', userId).eq('status', 'active').maybeSingle();
  const perms = me?.role ? await getRolePermissions(db, me.role as MemberRole) : new Set<string>();
  const canEdit = perms.has('business:edit');
  const canRespond = perms.has('request:respond');

  const [profile, rep, listing, products, metrics, requests, govProfile, claims, enquiries, quotes, orders] = await Promise.all([
    getBusinessProfile(db, org.id),
    getRepresentative(db, org.id),
    getOwnerListing(db, org.id),
    canEdit ? listOrgProducts(db, org.id) : Promise.resolve([]),
    sellerLeadMetrics(db, org.id),
    canRespond ? listSellerRequests(db, org.id, 'all').catch(() => [] as SellerInboxRow[]) : Promise.resolve([] as SellerInboxRow[]),
    perms.has('assist:manage') ? getMatchProfile(db, org.id) : Promise.resolve(null),
    getVerificationSummary(db, org.id),
    db.from('enquiries').select('id, topic, status, updated_at').eq('seller_org_id', org.id).in('status', ['open', 'awaiting_seller', 'awaiting_buyer']).order('updated_at', { ascending: false }).limit(50),
    db.from('quotations').select('id, enquiry_id, status, updated_at').eq('seller_org_id', org.id).in('status', ['sent', 'revision_requested']).order('updated_at', { ascending: false }).limit(50),
    db.from('orders').select('id, reference, status, total, currency, enquiry_id, updated_at').eq('seller_org_id', org.id).not('status', 'in', '(completed,cancelled)').order('updated_at', { ascending: false }).limit(50),
  ]);
  const m = metrics.ok ? metrics.data : null;
  const enq = enquiries.data ?? [];
  const quo = quotes.data ?? [];
  const ord = orders.data ?? [];
  const waitingOnUs = enq.filter((e) => e.status === 'awaiting_seller' || e.status === 'open');
  const newRequests = requests.filter((r) => r.match_status === 'invited' && r.request_status === 'open');
  const revision = quo.filter((q) => q.status === 'revision_requested');
  const draft = listing?.draft;
  const approved = claims.filter((c) => c.status === 'approved').length;
  const needsInfo = claims.some((c) => c.status === 'needs_info');
  const answeredHelp = govProfile?.ok ? govProfile.data.version >= 1 : false;

  const facts = {
    hasProfile: Boolean(profile),
    registrationDone: Boolean(profile && (profile.registration_status === 'unregistered' || profile.ssm_number)),
    hasLocation: Boolean(profile?.state || profile?.region),
    hasRepresentative: Boolean(rep?.full_name),
    listingWritten: Boolean(draft?.headline && draft?.description),
    listingPublished: listing?.live_status === 'published',
    offers: products.length + (draft?.services?.length ?? 0),
    assistanceAnswered: answeredHelp,
    requestsSeen: requests.length,
    enquiriesReceived: m?.enquiries_received ?? enq.length,
    quotesSent: m?.quotes_sent ?? 0,
    orders: ord.length,
  };
  const established = isEstablished(facts);

  // Topics for the quotation and agreement rows come from their conversations (RLS lets the seller read both).
  const enquiryIds = [...new Set([...quo.map((q) => q.enquiry_id as string), ...ord.map((o) => o.enquiry_id as string)])];
  const topics = new Map<string, string>();
  if (enquiryIds.length) {
    const { data } = await db.from('enquiries').select('id, topic').in('id', enquiryIds);
    for (const r of data ?? []) topics.set(r.id as string, r.topic as string);
  }

  // Opportunities: assistance programmes that are a potential match for the saved answers, otherwise open requests the business was invited to.
  let opportunities: { key: string; title: string; meta: string; href: string }[] = [];
  if (established && answeredHelp && govProfile?.ok) {
    const list = await listGovProgrammes(db, { limit: 100 });
    if (list.ok) {
      opportunities = rankMatches(list.data.map((p) => ({ p, programme: toProgramme(p), match: matchProgramme(toProgramme(p), govProfile.data) as MatchResult })))
        .filter((x) => x.match.label === 'potential_match')
        .slice(0, 3)
        .map(({ p }) => ({ key: p.id, title: p.name, meta: p.agency_name, href: `/business-help/${p.slug}` }));
    }
  }
  if (established && opportunities.length === 0) {
    opportunities = newRequests.slice(0, 3).map((r) => ({ key: r.request_id, title: r.title ?? u('untitledRequest'), meta: deliveryPlace(locale, r), href: `${base}/requests/${r.request_id}` }));
  }

  type Task = { key: string; text: string; href: string };
  const tasks: Task[] = [];
  if (needsInfo) tasks.push({ key: 'info', text: u('taskInfo'), href: `${base}/verification` });
  if (waitingOnUs.length > 0) tasks.push({ key: 'reply', text: u('taskReply', { n: waitingOnUs.length }), href: '/enquiries' });
  if (revision.length > 0) tasks.push({ key: 'revise', text: u('taskRevise', { n: revision.length }), href: '/enquiries' });
  if (newRequests.length > 0) tasks.push({ key: 'req', text: u('taskRequests', { n: newRequests.length }), href: `${base}/requests` });
  if (m && m.follow_ups_due > 0) tasks.push({ key: 'follow', text: u('taskFollowUps', { n: m.follow_ups_due }), href: '/enquiries' });
  if (ord.some((o) => o.status === 'agreed')) tasks.push({ key: 'start', text: u('taskStart'), href: '/orders' });
  if (approved === 0 && perms.has('verification:submit')) tasks.push({ key: 'verify', text: u('taskVerify'), href: `${base}/verification` });
  if (!answeredHelp && perms.has('assist:manage')) tasks.push({ key: 'assist', text: u('taskAssist'), href: '/business-help/find' });

  const steps = setupPath(facts, base);
  const nextIdx = nextStepIndex(steps);
  const doneCount = steps.filter((s) => s.done).length;
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' });
  const money = (v: string | number, c: string) => `${c} ${fmt.number(Number(v), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const dur = (mins: number) => (mins < 60 ? t('biz2.home.minutes', { n: Math.round(mins) }) : mins < 2880 ? t('biz2.home.hours', { n: Math.round(mins / 6) / 10 }) : t('biz2.home.days', { n: Math.round(mins / 144) / 10 }));

  const tiles = [
    { key: 'enq', n: waitingOnUs.length, label: u('statEnquiries'), href: '/enquiries' },
    { key: 'conv', n: enq.length, label: u('statConversations'), href: '/enquiries' },
    { key: 'quotes', n: quo.length, label: u('statQuotes'), href: '/enquiries' },
    { key: 'deals', n: ord.length, label: u('statDeals'), href: '/orders' },
    { key: 'req', n: newRequests.length, label: u('statRequests'), href: `${base}/requests` },
  ].filter((x) => x.n > 0);

  const header = (
    <div className="pagehead biz-dash-head">
      <div>
        <h1>{t('home.titleSignedIn', { name: userName })}</h1>
        <p>
          {profile?.business_name ?? org.name} · {approved > 0 ? t('apphome.reviewed') : t('apphome.notReviewed')}
        </p>
      </div>
      <div className="pagehead-actions">
        {isStaff ? (
          <Link href="/admin" className="btn btn-secondary btn-sm">
            <Icon name="shield" size={16} />
            {adminWaiting > 0 ? t('apphome.adminWaiting', { n: adminWaiting }) : t('apphome.adminOpen')}
          </Link>
        ) : null}
        {facts.listingPublished && listing?.slug ? (
          <Link href={`/directory/${listing.slug}`} className="btn btn-secondary btn-sm">
            <Icon name="eye" size={16} />
            {u('viewPublic')}
          </Link>
        ) : null}
      </div>
    </div>
  );

  if (!established) {
    return (
      <div className="wide biz-dash">
        {header}
        <section className="acard biz-setup" aria-labelledby="setup-h">
          <div className="biz-setup-head">
            <div>
              <h2 id="setup-h">{t('deals.homeNext')}</h2>
              <p className="mut">{u('setupIntro')}</p>
            </div>
            <div className="biz-setup-progress">
              <div className="acard-bar" role="progressbar" aria-label={u('setupProgress')} aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={doneCount}>
                <i style={{ width: `${(doneCount / steps.length) * 100}%` }} />
              </div>
              <span>{u('setupOf', { done: doneCount, total: steps.length })}</span>
            </div>
          </div>
          <ol className="biz-steps">
            {steps.map((s, i) => (
              <li key={s.key} className={s.done ? 'is-done' : i === nextIdx ? 'is-next' : undefined}>
                <span className="biz-step-n" aria-hidden="true">
                  {s.done ? <Icon name="check" size={16} stroke={3} /> : i + 1}
                </span>
                <span className="biz-step-text">
                  <strong>
                    <Icon name={STEP_ICON[s.key]} size={16} /> {u(`step.${s.key}.title`)}
                  </strong>
                  <span className="mut">{u(`step.${s.key}.text`)}</span>
                </span>
                {s.done ? (
                  <span className="biz-step-done">{t('common.done')}</span>
                ) : (
                  <Link href={s.href} className={`btn btn-sm ${i === nextIdx ? 'btn-primary' : 'btn-secondary'}`}>
                    {s.key === 'business' && !facts.hasProfile ? t('deals.quick.homeAction') : u(`step.${s.key}.action`)}
                    <span className="sr">: {u(`step.${s.key}.title`)}</span>
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </section>
        {tasks.some((x) => x.key === 'info') ? (
          <p className="banner" role="note">
            <Link href={`${base}/verification`}>{u('taskInfo')}</Link>
          </p>
        ) : null}
        <div className="xgrid xgrid-2">
          <Link href={`${base}/360`} className="acard biz-link-card">
            <strong>{t('deals.nav.businessDetails')}</strong>
            <span className="mut">{t('deals.homeDetailsText')}</span>
          </Link>
          <Link href="/deals" className="acard biz-link-card">
            <strong>{t('deals.nav.myDeals')}</strong>
            <span className="mut">{t('deals.homeDealsText')}</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="wide biz-dash">
      {header}
      {tiles.length > 0 || showMedianReply(m) ? (
        <section aria-label={u('numbersLabel')} className="biz-tiles">
          {tiles.map((x) => (
            <Link key={x.key} href={x.href} className="mcard mcard-link">
              <b>{x.n}</b>
              <span>{x.label}</span>
            </Link>
          ))}
          {m && showMedianReply(m) && m.median_response_minutes !== null ? (
            <div className="mcard">
              <b>{dur(m.median_response_minutes)}</b>
              <span>{u('statReply', { n: m.enquiries_answered })}</span>
            </div>
          ) : null}
        </section>
      ) : null}

      <div className="biz-dash-split">
        <div className="biz-dash-main">
          <section aria-labelledby="enq-h" className="acard">
            <div className="sechead">
              <h2 id="enq-h">{u('enquiriesTitle')}</h2>
              <Link href="/enquiries">{t('apphome.seeAll')}</Link>
            </div>
            {enq.length === 0 ? (
              <p className="mut" style={{ margin: 0 }}>{u('enquiriesNone')}</p>
            ) : (
              <ul className="biz-rows">
                {enq.slice(0, 5).map((e) => (
                  <li key={e.id as string}>
                    <Link href={`/enquiries/${e.id}`}>{e.topic as string}</Link>
                    <span className="biz-row-meta">
                      <StatusBadge label={u(`enqStatus.${e.status}`)} tone={e.status === 'awaiting_buyer' ? 'neutral' : 'gold'} />
                      <time dateTime={e.updated_at as string}>{date(e.updated_at as string)}</time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="quo-h" className="acard">
            <div className="sechead">
              <h2 id="quo-h">{u('quotesTitle')}</h2>
            </div>
            {quo.length === 0 ? (
              <p className="mut" style={{ margin: 0 }}>{u('quotesNone')}</p>
            ) : (
              <ul className="biz-rows">
                {quo.slice(0, 5).map((q) => (
                  <li key={q.id as string}>
                    <Link href={`/enquiries/${q.enquiry_id}`}>{topics.get(q.enquiry_id as string) ?? u('untitled')}</Link>
                    <span className="biz-row-meta">
                      <StatusBadge label={u(`quoteStatus.${q.status}`)} tone={q.status === 'revision_requested' ? 'gold' : 'brand'} />
                      <time dateTime={q.updated_at as string}>{date(q.updated_at as string)}</time>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="ord-h" className="acard">
            <div className="sechead">
              <h2 id="ord-h">{u('dealsTitle')}</h2>
              <Link href="/orders">{t('apphome.seeAll')}</Link>
            </div>
            {ord.length === 0 ? (
              <p className="mut" style={{ margin: 0 }}>{u('dealsNone')}</p>
            ) : (
              <ul className="biz-rows">
                {ord.slice(0, 5).map((o) => (
                  <li key={o.id as string}>
                    <Link href={`/orders/${o.id}`}>{topics.get(o.enquiry_id as string) ?? (o.reference as string)}</Link>
                    <span className="biz-row-meta">
                      <StatusBadge label={u(`orderStatus.${o.status}`)} tone={o.status === 'disputed' ? 'red' : 'green'} />
                      <span className="num">{money(o.total as string, o.currency as string)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="act-h" className="acard">
            <div className="sechead">
              <h2 id="act-h">{t('deals.latestActivity')}</h2>
            </div>
            <RecentActivity db={db} locale={locale} limit={5} />
          </section>
        </div>

        <aside className="biz-dash-aside">
          <section aria-labelledby="next-h" className="acard">
            <h2 id="next-h" className="biz-h2">{u('nextTitle')}</h2>
            {tasks.length === 0 ? (
              <p className="mut" style={{ margin: 0 }}>{u('nextNone')}</p>
            ) : (
              <ol className="nextlist">
                {tasks.slice(0, 6).map((x, i) => (
                  <li key={x.key}>
                    <Link href={x.href}>
                      <span className="nextlist-n" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span>{x.text}</span>
                      <Icon name="forward" size={16} />
                    </Link>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section aria-labelledby="opp-h" className="acard">
            <div className="sechead">
              <h2 id="opp-h">{u('oppTitle')}</h2>
              <Link href="/business-help">{t('apphome.seeAll')}</Link>
            </div>
            {opportunities.length === 0 ? (
              <>
                <p className="mut" style={{ margin: 0 }}>{answeredHelp ? u('oppNone') : u('oppAnswer')}</p>
                {!answeredHelp && perms.has('assist:manage') ? (
                  <Link href="/business-help/find" className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start' }}>
                    {u('step.assistance.action')}
                  </Link>
                ) : null}
              </>
            ) : (
              <ul className="biz-rows">
                {opportunities.map((o) => (
                  <li key={o.key}>
                    <Link href={o.href}>{o.title}</Link>
                    {o.meta ? <span className="biz-row-meta mut">{o.meta}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="mine-h" className="acard">
            <h2 id="mine-h" className="biz-h2">{u('shortcutsTitle')}</h2>
            <ul className="biz-shortcuts">
              <li><Link href={`${base}/360`}>{t('deals.nav.businessDetails')}</Link></li>
              <li><Link href={`${base}/listing`}>{u('shortEdit')}</Link></li>
              <li><Link href={`${base}/products`}>{t('ws.menu.products')}</Link></li>
              <li><Link href={`${base}/requests`}>{t('deals.nav.findCustomers')}</Link></li>
              <li><Link href="/deals">{t('deals.nav.myDeals')}</Link></li>
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}
