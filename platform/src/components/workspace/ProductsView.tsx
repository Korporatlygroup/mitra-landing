'use client';

import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useActionState, useState, useTransition } from 'react';
import { archiveProductAction, reorderProductsAction, submitProductAction } from '@/app/[locale]/orgs/[id]/business/products/actions';
import ActionForm, { FormMessage } from '@/components/ActionForm';
import Icon from '@/components/ui/Icon';
import { Dialog, Drawer } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import { OTHER_CATEGORY } from '@/lib/category';
import type { CategoryGroup } from '@/lib/category-ui';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { matchesFilter, productPublication, PUBLICATION_FILTERS, type PublicationFilter } from '@/lib/business-ui';
import { idle, type FormState } from '@/lib/form-state';
import { priceLabel } from '@/lib/market';
import type { BizProduct, ProductKind, ProductStatus } from '@/server/services/biz-products-types';
import ProductForm from './ProductForm';

const STATUS_TONE: Record<ProductStatus, string> = { draft: 'gray', in_review: 'gold', live: 'green', changes_requested: 'coral', rejected: 'coral', archived: 'gray' };
const STATUS_KEY: Record<ProductStatus, string> = { draft: 'statusDraft', in_review: 'statusReview', live: 'statusLive', changes_requested: 'statusChanges', rejected: 'statusRejected', archived: 'statusDraft' };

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
  const [tab, setTab] = useState<ProductKind>(linked?.kind ?? (onlyServices ? 'service' : 'product'));
  const tm = useTranslations('mkt');
  const [, startReorder] = useTransition();
  // The order as just changed by the person, until the saved order comes back with the page.
  const [order, setOrder] = useState<string[] | null>(null);
  const [seenList, setSeenList] = useState(products);
  if (seenList !== products) {
    setSeenList(products);
    setOrder(null);
  }
  const [orderNote, setOrderNote] = useState('');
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

  const ofKindRaw = products.filter((p) => p.kind === tab);
  const ofKind = order ? [...ofKindRaw].sort((a, b) => (order.indexOf(a.id) + 1 || 9999) - (order.indexOf(b.id) + 1 || 9999)) : ofKindRaw;
  const items = ofKind.filter((p) => matchesFilter(productPublication(p.status), filter));
  const filters = PUBLICATION_FILTERS.filter((f) => f === 'all' || ofKind.some((p) => matchesFilter(productPublication(p.status), f)));
  const switchTab = (k: ProductKind) => {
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
  const counts = { product: products.filter((p) => p.kind === 'product').length, service: products.filter((p) => p.kind === 'service').length, project: products.filter((p) => p.kind === 'project').length };
  const priceText = (p: BizProduct) => priceLabel(p, locale, tm, t).text;
  const coverOf = (p: BizProduct) => {
    const m = [...(p.biz_product_media ?? [])].sort((a, b) => a.sort - b.sort);
    return m.find((x) => x.is_cover) ?? m[0] ?? null;
  };
  const move = (id: string, by: -1 | 1) => {
    const ids = ofKind.map((p) => p.id);
    const i = ids.indexOf(id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    setOrder(ids);
    setOrderNote(tm('owner.moved', { name: products.find((p) => p.id === id)?.name ?? '', n: j + 1, total: ids.length }));
    startReorder(async () => {
      const r = await reorderProductsAction({ locale: locale as 'en' | 'ms' | 'ta' | 'zh-Hans', orgId, ids });
      if (!r.ok) {
        setOrder(null);
        setOrderNote(tm('owner.moveFailed'));
      }
    });
  };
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
              {tab === 'service' ? t('addService') : tab === 'project' ? tm('owner.addProject') : t('add')}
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
          <button type="button" className="seg-btn" aria-pressed={tab === 'project'} onClick={() => switchTab('project')}>
            {tm('owner.projectsTab')} · {counts.project}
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

      <p className="sr" role="status" aria-live="polite">{orderNote}</p>
      {items.length === 0 ? (
        <div className="empty">
          <strong>{tab === 'project' ? tm('owner.noneProjects') : t('none')}</strong>
          <span className="mut">{tab === 'project' ? tm('owner.noneProjectsBody') : t('noneBody')}</span>
        </div>
      ) : view === 'grid' ? (
        <ul className="prod-grid" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {items.map((p, i) => (
            <li key={p.id} className="mk-own">
              <button type="button" className="prod" onClick={() => canEdit && setEditing(p)}>
                <span className="pimg">
                  {coverOf(p) ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private bucket behind an authorising route
                    <img className="mk-own-img" src={`/api/v1/market-media/${coverOf(p)!.id}`} alt={coverOf(p)!.alt_text ?? ''} width={320} height={240} loading="lazy" />
                  ) : (
                    <Icon name={p.kind === 'service' ? 'settings' : p.kind === 'project' ? 'image' : 'box'} size={34} />
                  )}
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
                  {p.kind === 'project' ? null : <span className="num" style={{ fontWeight: 800 }}>{priceText(p)}</span>}
                  <span className="mut" style={{ fontSize: '0.8125rem' }}>{[tm(`kindName.${p.kind}`), p.min_order ? t('minOrder', { n: p.min_order }) : null, (p.biz_product_media?.length ?? 0) > 0 ? tm('owner.photos', { n: p.biz_product_media!.length }) : tm('owner.noPhotos')].filter(Boolean).join(' · ')}</span>
                  <span className="biz-prod-edit">
                    <Icon name="edit" size={14} /> {tl('edit')}
                  </span>
                </span>
              </button>
              {canEdit && filter === 'all' && items.length > 1 ? (
                <span className="mk-own-move" role="group" aria-label={tm('owner.orderLabel', { name: p.name })}>
                  <button type="button" className="mk-ic" disabled={i === 0} onClick={() => move(p.id, -1)} aria-label={tm('owner.moveEarlier', { name: p.name })} title={tm('owner.moveEarlier', { name: p.name })}>
                    <ArrowLeft size={16} aria-hidden="true" />
                  </button>
                  <button type="button" className="mk-ic" disabled={i === items.length - 1} onClick={() => move(p.id, 1)} aria-label={tm('owner.moveLater', { name: p.name })} title={tm('owner.moveLater', { name: p.name })}>
                    <ArrowRight size={16} aria-hidden="true" />
                  </button>
                </span>
              ) : null}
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
