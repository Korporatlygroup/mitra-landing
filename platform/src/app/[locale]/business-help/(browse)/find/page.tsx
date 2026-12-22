import { getTranslations } from 'next-intl/server';
import FindWizard from '@/components/gov/FindWizard';
import EligibilityStatusGuide from '@/components/reg/EligibilityStatusGuide';
import MatchBreakdown from '@/components/gov/MatchBreakdown';
import OpportunityItem from '@/components/gov/OpportunityItem';
import SearchFilterToolbar, { FilterSelect } from '@/components/shared/SearchFilterToolbar';
import { Link } from '@/i18n/navigation';
import { matchProgramme, rankMatches, type AssistanceProfile } from '@/lib/gov-matching';
import { fromProgramme } from '@/lib/gov-opportunities';
import { relevance, toProgramme } from '@/lib/gov-relevance';
import { CATEGORIES } from '@/lib/gov-status';
import { eligibleAssistOrgs, GOV_NEEDS, NEED_TO_FUNDING, parseNeed } from '@/lib/gov-ui';
import { pageTitle } from '@/lib/metadata';
import { getMatchProfile, listAllGovProgrammes, listMyGovSaved } from '@/server/services/gov';
import { listMyMemberships } from '@/server/services/orgs';
import { requireSession } from '@/server/session';
import EmptyState from '@/components/shared/EmptyState';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'gov.find.title');
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Guided finder, for signed-in people. Step 1 need, step 2 a little about the business (business members only; stored
 * privately), step 3 the programmes, compared against what each agency published. Answering is optional.
 */
export default async function FindPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  const one = (k: string) => (typeof sp[k] === 'string' ? (sp[k] as string) : undefined);
  const need = parseNeed(one('need'));
  const category = (CATEGORIES as readonly string[]).includes(one('category') ?? '') ? (one('category') as string) : null;
  const q = (one('q') ?? '').trim().slice(0, 80);
  const t = await getTranslations({ locale, namespace: 'gov' });
  const query = new URLSearchParams(Object.entries(sp).flatMap(([k, v]) => (typeof v === 'string' ? [[k, v]] : []))).toString();
  const { supabase, user } = await requireSession({ locale, path: `/business-help/find${query ? `?${query}` : ''}`, requireMfaIfNeeded: false });

  const memberships = await listMyMemberships(supabase, user.id);
  const orgs = eligibleAssistOrgs(memberships);
  const wanted = one('org');
  const org = (wanted && uuid.test(wanted) ? orgs.find((m) => m.org.id === wanted) : null) ?? orgs[0] ?? null;

  const profileRes = org ? await getMatchProfile(supabase, org.org.id) : null;
  const profile = profileRes?.ok ? profileRes.data : null;
  const savedRes = await listMyGovSaved(supabase);
  const savedIds = new Set(savedRes.ok ? savedRes.data.map((s) => s.programme_id) : []);

  const listRes = await listAllGovProgrammes(supabase, { category, q });
  const all = listRes.ok ? listRes.data : [];
  const types = need ? NEED_TO_FUNDING[need] : null;
  const rows = types ? all.filter((p) => p.funding_type && types.includes(p.funding_type)) : all;
  const prof: AssistanceProfile = profile ?? {};
  const asked = { ...prof, needs: need ? [need] : prof.needs };
  const answered = Boolean(profile && profile.version >= 1);
  const all_ranked = rankMatches(
    rows.map((p) => {
      const programme = toProgramme(p);
      const match = matchProgramme(programme, asked);
      return { p, programme, match, rel: answered ? relevance(programme, asked, match) : null };
    }),
  );
  // Once the business has answered, what speaks to its stated needs comes first; the matcher's own order is kept inside each group.
  const ORDER = { matches: 0, alternative: 1, none: 2 };
  const ranked = [...all_ranked].sort((a, b) => ORDER[a.rel?.group ?? 'none'] - ORDER[b.rel?.group ?? 'none']);

  const filterCount = [need, category].filter(Boolean).length;

  return (
    <>
      <PageHeader
        breadcrumbs={{ label: t('hub.breadcrumb'), items: [{ label: t('hub.crumbHome'), href: '/' }, { label: t('hub.crumb'), href: '/business-help' }, { label: t('hub.w.title') }] }}
        title={t('find.title')}
        sub={t('hub.w.sub')}
      />
      {one('saved') ? (
        <p role="status" className="message message-ok">
          {t('find.saved')}
        </p>
      ) : null}

      {!org ? (
        <p>
          <Link href="/orgs" locale={locale} className="btn btn-primary btn-sm">
            {t('find.noOrg')}
          </Link>
        </p>
      ) : (
        <details className="wiz-card" open={!profile || profile.version === 0}>
          <summary id="gov-profile-h">{t(answered ? 'hub.w.edit' : 'hub.w.yourAnswers')}</summary>
          {orgs.length > 1 ? (
            <p className="fchip-row">
              {orgs.map((m) => (
                <Link key={m.org.id} href={`/business-help/find?org=${m.org.id}${need ? `&need=${need}` : ''}`} locale={locale} className="fchip" aria-current={m.org.id === org.org.id ? 'page' : undefined}>
                  {m.org.name}
                </Link>
              ))}
            </p>
          ) : null}
          <FindWizard key={`${org.org.id}:${profile?.version ?? 0}`} locale={locale} orgId={org.org.id} profile={profile} need={need} />
        </details>
      )}

      <section aria-labelledby="gov-results-h" style={{ minWidth: 0 }}>
        <div className="sechead">
          <h2 id="gov-results-h">{t('hub.w.results')}</h2>
          <span className="mut" role="status" style={{ fontSize: '0.875rem' }}>
            {t('hub.w.count', { n: ranked.length })}
          </span>
        </div>
        <p className="muted">{t('hub.w.disclaimer')}</p>
        <EligibilityStatusGuide locale={locale} />
        <SearchFilterToolbar
          action={`/${locale}/business-help/find`}
          hidden={{ org: org?.org.id ?? '' }}
          search={{ name: 'q', id: 'gov-q', value: q, label: t('find.searchLabel'), placeholder: t('find.searchPlaceholder'), submit: t('find.searchButton') }}
          filterLabels={{ label: t('hub.filters'), apply: t('hub.apply'), clear: t('hub.clearAll'), close: t('hub.close'), count: filterCount, clearHref: filterCount || q ? `/${locale}/business-help/find${org ? `?org=${org.org.id}` : ''}` : undefined }}
          filters={
            <>
              <FilterSelect id="gf-need" name="need" label={t('find.step1')} anyLabel={t('find.anyNeed')} value={need ?? ''} options={GOV_NEEDS.map((n) => ({ value: n, label: t(`need.${n}`) }))} />
              <FilterSelect id="gf-category" name="category" label={t('find.categoryLabel')} anyLabel={t('find.anyCategory')} value={category ?? ''} options={CATEGORIES.map((c) => ({ value: c, label: t(`category.${c}`) }))} />
            </>
          }
        />
        {ranked.length === 0 ? (
          <EmptyState icon="money" title={t('find.empty')} text={t('hub.w.none')} action={{ href: '/business-help', label: t('hub.w.browse') }} />
        ) : (
          <ul className="opplist">
            {ranked.map(({ p, match, rel }) => {
              const o = fromProgramme(p);
              return (
                <OpportunityItem key={p.id} o={o} locale={locale} layout="list" orgId={org?.org.id ?? null} saved={savedIds.has(p.id)} match={org ? match : null} reasons={org ? rel?.reasons : undefined}>
                  {org ? <MatchBreakdown match={match} locale={locale} href={`/business-help/${p.slug}?org=${org.org.id}`} name={p.name} /> : null}
                </OpportunityItem>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}
