import { getTranslations } from 'next-intl/server';
import StatusChip from '@/components/StatusChip';
import { Link } from '@/i18n/navigation';
import { pageTitle } from '@/lib/metadata';
import { countryName, countryOptions } from '@/lib/countries';
import { MY_STATES } from '@/lib/my-states';
import { budgetText, categoryLabel, deliveryPlace, IN_STATES, REQUEST_CURRENCIES } from '@/lib/request-place';
import { requireBusinessContext } from '@/server/business-context';
import { BOARD_PAGE_SIZE, listBoardRequests } from '@/server/services/directory';
import { listCategories } from '@/server/services/verification';
import { catName } from '@/lib/category';
import FindCustomersTabs from '@/components/deals/FindCustomersTabs';
import PageHeader from '@/components/shared/PageHeader';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }) {
  return pageTitle((await params).locale, 'board.title');
}

const first = (v: string | string[] | undefined) => (typeof v === 'string' ? v : '');

export default async function RequestBoardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  const sp = await searchParams;
  const ctx = await requireBusinessContext(locale, id, '/requests/board');
  const t = await getTranslations({ locale });
  const base = `/orgs/${id}/business`;

  if (!ctx.perms.has('request:respond')) {
    return (
      <>
        <PageHeader title={t('board.title')} />
        <p className="message message-error" role="alert">
          {t('errors.forbidden')}
        </p>
      </>
    );
  }

  const categories = await listCategories(ctx.session.supabase);
  const category = categories.some((c) => c.slug === first(sp.category)) ? first(sp.category) : '';
  const countries = countryOptions(locale);
  const chosenCountry = countries.some((c) => c.code === first(sp.country)) ? first(sp.country) : '';
  const isMy = (MY_STATES as readonly string[]).includes(first(sp.state));
  const isIn = (IN_STATES as readonly string[]).includes(first(sp.state));
  // A state only applies to its own country; choosing an Indian state on its own means India.
  const state = (isMy && (!chosenCountry || chosenCountry === 'MY')) || (isIn && (!chosenCountry || chosenCountry === 'IN')) ? first(sp.state) : '';
  const country = chosenCountry || (state && isIn ? 'IN' : '');
  const currency = (REQUEST_CURRENCIES as readonly string[]).includes(first(sp.currency)) ? first(sp.currency) : '';
  const amount = (v: string) => (/^\d{1,12}(\.\d{1,2})?$/.test(v) ? v : '');
  const min = amount(first(sp.min));
  const max = amount(first(sp.max));
  const rawPage = Number(first(sp.page) || '1');
  const page = Number.isInteger(rawPage) && rawPage >= 1 && rawPage <= 500 ? rawPage : 1;
  const res = await listBoardRequests(ctx.session.supabase, id, {
    category, state, country, currency,
    amountMin: min ? Number(min) : undefined,
    amountMax: max ? Number(max) : undefined,
    offset: (page - 1) * BOARD_PAGE_SIZE,
  });
  const filtered = Boolean(category || state || country || currency || min || max);
  const query = (p: number) => {
    const q = new URLSearchParams();
    if (category) q.set('category', category);
    for (const [k, v] of Object.entries({ state, country, currency, min, max })) if (v) q.set(k, v);
    if (p > 1) q.set('page', String(p));
    const s = q.toString();
    return `${base}/requests/board${s ? `?${s}` : ''}`;
  };

  return (
    <>
      <p>
        <Link href={`${base}/requests`} locale={locale}>
          {t('inbox.title')}
        </Link>
      </p>
      <PageHeader title={t('board.title')} sub={t('board.intro')} />
      <FindCustomersTabs locale={locale} orgId={id} active="board" />

      <form method="get" className="card" aria-label={t('board.apply')}>
        <div className="field">
          <label htmlFor="board-category">{t('board.category')}</label>
          <select id="board-category" name="category" defaultValue={category}>
            <option value="">{t('board.all')}</option>
            {categories.map((c) => (
              <option key={c.slug} value={c.slug}>
                {catName(locale, c)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="board-country">{t('board.country')}</label>
          <select id="board-country" name="country" defaultValue={country}>
            <option value="">{t('board.all')}</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="board-state">{t('board.state')}</label>
          <select id="board-state" name="state" defaultValue={state}>
            <option value="">{t('board.all')}</option>
            <optgroup label={countryName(locale, 'MY')}>
              {MY_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </optgroup>
            <optgroup label={countryName(locale, 'IN')}>
              {IN_STATES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        <div className="field">
          <label htmlFor="board-currency">{t('board.currency')}</label>
          <select id="board-currency" name="currency" defaultValue={currency}>
            <option value="">{t('board.all')}</option>
            {REQUEST_CURRENCIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="board-min">{t('board.amountMin')}</label>
          <input id="board-min" name="min" type="text" inputMode="decimal" defaultValue={min} aria-describedby="board-amount-hint" />
        </div>
        <div className="field">
          <label htmlFor="board-max">{t('board.amountMax')}</label>
          <input id="board-max" name="max" type="text" inputMode="decimal" defaultValue={max} />
        </div>
        <p className="hint" id="board-amount-hint">
          {t('board.amountHint')}
        </p>
        <button type="submit" className="btn btn-primary">
          {t('board.apply')}
        </button>
        {filtered ? (
          <Link href={`${base}/requests/board`} locale={locale}>
            {t('board.clear')}
          </Link>
        ) : null}
      </form>

      {!res.ok ? (
        <p className="message message-error" role="alert">
          {t(`errors.${res.errorKey}`)}
        </p>
      ) : res.items.length === 0 ? (
        <section>
          <h2>{t('board.emptyTitle')}</h2>
          <p>{filtered ? t('board.emptyFiltered') : t('board.emptyBody')}</p>
          {!filtered ? (
            <p>
              <Link href={`${base}/listing`} locale={locale}>
                {t('inbox.emptyHint')}
              </Link>
            </p>
          ) : null}
        </section>
      ) : (
        <>
          <p aria-live="polite">{t('board.count', { n: res.total })}</p>
          <ul className="card-list">
            {res.items.map((r) => {
              const cat = categories.find((c) => c.slug === r.category_slug);
              return (
                <li key={r.request_id} className="card" data-testid="board-row">
                  <h2 style={{ marginTop: 0, fontSize: '1.15rem' }}>
                    <Link href={`${base}/requests/${r.request_id}`} locale={locale}>
                      {r.title}
                    </Link>
                  </h2>
                  <p className="muted" style={{ margin: '0 0 6px' }}>
                    {[
                      cat ? categoryLabel(catName(locale, cat), r.custom_category) : null,
                      deliveryPlace(locale, r),
                      budgetText(r.currency, r.budget_min, r.budget_max),
                      r.quantity ? `${r.quantity} ${r.unit ?? ''}` : null,
                      r.needed_by ? t('inbox.by', { date: r.needed_by }) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <p style={{ margin: 0 }}>
                    <StatusChip
                      status={r.my_status === 'interested' || r.my_status === 'question' ? 'approved' : 'none'}
                      label={r.my_status ? t(`inbox.status.${r.my_status}`) : t('board.notAnswered')}
                    />
                  </p>
                </li>
              );
            })}
          </ul>
          <nav className="link-row" aria-label={t('board.title')}>
            {page > 1 ? (
              <Link href={query(page - 1)} locale={locale} className="btn btn-secondary">
                {t('board.prev')}
              </Link>
            ) : null}
            {page * BOARD_PAGE_SIZE < res.total ? (
              <Link href={query(page + 1)} locale={locale} className="btn btn-secondary">
                {t('board.next')}
              </Link>
            ) : null}
          </nav>
        </>
      )}
    </>
  );
}
