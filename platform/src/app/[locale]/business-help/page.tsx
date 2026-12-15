import { getFormatter, getTranslations } from 'next-intl/server';
import ProgrammeCard from '@/components/gov/ProgrammeCard';
import SignInGate from '@/components/gov/SignInGate';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';
import TabsNav from '@/components/shared/TabsNav';
import Icon, { type IconName } from '@/components/ui/Icon';
import { Link } from '@/i18n/navigation';
import { matchProgramme, type AssistanceProfile, type MatchResult } from '@/lib/gov-matching';
import { FUNDING_PURPOSES, OPPORTUNITY_TYPES, rankRelevant, relevance, toProgramme, type Relevance } from '@/lib/gov-relevance';
import { daysUntil, PUBLIC_STATUSES, publicStatus } from '@/lib/gov-status';
import { eligibleAssistOrgs, INDUSTRIES } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import { getMatchProfile, listGovProgrammes, listMyGovSaved, type GovProgrammeRow } from '@/server/services/gov';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.opps.title');
}

const TABS = ['all', 'recommended', 'saved'] as const;
type Tab = (typeof TABS)[number];
const TYPES = ['financing', 'grant', 'subsidy', 'training', 'other'] as const;

/** The business needs offered as one-tap filters. Each one filters on what the provider published, nothing else. */
const has = (p: GovProgrammeRow, ...purposes: string[]) => (p.attrs?.funding_purposes ?? []).some((x) => purposes.includes(x));
const kindIs = (p: GovProgrammeRow, ...kinds: string[]) => kinds.includes(p.attrs?.opportunity_type ?? '');
const NEEDS = {
  equipment: { icon: 'box', test: (p: GovProgrammeRow) => has(p, 'equipment', 'machinery') },
  grants: { icon: 'money', test: (p: GovProgrammeRow) => p.funding_type === 'grant' || p.funding_type === 'subsidy' },
  financing: { icon: 'trend', test: (p: GovProgrammeRow) => p.funding_type === 'financing' },
  working_capital: { icon: 'layers', test: (p: GovProgrammeRow) => has(p, 'working_capital') },
  expansion: { icon: 'grid', test: (p: GovProgrammeRow) => has(p, 'expansion') },
  renovation: { icon: 'home', test: (p: GovProgrammeRow) => has(p, 'renovation') },
  digitalisation: { icon: 'globe', test: (p: GovProgrammeRow) => has(p, 'digitalisation', 'ai_adoption') || kindIs(p, 'digitalisation', 'ai_adoption') },
  training: { icon: 'users', test: (p: GovProgrammeRow) => p.funding_type === 'training' || has(p, 'training') || kindIs(p, 'training', 'seminar') },
  export: { icon: 'flag', test: (p: GovProgrammeRow) => has(p, 'export') || kindIs(p, 'export') },
} satisfies Record<string, { icon: IconName; test: (p: GovProgrammeRow) => boolean }>;
type Need = keyof typeof NEEDS;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Programmes & Opportunities. A signed-out visitor gets an introduction and the way to register; no programme data is read.
 * Signed in, everything shown is a published programme. The page opens on the programmes themselves (search, type
 * and tabs); matching is a separate, optional step, and a recommendation appears only for a business that answered the questions
 * (the matcher explains each one). Saving is a personal bookmark.
 */
export default async function BusinessHelpHome({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as Tab) : 'all';
  const type = (TYPES as readonly string[]).includes(String(sp.type)) ? String(sp.type) : '';
  const q = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const param = (k: string, allowed?: readonly string[]) => {
    const v = typeof sp[k] === 'string' ? (sp[k] as string).slice(0, 120) : '';
    return !allowed || allowed.includes(v) ? v : '';
  };
  const f = {
    kind: param('kind', OPPORTUNITY_TYPES), purpose: param('purpose', FUNDING_PURPOSES), industry: param('industry', INDUSTRIES),
    state: param('state'), status: param('status', PUBLIC_STATUSES), provider: param('provider'),
  };
  const need = (typeof sp.need === 'string' && sp.need in NEEDS ? sp.need : '') as Need | '';
  const t = await getTranslations({ locale, namespace: 'gov' });
  const fmt = await getFormatter({ locale });
  const { supabase, user } = await getOptionalUser();

  if (!user) {
    const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : []))).toString();
    return (
      <>
        <PageHeader title={t('opps.title')} sub={t('gate.intro')} />
        <SignInGate locale={locale} next={`/${locale}/business-help${query ? `?${query}` : ''}`} />
        <p>
          <Link href="/news">{t('opps.newsAll')}</Link>
        </p>
      </>
    );
  }

  const memberships = supabase ? await listMyMemberships(supabase, user.id) : [];
  const orgs = eligibleAssistOrgs(memberships);
  const wanted = typeof sp.org === 'string' && UUID.test(sp.org) ? sp.org : null;
  const org = (wanted ? orgs.find((m) => m.org.id === wanted) : null) ?? orgs[0] ?? null;

  const [listRes, profileRes, savedRes] = await Promise.all([
    supabase ? listGovProgrammes(supabase, { limit: 100 }) : null,
    supabase && org ? getMatchProfile(supabase, org.org.id) : null,
    supabase ? listMyGovSaved(supabase) : null,
  ]);
  const all: GovProgrammeRow[] = listRes?.ok ? listRes.data : [];
  const profile = profileRes?.ok ? profileRes.data : null;
  const answered = Boolean(profile && profile.version >= 1);
  const savedIds = new Set(savedRes?.ok ? savedRes.data.map((s) => s.programme_id) : []);

  const stateOf = (p: GovProgrammeRow) => publicStatus({ publication_state: 'published', verification_status: p.verification_status, application_status: p.application_status, closes_on: p.closes_on, is_stale: p.is_stale });
  const entries = all.map((p) => {
    const programme = toProgramme(p);
    const match: MatchResult | null = answered && profile ? matchProgramme(programme, profile as AssistanceProfile) : null;
    const rel: Relevance | null = match && profile ? relevance(programme, profile as AssistanceProfile, match) : null;
    return { p, match, rel };
  });
  // Recommended: what answers the business's stated needs first, then clearly labelled alternatives.
  const recommended = rankRelevant(
    entries.flatMap((e) => (e.match && e.rel && e.rel.group !== 'none' && stateOf(e.p) !== 'closed' ? [{ ...e, match: e.match, relevance: e.rel, programme: toProgramme(e.p) }] : [])),
  );
  const deadlines = entries
    .filter(({ p }) => daysUntil(p.closes_on) !== null && ['open', 'closing_soon', 'upcoming'].includes(stateOf(p)))
    .sort((a, b) => (daysUntil(a.p.closes_on) ?? 0) - (daysUntil(b.p.closes_on) ?? 0))
    .slice(0, 5);
  // Why the list of matches can be empty: programmes whose check has lapsed cannot be compared with anyone's answers.
  const notRechecked = entries.filter((e) => e.match?.label === 'unconfirmed_programme').length;
  const saved = entries.filter(({ p }) => savedIds.has(p.id));
  const byTab = { all: entries, recommended, saved };
  const needle = q.toLowerCase();
  const shown = byTab[tab].filter(
    ({ p }) =>
      (!need || NEEDS[need].test(p)) &&
      (!type || p.funding_type === type) &&
      (!needle || `${p.name} ${p.agency_name}`.toLowerCase().includes(needle)) &&
      (!f.kind || p.attrs?.opportunity_type === f.kind) &&
      (!f.purpose || (p.attrs?.funding_purposes ?? []).includes(f.purpose)) &&
      // A programme with no industry or state limit stays visible under every industry or state.
      (!f.industry || p.sectors.length === 0 || p.sectors.includes(f.industry)) &&
      (!f.state || p.states.length === 0 || p.states.includes(f.state)) &&
      (!f.status || stateOf(p) === f.status) &&
      (!f.provider || p.agency_name === f.provider),
  );
  const mine = new Set(recommended.filter((r) => r.relevance.group === 'matches').map((r) => r.p.id));
  const groups =
    tab === 'recommended' && answered
      ? [
          { key: 'matches', title: t('biz.matchesTitle'), items: shown.filter((e) => mine.has(e.p.id)), empty: t('biz.noMatches') },
          { key: 'alternative', title: t('biz.altTitle'), items: shown.filter((e) => !mine.has(e.p.id)), empty: null },
        ]
      : [{ key: 'all', title: null, items: shown, empty: null }];
  const needsUnset = answered && !(profile?.interests?.length);

  const tabLabel: Record<Tab, string> = { all: t('opps.tabAll'), recommended: t('opps.tabRec'), saved: t('opps.tabSaved') };
  const date = (d: string) => fmt.dateTime(new Date(d), { dateStyle: 'medium', timeZone: 'UTC' });
  const keep = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (type) p.set('type', type);
    if (q) p.set('q', q);
    if (need) p.set('need', need);
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `?${s}` : '';
  };
  const filtered = Boolean(need || type || q || tab !== 'all' || Object.values(f).some(Boolean));
  const needHref = (k: Need) => {
    const p = new URLSearchParams(keep(tab === 'all' ? {} : { tab }).slice(1));
    if (need === k) p.delete('need');
    else p.set('need', k);
    const s = p.toString();
    return `/business-help${s ? `?${s}` : ''}`;
  };
  const filterCount = Object.values(f).filter(Boolean).length;
  const matchHref = org ? `/business-help/find?org=${org.org.id}` : '/orgs';

  return (
    <>
      <PageHeader
        eyebrow={
          <nav aria-label="Breadcrumb" className="crumbs" style={{ margin: 0 }}>
            <Link href="/">{t('opps.crumbHome')}</Link>
            <span aria-hidden="true"> / </span>
            <span aria-current="page">{t('opps.title')}</span>
          </nav>
        }
        title={t('opps.title')}
        sub={t('opps.sub')}
      />

      <p><Link href="/business-help/opportunities" locale={locale} className="btn btn-secondary">
        {locale === 'ms' ? 'Perdagangan, tender & sumber' : locale === 'ta' ? 'வர்த்தகம், ஒப்பந்தங்கள் & வளங்கள்' : 'Trade, tenders & resources'}
      </Link></p>

      <section className="ga-hero" aria-labelledby="opps-match">
        <div>
          <h2 id="opps-match">{t(answered ? 'opps.heroReadyTitle' : 'opps.heroTitle')}</h2>
          <p>{answered ? (needsUnset ? t('biz.needsUnset') : t('biz.basedOn', { needs: (profile?.interests ?? []).map((i) => t(`biz.interest.${i}`)).join(', ') })) : t('opps.heroText')}</p>
        </div>
        <div className="ga-hero-actions">
          {answered ? (
            <>
              <Link href="/business-help?tab=recommended" className="btn btn-gold">
                {t('opps.heroSee', { n: recommended.length })}
              </Link>
              <Link href={matchHref} className="btn ga-hero-alt">
                {t('opps.updateInterests')}
              </Link>
            </>
          ) : (
            <Link href={matchHref} className="btn btn-gold">
              {t('opps.matchCta')}
            </Link>
          )}
        </div>
      </section>

      <nav aria-label={t('opps.needsTitle')} className="ga-needs">
        {(Object.keys(NEEDS) as Need[]).map((k) => (
          <Link key={k} href={needHref(k)} className="ga-need" aria-current={need === k ? 'true' : undefined} data-need={k}>
            <Icon name={NEEDS[k].icon} size={22} />
            <span>{t(`opps.need.${k}`)}</span>
          </Link>
        ))}
      </nav>

      <TabsNav
        label={t('opps.filters')}
        items={TABS.map((k) => ({
          href: `/business-help${keep(k === 'all' ? {} : { tab: k })}`,
          label: tabLabel[k],
          count: k === 'all' ? undefined : byTab[k].length,
          active: tab === k,
        }))}
      />

      <form method="get" role="search" className="toolbar-x ga-search">
        {tab !== 'all' ? <input type="hidden" name="tab" value={tab} /> : null}
        {need ? <input type="hidden" name="need" value={need} /> : null}
        {org && sp.org ? <input type="hidden" name="org" value={org.org.id} /> : null}
        <div className="search-x">
          <Icon name="search" size={18} />
          <label className="sr" htmlFor="gh-q">
            {t('opps.search')}
          </label>
          <input id="gh-q" name="q" type="search" maxLength={80} defaultValue={q} placeholder={t('opps.search')} />
        </div>
        <label className="sr" htmlFor="gh-type">
          {t('opps.typeLabel')}
        </label>
        <select id="gh-type" name="type" defaultValue={type} className="select-x">
          <option value="">{t('opps.typeAll')}</option>
          {TYPES.map((k) => (
            <option key={k} value={k}>
              {t(`type.${k}`)}
            </option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary btn-sm">
          {t('opps.searchBtn')}
        </button>
        {filtered ? (
          <Link href="/business-help" className="btn btn-ghost btn-sm">
            {t('opps.clear')}
          </Link>
        ) : null}
        <details className="opps-more" open={filterCount > 0}>
          <summary>
            {t('biz.moreFilters')}
            {filterCount ? ` (${filterCount})` : ''}
          </summary>
          <div className="toolbar-x">
            {(
              [
                ['kind', t('biz.fKind'), OPPORTUNITY_TYPES.map((k) => [k, t(`biz.kind.${k}`)])],
                ['purpose', t('biz.fPurpose'), FUNDING_PURPOSES.map((k) => [k, t(`biz.interest.${k}`)])],
                ['industry', t('biz.fIndustry'), INDUSTRIES.map((k) => [k, t(`biz.industry.${k}`)])],
                ['state', t('biz.fState'), [...new Set(all.flatMap((p) => p.states))].sort().map((k) => [k, k])],
                ['status', t('biz.fStatus'), PUBLIC_STATUSES.map((k) => [k, t(`pstatus.${k}`)])],
                ['provider', t('biz.fProvider'), [...new Set(all.map((p) => p.agency_name))].sort().map((k) => [k, k])],
              ] as [keyof typeof f, string, string[][]][]
            ).map(([name, label, options]) => (
              <div key={name}>
                <label className="sr" htmlFor={`gh-${name}`}>
                  {label}
                </label>
                <select id={`gh-${name}`} name={name} defaultValue={f[name]} className="select-x">
                  <option value="">{label}</option>
                  {options.map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        </details>
      </form>

      <div className="ga-stack">
        <div style={{ minWidth: 0 }}>
          {tab === 'recommended' && !answered ? (
            <p className="banner" role="note">
              {t(org ? 'opps.needProfile' : 'opps.trackNeedsBusiness')} <Link href={org ? `/business-help/find?org=${org.org.id}` : '/orgs'}>{t('opps.answer')}</Link>
            </p>
          ) : null}
          {tab === 'recommended' && notRechecked > 0 ? (
            <p className="banner" role="note" data-testid="not-rechecked">
              {t('opps.notRechecked', { n: notRechecked })}
            </p>
          ) : null}
          {shown.length === 0 && !(tab === 'recommended' && answered) ? (
            <EmptyState icon="money" title={filtered ? t('opps.noMatch') : t('opps.emptyTab')} text={filtered ? t('opps.noMatchBody') : t('opps.sub')} action={filtered ? { href: '/business-help', label: t('opps.clear') } : undefined} />
          ) : (
            <>
              <p className="mut" role="status" style={{ margin: '0 0 12px', fontSize: '0.875rem' }}>
                {t('opps.results', { n: shown.length })}
              </p>
              {tab === 'recommended' && answered && groups.some((g) => g.key === 'matches' && g.items.length > 0 && !g.items.some((e) => e.p.application_status === 'open')) ? (
                <p className="banner" role="note" data-testid="none-open">
                  {t('biz.noneOpen')}
                </p>
              ) : null}
              {groups.map((g) =>
                g.items.length === 0 && !g.empty ? null : (
                  <section key={g.key} data-group={g.key} aria-label={g.title ?? undefined}>
                    {g.title ? <h2 style={{ fontSize: '1.0625rem' }}>{g.title}</h2> : null}
                    {g.key === 'alternative' ? <p className="muted">{t('biz.altNote')}</p> : null}
                    {g.items.length === 0 ? (
                      <p className="banner" role="note">
                        {g.empty}
                      </p>
                    ) : (
                      <ul className="xgrid xgrid-3" style={{ listStyle: 'none', padding: 0, margin: '0 0 24px' }}>
                        {g.items.map(({ p, match, rel }) => (
                          <ProgrammeCard key={p.id} p={p} locale={locale} match={match} reasons={tab === 'recommended' ? rel?.reasons : undefined} orgId={org?.org.id ?? null} signedIn saved={savedIds.has(p.id)} />
                        ))}
                      </ul>
                    )}
                  </section>
                ),
              )}
            </>
          )}
        </div>

        <aside className="ga-aside" aria-label={t('opps.deadlines')}>
          <section className="acard" aria-labelledby="opps-dates">
            <h2 id="opps-dates" style={{ margin: 0, fontSize: '1.0625rem' }}>
              {t('opps.deadlines')}
            </h2>
            {deadlines.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>
                {t('opps.deadlinesNone')}
              </p>
            ) : (
              <ul className="ga-dates">
                {deadlines.map(({ p }) => (
                  <li key={p.id}>
                    <strong>{date(p.closes_on!)}</strong>
                    <Link href={`/business-help/${p.slug}`}>{p.name}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <details className="acard">
            <summary>
              <h2 id="opps-how" style={{ display: 'inline', fontSize: '1.0625rem' }}>
                {t('opps.howTitle')}
              </h2>
            </summary>
            <ol className="opps-how">
              {(['how1', 'how2', 'how3', 'how4'] as const).map((k) => (
                <li key={k}>{t(`opps.${k}`)}</li>
              ))}
            </ol>
          </details>
          <p style={{ margin: 0 }}>
            <Link href="/news">{t('opps.newsAll')}</Link>
          </p>
        </aside>
      </div>
    </>
  );
}
