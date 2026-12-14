'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { archiveProductAction, saveProductAction, submitProductAction } from '@/app/[locale]/orgs/[id]/business/products/actions';
import ActionForm, { FormMessage, useRestoringAction } from '@/components/ActionForm';
import { OtherSpecifyField } from '@/components/directory/OtherSpecify';
import Icon from '@/components/ui/Icon';
import { Dialog, Drawer, Switch } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import { OTHER_CATEGORY } from '@/lib/category';
import type { CategoryGroup } from '@/lib/category-ui';
import { matchesFilter, productPublication, PUBLICATION_FILTERS, type PublicationFilter } from '@/lib/business-ui';
import { idle, type FormState } from '@/lib/form-state';
import { PRODUCT_HALAL, PRODUCT_UNITS, type BizProduct, type ProductStatus } from '@/server/services/biz-products-types';

const STATUS_TONE: Record<ProductStatus, string> = { draft: 'gray', in_review: 'gold', live: 'green', changes_requested: 'coral', rejected: 'coral', archived: 'gray' };
const STATUS_KEY: Record<ProductStatus, string> = { draft: 'statusDraft', in_review: 'statusReview', live: 'statusLive', changes_requested: 'statusChanges', rejected: 'statusRejected', archived: 'statusDraft' };

function Submit({ intent, children, kind }: { intent: 'draft' | 'submit'; children: string; kind: 'primary' | 'secondary' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} className={`btn btn-${kind}`} disabled={pending} aria-busy={pending}>
      {children}
    </button>
  );
}

/** Category (the group) then subcategory, "please specify" for Other, and a self-declared halal status for food. */
function CategoryFields({ groups, product }: { groups: CategoryGroup[]; product: BizProduct | null }) {
  const t = useTranslations('uiDir');
  const all = groups.flatMap((g) => g.items);
  const saved = all.find((c) => c.slug === product?.business_categories?.slug);
  const [group, setGroup] = useState(saved?.group ?? '');
  const [slug, setSlug] = useState(saved?.slug ?? '');
  const items = groups.find((g) => g.slug === group)?.items ?? [];
  const food = Boolean(all.find((c) => c.slug === slug)?.halal);
  const chooseGroup = (g: string) => {
    setGroup(g);
    const next = groups.find((x) => x.slug === g)?.items ?? [];
    setSlug(next.length === 1 ? next[0]!.slug : '');
  };
  return (
    <>
      <div className="field">
        <label htmlFor="pf-group">{t('productCategory')}</label>
        <select id="pf-group" name="categoryGroup" required={!product} value={group} onChange={(e) => chooseGroup(e.target.value)}>
          <option value="">{t('productCategoryChoose')}</option>
          {groups.map((g) => (
            <option key={g.slug} value={g.slug}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="pf-cat">{t('productSubcategory')}</label>
        <select id="pf-cat" name="categorySlug" required={Boolean(group)} value={slug} onChange={(e) => setSlug(e.target.value)}>
          <option value="">{t('productSubcategoryChoose')}</option>
          {items.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      {slug === OTHER_CATEGORY ? <OtherSpecifyField id="pf-other" name="categoryOther" defaultValue={product?.category_other} /> : null}
      {food ? (
        <div className="field">
          <label htmlFor="pf-halal">{t('halal')}</label>
          <p className="hint" id="pf-halal-hint">
            {t('productHalalHelp')}
          </p>
          <select id="pf-halal" name="halalStatus" defaultValue={product?.halal_status ?? 'not_specified'} aria-describedby="pf-halal-hint">
            {PRODUCT_HALAL.map((h) => (
              <option key={h} value={h}>
                {t(`productHalal.${h}`)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
    </>
  );
}

function ProductForm({ orgId, product, kind, groups, onDone }: { orgId: string; product: BizProduct | null; kind: 'product' | 'service'; groups: CategoryGroup[]; onDone: (result: FormState) => void }) {
  const t = useTranslations('biz2.products');
  const tu = useTranslations('uiBiz.products');
  const locale = useLocale();
  const [state, action, formRef] = useRestoringAction(saveProductAction);
  const [ask, setAsk] = useState(product?.ask_for_quote ?? false);
  useEffect(() => {
    if (state.status === 'success') onDone(state);
  }, [state, onDone]);
  const price = product && product.price_cents !== null ? (product.price_cents / 100).toFixed(2) : '';
  return (
    <form ref={formRef} action={action} className="form" style={{ maxWidth: 'none' }}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="id" value={product?.id ?? ''} />
      <input type="hidden" name="version" value={product?.version ?? ''} />
      {product && product.status !== 'draft' ? <p className="message message-warn">{t('editWarn')}</p> : null}
      {product?.review_note ? (
        <p className="message">
          <strong>{t('reviewNote')}: </strong>
          {product.review_note}
        </p>
      ) : null}
      <p className="mut biz-note">{tu('formIntro')}</p>
      <h3 className="biz-form-h">{tu('secWhat')}</h3>
      <div className="field">
        <label htmlFor="pf-kind">{t('fKind')}</label>
        <select id="pf-kind" name="kind" defaultValue={product?.kind ?? kind}>
          <option value="product">{t('kProduct')}</option>
          <option value="service">{t('kService')}</option>
        </select>
      </div>
      <div className="field">
        <label htmlFor="pf-name">{t('fName')}</label>
        <input id="pf-name" name="name" type="text" required minLength={2} maxLength={120} defaultValue={product?.name ?? ''} data-autofocus />
      </div>
      <div className="field">
        <label htmlFor="pf-desc">{t('fDesc')}</label>
        <textarea id="pf-desc" name="description" rows={3} maxLength={1000} defaultValue={product?.description ?? ''} />
      </div>
      <CategoryFields groups={groups} product={product} />
      <h3 className="biz-form-h">{tu('secPrice')}</h3>
      <p className="mut biz-note">{tu('currencyNote')}</p>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <div className="field" style={{ flex: '1 1 140px' }}>
          <label htmlFor="pf-price">{t('fPrice')}</label>
          <input id="pf-price" name="price" type="text" inputMode="decimal" maxLength={12} defaultValue={price} disabled={ask} />
        </div>
        <div className="field" style={{ flex: '1 1 120px' }}>
          <label htmlFor="pf-unit">{t('fPer')}</label>
          <select id="pf-unit" name="unit" defaultValue={product?.unit ?? ''}>
            <option value="" />
            {PRODUCT_UNITS.map((u) => (
              <option key={u} value={u}>
                {t(`u${u[0]!.toUpperCase()}${u.slice(1)}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: '1 1 120px' }}>
          <label htmlFor="pf-min">{t('fMin')}</label>
          <input id="pf-min" name="minOrder" type="number" min={1} max={1000000} defaultValue={product?.min_order ?? ''} />
        </div>
      </div>
      <div className="sw-row">
        <span id="pf-hide">{t('fHide')}</span>
        <Switch checked={ask} onChange={setAsk} label={t('fHide')} name="askQuote" />
      </div>
      <FormMessage state={state} />
      <div className="btn-row">
        <Submit intent="draft" kind="secondary">
          {t('saveDraft')}
        </Submit>
        <Submit intent="submit" kind="primary">
          {t('submit')}
        </Submit>
      </div>
    </form>
  );
}

function Remove({ orgId, product, onDone }: { orgId: string; product: BizProduct; onDone: () => void }) {
  const t = useTranslations('biz2.products');
  const tw = useTranslations('ws');
  const locale = useLocale();
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState(async (prev: FormState, fd: FormData) => {
    const result = await archiveProductAction(prev, fd);
    if (result.status === 'success') {
      setOpen(false);
      onDone();
    }
    return result;
  }, idle);
  return (
    <>
      <button type="button" className="btn btn-danger btn-sm" onClick={() => setOpen(true)}>
        <Icon name="trash" size={16} />
        {t('archive')}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={t('archive')} closeLabel={tw('close')}>
        <p style={{ margin: 0 }}>{t('confirmArchive', { name: product.name })}</p>
        <FormMessage state={state} />
        <form action={action} className="btn-row">
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="orgId" value={orgId} />
          <input type="hidden" name="id" value={product.id} />
          <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
            {t('cancel')}
          </button>
          <button type="submit" className="btn btn-danger" data-autofocus>
            {t('yesRemove')}
          </button>
        </form>
      </Dialog>
    </>
  );
}

export default function ProductsView({ orgId, products, groups, importHref, canEdit }: { orgId: string; products: BizProduct[]; groups: CategoryGroup[]; importHref: string | null; canEdit: boolean }) {
  const t = useTranslations('biz2.products');
  const tw = useTranslations('ws');
  const tl = useTranslations('uiBiz.listings');
  const fmt = useFormatter();
  const locale = useLocale();
  const tu = useTranslations('uiDir');
  const sp = useSearchParams();
  // ?edit=<id> (from Manage listings) opens that item, on the right tab.
  const linked = canEdit ? (products.find((p) => p.id === sp.get('edit')) ?? null) : null;
  const onlyServices = products.length > 0 && products.every((p) => p.kind === 'service');
  const [tab, setTab] = useState<'product' | 'service'>(linked?.kind ?? (onlyServices ? 'service' : 'product'));
  const [filter, setFilter] = useState<PublicationFilter>('all');
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const wantsNew = sp.get('new') === '1' && canEdit;
  const [editing, setEditing] = useState<BizProduct | 'new' | null>(wantsNew ? 'new' : linked);
  const [formKey, setFormKey] = useState(0);
  // The result of the last save, shown on the page because the drawer (and its form) is gone by then.
  const [notice, setNotice] = useState<FormState>(idle);
  // A link to ?new=1 while this page is already open must open the form too (adjusted during render, not in an effect).
  const [sawNew, setSawNew] = useState(wantsNew);
  if (wantsNew !== sawNew) {
    setSawNew(wantsNew);
    if (wantsNew) setEditing('new');
  }

  const ofKind = products.filter((p) => p.kind === tab);
  const items = ofKind.filter((p) => matchesFilter(productPublication(p.status), filter));
  const filters = PUBLICATION_FILTERS.filter((f) => f === 'all' || ofKind.some((p) => matchesFilter(productPublication(p.status), f)));
  const switchTab = (k: 'product' | 'service') => {
    setTab(k);
    setFilter('all');
  };
  const updated = (p: BizProduct) => fmt.dateTime(new Date(p.updated_at), { dateStyle: 'medium', timeZone: 'Asia/Kuala_Lumpur' });
  const submitForm = (p: BizProduct) =>
    canEdit && (p.status === 'draft' || p.status === 'changes_requested') ? (
      <ActionForm action={submitProductAction} submitLabel={tl('submit')} variant="secondary" className="inline-form">
        <input type="hidden" name="locale" value={locale} />
        <input type="hidden" name="orgId" value={orgId} />
        <input type="hidden" name="id" value={p.id} />
        <input type="hidden" name="version" value={p.version} />
      </ActionForm>
    ) : null;
  const counts = { product: products.filter((p) => p.kind === 'product').length, service: products.filter((p) => p.kind === 'service').length };
  const money = (c: number) => `RM ${(c / 100).toLocaleString('en-MY', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const priceText = (p: BizProduct) => (p.ask_for_quote || p.price_cents === null ? t('askQuote') : `${money(p.price_cents)}${p.unit ? ` / ${t(`u${p.unit[0]!.toUpperCase()}${p.unit.slice(1)}`)}` : ''}`);
  const categoryText = (p: BizProduct) => {
    const c = groups.flatMap((g) => g.items).find((x) => x.slug === p.business_categories?.slug);
    if (!c) return null;
    return c.slug === OTHER_CATEGORY && p.category_other ? `${c.name}: ${p.category_other}` : c.name;
  };
  // Only a chosen answer is worth a label here; "not specified" is the default for everything.
  const halalText = (p: BizProduct) => (p.halal_status === 'not_specified' ? null : tu(`halalChip.${p.halal_status}`));
  const close = () => {
    setEditing(null);
    setFormKey((k) => k + 1);
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>{t('title')}</h1>
          <p className="page-sub">{t('sub')}</p>
        </div>
        {canEdit ? (
          <div className="btn-row">
            {importHref ? (
              <Link className="btn btn-secondary" href={importHref}>
                {t('import')}
              </Link>
            ) : null}
            <button type="button" className="btn btn-primary" onClick={() => { setNotice(idle); setEditing('new'); }}>
              <Icon name="plus" size={18} stroke={2.2} />
              {tab === 'service' ? t('addService') : t('add')}
            </button>
          </div>
        ) : null}
      </div>

      <FormMessage state={notice} />

      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 12 }}>
        <div className="seg" role="group" aria-label={t('tabsLabel')}>
          <button type="button" className="seg-btn" aria-pressed={tab === 'product'} onClick={() => switchTab('product')}>
            {t('productsTab')} · {counts.product}
          </button>
          <button type="button" className="seg-btn" aria-pressed={tab === 'service'} onClick={() => switchTab('service')}>
            {t('servicesTab')} · {counts.service}
          </button>
        </div>
        <div className="seg" role="group" aria-label={t('viewLabel')}>
          <button type="button" className="seg-btn" aria-pressed={view === 'grid'} onClick={() => setView('grid')}>
            {t('viewGrid')}
          </button>
          <button type="button" className="seg-btn" aria-pressed={view === 'table'} onClick={() => setView('table')}>
            {t('viewTable')}
          </button>
        </div>
      </div>

      {filters.length > 2 ? (
        <div role="group" aria-label={tl('filterLabel')} className="biz-tabs">
          {filters.map((f) => (
            <button key={f} type="button" className="biz-tab" aria-pressed={f === filter} aria-current={f === filter ? 'true' : undefined} onClick={() => setFilter(f)}>
              {tl(`filter.${f}`)}
            </button>
          ))}
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="empty">
          <strong>{t('none')}</strong>
          <span className="mut">{t('noneBody')}</span>
        </div>
      ) : view === 'grid' ? (
        <ul className="prod-grid" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((p) => (
            <li key={p.id}>
              <button type="button" className="prod" onClick={() => canEdit && setEditing(p)}>
                <span className="pimg">
                  <Icon name={p.kind === 'service' ? 'settings' : 'box'} size={34} />
                  <span className={`tag t-${STATUS_TONE[p.status]}`} style={{ position: 'absolute', left: 10, top: 10 }}>
                    {t(STATUS_KEY[p.status])}
                  </span>
                </span>
                <span style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 4, textAlign: 'left' }}>
                  <strong style={{ fontSize: '0.95rem' }}>{p.name}</strong>
                  {p.description ? <span className="mut" style={{ fontSize: '0.8125rem', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.description}</span> : null}
                  {categoryText(p) || halalText(p) ? (
                    <span className="mut" style={{ fontSize: '0.8125rem' }}>{[categoryText(p), halalText(p)].filter(Boolean).join(' · ')}</span>
                  ) : null}
                  <span className="num" style={{ fontWeight: 800 }}>{priceText(p)}</span>
                  <span className="mut" style={{ fontSize: '0.8125rem' }}>{[p.kind === 'service' ? t('kService') : t('kProduct'), p.min_order ? t('minOrder', { n: p.min_order }) : null].filter(Boolean).join(' · ')}</span>
                  <span className="biz-prod-edit">
                    <Icon name="edit" size={14} /> {tl('edit')}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="table-wrap">
          <table className="stack biz-table">
            <thead>
              <tr>
                <th scope="col">{t('colName')}</th>
                <th scope="col">{t('colPrice')}</th>
                <th scope="col">{t('colMin')}</th>
                <th scope="col">{t('colStatus')}</th>
                <th scope="col">{tl('colUpdated')}</th>
                {canEdit ? <th scope="col">{tl('colActions')}</th> : null}
              </tr>
            </thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id}>
                  <td data-label={t('colName')}>
                    <button type="button" className="btn btn-link" style={{ padding: 0, minHeight: 32, textAlign: 'left' }} onClick={() => canEdit && setEditing(p)}>
                      {p.name}
                    </button>
                    {p.description ? <div className="mut" style={{ fontSize: '0.8125rem' }}>{p.description}</div> : null}
                    {categoryText(p) || halalText(p) ? <div className="mut" style={{ fontSize: '0.8125rem' }}>{[categoryText(p), halalText(p)].filter(Boolean).join(' · ')}</div> : null}
                  </td>
                  <td data-label={t('colPrice')} className="num">{priceText(p)}</td>
                  <td data-label={t('colMin')}>{p.min_order ?? '–'}</td>
                  <td data-label={t('colStatus')}>
                    <span className={`tag t-${STATUS_TONE[p.status]}`}>{t(STATUS_KEY[p.status])}</span>
                  </td>
                  <td data-label={tl('colUpdated')}>{updated(p)}</td>
                  {canEdit ? (
                    <td data-label={tl('colActions')}>
                      <div className="biz-actions">
                        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(p)}>
                          {tl('edit')}
                          <span className="sr">: {p.name}</span>
                        </button>
                        {submitForm(p)}
                        <Remove orgId={orgId} product={p} onDone={close} />
                      </div>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Drawer open={editing !== null} onClose={close} title={editing === 'new' ? t('drawerAdd') : t('drawerEdit')} closeLabel={tw('close')}>
        {editing !== null ? (
          <>
            <ProductForm key={`${formKey}-${editing === 'new' ? 'new' : editing.id}-${editing === 'new' ? 0 : editing.version}`} orgId={orgId} product={editing === 'new' ? null : editing} kind={tab} groups={groups} onDone={(result) => { setNotice(result); close(); }} />
            {editing !== 'new' ? <Remove orgId={orgId} product={editing} onDone={close} /> : null}
          </>
        ) : null}
      </Drawer>
    </>
  );
}
