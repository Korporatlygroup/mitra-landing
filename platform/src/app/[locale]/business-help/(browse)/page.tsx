import { Bookmark, Sparkles, Target } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import CategoryNav from '@/components/gov/CategoryNav';
import OpportunityItem from '@/components/gov/OpportunityItem';
import LatestOpportunities from '@/components/opportunities/LatestOpportunities';
import { MembershipGate } from '@/components/opportunities/parts';
import ActiveFilterChips, { type Chip } from '@/components/shared/ActiveFilterChips';
import EmptyState from '@/components/shared/EmptyState';
import ErrorState from '@/components/shared/ErrorState';
import { RecentList } from '@/components/gov/RecentlyViewed';
import PageHeader from '@/components/shared/PageHeader';
import Pagination from '@/components/shared/Pagination';
import SearchFilterToolbar, { FilterSelect } from '@/components/shared/SearchFilterToolbar';
import { Link } from '@/i18n/navigation';
import { matchProgramme, type AssistanceProfile, type MatchResult } from '@/lib/gov-matching';
import { CATEGORY_KEYS, FUNDING_BANDS, inCategory, matchesFilters, paginate, SORTS, sortOpportunities, type CategoryKey, type Filters, type Opportunity, type Sort } from '@/lib/gov-opportunities';
import { FUNDING_PURPOSES, OPPORTUNITY_TYPES, rankRelevant, relevance, toProgramme, type Relevance } from '@/lib/gov-relevance';
import { PUBLIC_STATUSES } from '@/lib/gov-status';
import { eligibleAssistOrgs, INDUSTRIES } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import { opportunityRelevance } from '@/lib/opportunity-relevance';
import { getMatchProfile, listMyGovSaved, type GovProgrammeRow } from '@/server/services/gov';
import { listOpportunities } from '@/server/services/opportunities';
import { listMyMemberships } from '@/server/services/orgs';
import { getOptionalUser } from '@/server/session';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.opps.title');
}

/** The business needs offered as a filter. Each one filters on what the provider published, nothing else. */
const has = (p: GovProgrammeRow, ...purposes: string[]) => (p.attrs?.funding_purposes ?? []).some((x) => purposes.includes(x));
const kindIs = (p: GovProgrammeRow, ...kinds: string[]) => kinds.includes(p.attrs?.opportunity_type ?? '');
const NEEDS = {
  equipment: (p: GovProgrammeRow) => has(p, 'equipment', 'machinery'),
  grants: (p: GovProgrammeRow) => p.funding_type === 'grant' || p.funding_type === 'subsidy',
  financing: (p: GovProgrammeRow) => p.funding_type === 'financing',
  working_capital: (p: GovProgrammeRow) => has(p, 'working_capital'),
  expansion: (p: GovProgrammeRow) => has(p, 'expansion'),
  renovation: (p: GovProgrammeRow) => has(p, 'renovation'),
  digitalisation: (p: GovProgrammeRow) => has(p, 'digitalisation', 'ai_adoption') || kindIs(p, 'digitalisation', 'ai_adoption'),
  training: (p: GovProgrammeRow) => p.funding_type === 'training' || has(p, 'training') || kindIs(p, 'training', 'seminar'),
  export: (p: GovProgrammeRow) => has(p, 'export') || kindIs(p, 'export'),
} satisfies Record<string, (p: GovProgrammeRow) => boolean>;
type Need = keyof typeof NEEDS;
const FUNDING_TYPES = ['financing', 'grant', 'subsidy', 'training', 'other'] as const;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PARAMS = ['cat', 'q', 'need', 'type', 'kind', 'purpose', 'industry', 'state', 'country', 'status', 'provider', 'within', 'funding', 'sort', 'view', 'tab', 'org'] as const;

/**
 * The opportunity marketplace. A signed-out visitor gets an introduction and the way to register; no opportunity data is read.
 * Signed in, results show at once: categories, search, compact filters, sorting and pages over what is published. Matching is a
 * separate, optional step, and a recommendation appears only for a business that answered the questions. Saving is a bookmark.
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
  const one = (k: string, allowed?: readonly string[]) => {
    const v = typeof sp[k] === 'string' ? (sp[k] as string).trim().slice(0, 120) : '';
    return !allowed || allowed.includes(v) ? v : '';
  };
  const t = await getTranslations({ locale, namespace: 'gov' });
  const { supabase, user } = await getOptionalUser();
  const crumbs = { label: t('hub.breadcrumb'), items: [{ label: t('hub.crumbHome'), href: '/' }, { label: t('hub.crumb') }] };

  if (!user || !supabase) {
    const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : []))).toString();
    return (
      <>
        <PageHeader breadcrumbs={crumbs} title={t('opps.title')} sub={t('gate.intro')} />
        <LatestOpportunities locale={locale} />
        <MembershipGate locale={locale} next={`/${locale}/business-help${query ? `?${query}` : ''}`} />
        <p>
          <Link href="/news">{t('opps.newsAll')}</Link>
        </p>
      </>
    );
  }

  const state: Record<(typeof PARAMS)[number], string> = {
    cat: one('cat', CATEGORY_KEYS),
    q: one('q').slice(0, 80),
    need: one('need', Object.keys(NEEDS)),
    type: one('type', FUNDING_TYPES),
    kind: one('kind', OPPORTUNITY_TYPES),
    purpose: one('purpose', FUNDING_PURPOSES),
    industry: one('industry', INDUSTRIES),
    state: one('state'),
    country: /^[A-Z]{2}$/.test(one('country')) ? one('country') : '',
    status: one('status', PUBLIC_STATUSES),
    provider: one('provider'),
    within: one('within', ['30', '90']),
    funding: one('funding', FUNDING_BANDS),
    sort: one('sort', SORTS),
    view: one('view', ['grid', 'list']),
    tab: one('tab', ['recommended', 'saved']),
    org: UUID.test(one('org')) ? one('org') : '',
  };
  const category = (state.cat || 'all') as CategoryKey;
  const sort = (state.sort || 'closing') as Sort;
  const view = state.view === 'list' ? 'list' : 'grid';

  const memberships = await listMyMemberships(supabase, user.id);
  const orgs = eligibleAssistOrgs(memberships);
  const org = (state.org ? orgs.find((m) => m.org.id === state.org) : null) ?? orgs[0] ?? null;

  const [data, profileRes, savedRes] = await Promise.all([listOpportunities(supabase), org ? getMatchProfile(supabase, org.org.id) : null, listMyGovSaved(supabase)]);
  const profile = profileRes?.ok ? profileRes.data : null;
  const answered = Boolean(profile && profile.version >= 1);
  const savedIds = new Set(savedRes.ok ? savedRes.data.map((s) => s.programme_id) : []);

  // Matching runs only for a business that answered; the rules live in lib/gov-matching and lib/gov-relevance.
  const entries = data.items.map((o) => {
    const programme = o.programme ? toProgramme(o.programme) : null;
    const match: MatchResult | null = programme && answered && profile ? matchProgramme(programme, profile as AssistanceProfile) : null;
    const rel: Relevance | null = match && programme && profile ? relevance(programme, profile as AssistanceProfile, match) : null;
    const row = o.programme ? null : data.reviewed.find((r) => `${r.kind}:${r.external_id}` === o.key);
    const relevant = Boolean(row && profile && answered && opportunityRelevance(row, profile).score > 0);
    return { ...o, match, rel, programmeForRank: programme, relevant };
  });
  type Entry = (typeof entries)[number];
  const recommendedProgrammes = rankRelevant(
    entries.flatMap((e) => (e.match && e.rel && e.programmeForRank && e.rel.group !== 'none' && e.status !== 'closed' ? [{ entry: e, match: e.match, relevance: e.rel, programme: e.programmeForRank }] : [])),
  ).map((r) => r.entry);
  const recommended: Entry[] = [...recommendedProgrammes, ...entries.filter((e) => e.relevant)];
  const saved = entries.filter((e) => e.programme && savedIds.has(e.programme.id));
  const pool = state.tab === 'recommended' ? recommended : state.tab === 'saved' ? saved : entries;

  const filters: Filters = { q: state.q, industry: state.industry, state: state.state, country: state.country, status: state.status, provider: state.provider, within: Number(state.within) || undefined, funding: state.funding };
  const needFn = state.need ? NEEDS[state.need as Need] : null;
  const filtered = pool.filter(
    (e) =>
      matchesFilters(e, filters) &&
      (!needFn || Boolean(e.programme && needFn(e.programme))) &&
      (!state.type || e.programme?.funding_type === state.type) &&
      (!state.kind || e.programme?.attrs?.opportunity_type === state.kind) &&
      (!state.purpose || Boolean(e.programme?.attrs?.funding_purposes?.includes(state.purpose))),
  );
  const inCat = filtered.filter((e) => inCategory(e, category));
  // The recommended view keeps the relevance order unless the visitor picks a sort.
  const ordered = state.tab === 'recommended' && !state.sort ? inCat : sortOpportunities(inCat, sort);

  const href = (over: Partial<Record<(typeof PARAMS)[number] | 'page', string>>) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...state, ...over })) if (v) qs.set(k, v);
    const s = qs.toString();
    return `/business-help${s ? `?${s}` : ''}`;
  };

  const countries = [...new Set(entries.map((e) => e.country).filter((c): c is string => Boolean(c)))].sort();
  const regionName = (c: string) => new Intl.DisplayNames([locale], { type: 'region' }).of(c) ?? c;
  const states = [...new Set(entries.flatMap((e) => (e.programme ? e.states : e.area ? [e.area] : [])))].sort();
  const providers = [...new Set(entries.map((e) => e.provider).filter((p): p is string => Boolean(p)))].sort();
  const hasFunding = entries.some((e) => e.amountMax !== null);

  const chipLabel: Partial<Record<(typeof PARAMS)[number], (v: string) => string>> = {
    q: (v) => `“${v}”`,
    need: (v) => t(`opps.need.${v}`),
    type: (v) => t(`type.${v}`),
    kind: (v) => t(`biz.kind.${v}`),
    purpose: (v) => t(`biz.interest.${v}`),
    industry: (v) => t(`biz.industry.${v}`),
    state: (v) => v,
    country: regionName,
    status: (v) => t(`pstatus.${v}`),
    provider: (v) => v,
    within: (v) => t(v === '30' ? 'hub.f.within30' : 'hub.f.within90'),
    funding: (v) => t(`hub.f.${v}`),
  };
  const chips: Chip[] = Object.entries(chipLabel).flatMap(([k, fn]) => {
    const v = state[k as (typeof PARAMS)[number]];
    return v ? [{ key: k, label: fn(v), href: href({ [k]: '' }) }] : [];
  });
  const clearHref = href({ q: '', need: '', type: '', kind: '', purpose: '', industry: '', state: '', country: '', status: '', provider: '', within: '', funding: '' });
  const filterCount = chips.filter((c) => c.key !== 'q').length;

  const matchHref = org ? `/business-help/find?org=${org.org.id}` : '/business-help/find';
  const paged = paginate(ordered, Number(one('page')) || 1);
  const groups: { key: string; title: string | null; note?: string; items: Entry[]; empty?: string }[] =
    state.tab === 'recommended' && answered
      ? (() => {
          const matches = new Set(recommendedProgrammes.filter((e) => e.rel?.group === 'matches').map((e) => e.key));
          return [
            { key: 'matches', title: t('biz.matchesTitle'), items: inCat.filter((e) => matches.has(e.key)), empty: t('biz.noMatches') },
            { key: 'alternative', title: t('biz.altTitle'), note: t('biz.altNote'), items: inCat.filter((e) => e.programme && !matches.has(e.key)) },
            { key: 'relevant', title: t('hub.relevantGroup'), items: inCat.filter((e) => !e.programme) },
          ];
        })()
      : [{ key: 'all', title: null, items: paged.items }];
  // Why the list of matches can be empty: programmes whose check has lapsed cannot be compared with anyone's answers.
  const notRechecked = entries.filter((e) => e.match?.label === 'unconfirmed_programme').length;
  const noneOpen = state.tab === 'recommended' && answered && groups[0]!.items.length > 0 && !groups[0]!.items.some((e) => e.programme?.application_status === 'open');

  const card = (e: Entry) => (
    <OpportunityItem
      key={e.key}
      o={e as Opportunity}
      locale={locale}
      layout={view}
      saved={Boolean(e.programme && savedIds.has(e.programme.id))}
      match={e.match}
      reasons={state.tab === 'recommended' ? e.rel?.reasons : undefined}
      relevant={state.tab === 'recommended' && e.relevant}
      orgId={org?.org.id}
    />
  );
  const listClass = view === 'list' ? 'opplist' : 'oppgrid';

  return (
    <>
      <PageHeader
        breadcrumbs={crumbs}
        title={t('opps.title')}
        sub={t('hub.sub')}
        actions={
          <>
            <Link href={matchHref} className="btn btn-primary">
              <Target size={16} aria-hidden="true" />
              {t('hub.find')}
            </Link>
            <Link href={answered ? href({ tab: 'recommended' }) : matchHref} className="btn btn-secondary" data-testid="tab-recommended">
              <Sparkles size={16} aria-hidden="true" />
              {t('hub.recommended', { n: recommended.length })}
            </Link>
            <Link href="/business-help/saved" className="btn btn-secondary">
              <Bookmark size={16} aria-hidden="true" />
              {t('hub.saved', { n: saved.length })}
            </Link>
          </>
        }
      />

      <RecentList locale={locale} title={t('hub.recent')} />

      <LatestOpportunities locale={locale} />

      <CategoryNav
        label={t('hub.categories')}
        current={category}
        items={CATEGORY_KEYS.map((k) => ({ key: k, label: t(`hub.cat.${k}`), count: filtered.filter((e) => inCategory(e, k)).length, href: href({ cat: k === 'all' ? '' : k }) }))}
      />

      <SearchFilterToolbar
        action={`/${locale}/business-help`}
        hidden={{ cat: state.cat, tab: state.tab, view: state.view, org: state.org, type: state.type, purpose: state.purpose }}
        search={{ name: 'q', id: 'gh-q', value: state.q, label: t('hub.searchLabel'), placeholder: t('hub.searchPlaceholder'), submit: t('hub.searchButton') }}
        filterLabels={{ label: t('hub.filters'), apply: t('hub.apply'), clear: t('hub.clearAll'), close: t('hub.close'), count: filterCount, clearHref: filterCount ? `/${locale}${clearHref}` : undefined }}
        filters={
          <>
            <FilterSelect id="gh-need" name="need" label={t('hub.f.need')} anyLabel={t('hub.f.anyNeed')} value={state.need} options={(Object.keys(NEEDS) as Need[]).map((k) => ({ value: k, label: t(`opps.need.${k}`) }))} />
            <FilterSelect id="gh-industry" name="industry" label={t('hub.f.industry')} anyLabel={t('hub.f.anyIndustry')} value={state.industry} options={INDUSTRIES.map((k) => ({ value: k, label: t(`biz.industry.${k}`) }))} />
            {states.length ? <FilterSelect id="gh-state" name="state" label={t('hub.f.state')} anyLabel={t('hub.f.anyState')} value={state.state} options={states.map((k) => ({ value: k, label: k }))} /> : null}
            {countries.length ? <FilterSelect id="gh-country" name="country" label={t('hub.f.country')} anyLabel={t('hub.f.anyCountry')} value={state.country} options={countries.map((k) => ({ value: k, label: regionName(k) }))} /> : null}
            <FilterSelect id="gh-status" name="status" label={t('hub.f.status')} anyLabel={t('hub.f.anyStatus')} value={state.status} options={PUBLIC_STATUSES.map((k) => ({ value: k, label: t(`pstatus.${k}`) }))} />
            <FilterSelect id="gh-within" name="within" label={t('hub.f.within')} anyLabel={t('hub.f.anyWithin')} value={state.within} options={[{ value: '30', label: t('hub.f.within30') }, { value: '90', label: t('hub.f.within90') }]} />
            {hasFunding ? <FilterSelect id="gh-funding" name="funding" label={t('hub.f.funding')} anyLabel={t('hub.f.anyFunding')} value={state.funding} options={FUNDING_BANDS.map((k) => ({ value: k, label: t(`hub.f.${k}`) }))} /> : null}
            <FilterSelect id="gh-kind" name="kind" label={t('hub.f.kind')} anyLabel={t('hub.f.anyKind')} value={state.kind} options={OPPORTUNITY_TYPES.map((k) => ({ value: k, label: t(`biz.kind.${k}`) }))} />
            <FilterSelect id="gh-provider" name="provider" label={t('hub.f.provider')} anyLabel={t('hub.f.anyProvider')} value={state.provider} options={providers.map((k) => ({ value: k, label: k }))} />
          </>
        }
        sort={{ id: 'gh-sort', name: 'sort', label: t('hub.sortLabel'), value: sort, options: SORTS.map((k) => ({ value: k, label: t(`hub.sort.${k}`) })) }}
        view={{ value: view, label: t('hub.viewLabel'), grid: { href: href({ view: '' }), label: t('hub.grid') }, list: { href: href({ view: 'list' }), label: t('hub.list') } }}
      />

      <ActiveFilterChips chips={chips} label={t('hub.active')} removeLabel={(name) => t('hub.removeFilter', { name })} clear={{ href: clearHref, label: t('hub.clearAll') }} />

      {state.tab ? (
        <p className="banner" role="note">
          {t(state.tab === 'saved' ? 'hub.showingSaved' : 'hub.showingRecommended')} <Link href={href({ tab: '' })}>{t('hub.showAll')}</Link>
        </p>
      ) : null}
      {state.tab === 'recommended' && !answered ? (
        <p className="banner" role="note">
          {t(org ? 'opps.needProfile' : 'opps.trackNeedsBusiness')} <Link href={org ? matchHref : '/orgs'}>{t('opps.answer')}</Link>
        </p>
      ) : null}
      {state.tab === 'recommended' && notRechecked > 0 ? (
        <p className="banner" role="note" data-testid="not-rechecked">
          {t('opps.notRechecked', { n: notRechecked })}
        </p>
      ) : null}

      {data.failed ? <ErrorState title={t('hub.loadError')} text={t('hub.loadErrorText')} action={<Link href={href({})} className="btn btn-secondary btn-sm">{t('hub.retry')}</Link>} /> : null}

      <p className="opp-count" role="status">
        {t('hub.results', { n: inCat.length })}
      </p>
      {noneOpen ? (
        <p className="banner" role="note" data-testid="none-open">
          {t('biz.noneOpen')}
        </p>
      ) : null}

      {inCat.length === 0 && !(state.tab === 'recommended' && answered) ? (
        data.failed ? null : (
          <EmptyState icon="search" title={t('hub.emptyTitle')} text={chips.length || state.cat || state.tab ? t('hub.emptyText') : t('hub.emptyNone')} action={chips.length || state.cat || state.tab ? { href: '/business-help', label: t('hub.clearAll') } : undefined} />
        )
      ) : (
        groups.map((g) =>
          g.items.length === 0 && !g.empty ? null : (
            <section key={g.key} data-group={g.key} aria-label={g.title ?? t('opps.title')}>
              {g.title ? <h2 className="opp-group">{g.title}</h2> : null}
              {g.note ? <p className="muted">{g.note}</p> : null}
              {g.items.length === 0 ? (
                <p className="banner" role="note">
                  {g.empty}
                </p>
              ) : (
                <ul className={listClass}>{g.items.map(card)}</ul>
              )}
            </section>
          ),
        )
      )}
      {state.tab === 'recommended' && answered ? null : (
        <Pagination page={paged.page} pages={paged.pages} hrefFor={(n) => href({ page: n > 1 ? String(n) : '' })} label={t('hub.pagination')} prev={t('hub.prev')} next={t('hub.next')} pageLabel={(n) => t('hub.page', { n })} />
      )}
      <p>
        <Link href="/news">{t('opps.newsAll')}</Link>
      </p>
    </>
  );
}
