'use client';

import { Check, ExternalLink, Plus, X } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { arrangeProductPhotosAction, saveProductAction, submitProductAction } from '@/app/[locale]/orgs/[id]/business/products/actions';
import { FormMessage, useRestoringAction } from '@/components/ActionForm';
import { OtherSpecifyField } from '@/components/directory/OtherSpecify';
import { Switch } from '@/components/ui/Overlay';
import { Link } from '@/i18n/navigation';
import { OTHER_CATEGORY } from '@/lib/category';
import type { CategoryGroup } from '@/lib/category-ui';
import { idle, success, type FormState } from '@/lib/form-state';
import { MAX_SPECS, priceLabel, unitKey } from '@/lib/market';
import { PRODUCT_AVAILABILITY, PRODUCT_HALAL, PRODUCT_UNITS, type BizProduct, type ProductKind } from '@/server/services/biz-products-types';
import ProductPhotos, { newKey, type PhotoItem } from './ProductPhotos';

function Submit({ intent, children, kind, busy }: { intent: 'draft' | 'submit'; children: string; kind: 'primary' | 'secondary'; busy: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name="intent" value={intent} className={`btn btn-${kind}`} disabled={pending || busy} aria-busy={pending || busy}>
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

interface Snap {
  name: string;
  description: string;
  category: string;
  price: string;
  ask: boolean;
  from: boolean;
  unit: string;
  availability: string;
  date: string;
}

const SECTIONS = ['info', 'media', 'commercial', 'review'] as const;
type Section = (typeof SECTIONS)[number];

const startingPhotos = (p: BizProduct | null): PhotoItem[] =>
  [...(p?.biz_product_media ?? [])]
    .sort((a, b) => a.sort - b.sort)
    .map((m) => ({ key: m.id, id: m.id, src: `/api/v1/market-media/${m.id}`, alt: m.alt_text ?? '', cover: m.is_cover }));

/** Uploads one photo with a real progress figure (fetch cannot report upload progress). Resolves the stored photo's id and the item's new version. */
function uploadPhoto(orgId: string, productId: string, item: PhotoItem, onProgress: (pct: number) => void): Promise<{ id: string; version: number }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/v1/orgs/${orgId}/product-media`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () => reject(new Error('network_error'));
    xhr.onload = () => {
      const body = xhr.response as { ok?: boolean; id?: string; version?: number; errorKey?: string } | null;
      if (body?.ok && body.id && typeof body.version === 'number') resolve({ id: body.id, version: body.version });
      else reject(new Error(body?.errorKey && /^[a-z_]+$/.test(body.errorKey) ? body.errorKey : 'internal'));
    };
    const fd = new FormData();
    fd.set('productId', productId);
    fd.set('file', item.file!, item.file!.name);
    if (item.alt.trim()) fd.set('alt', item.alt.trim());
    xhr.send(fd);
  });
}

/**
 * The guided form for a product, a service or a piece of recent work. One form with four sections (information, photos, commercial details,
 * review) that stay on one page, so nothing is hidden and a person can jump between them. Choices that do not apply (minimum order and delivery
 * for a service, price for recent work) are not shown at all. Photos are uploaded when the item is saved, with a progress bar. "Save draft"
 * always works; sending for review uses the existing approval flow.
 */
export default function ProductForm({
  orgId,
  product,
  kind,
  groups,
  onDone,
}: {
  orgId: string;
  product: BizProduct | null;
  kind: ProductKind;
  groups: CategoryGroup[];
  onDone: (result: FormState) => void;
}) {
  const t = useTranslations('biz2.products');
  const tu = useTranslations('uiBiz.products');
  const tm = useTranslations('mkt');
  const te = useTranslations('errors');
  const locale = useLocale();
  const [kindSel, setKindSel] = useState<ProductKind>(product?.kind ?? kind);
  const [ask, setAsk] = useState(product?.ask_for_quote ?? false);
  const [photos, setPhotos] = useState<PhotoItem[]>(() => startingPhotos(product));
  const [removed, setRemoved] = useState<string[]>([]);
  const [specs, setSpecs] = useState<{ key: string; label: string; value: string }[]>(() => (product?.specs ?? []).map((s) => ({ key: newKey(), ...s })));
  const [current, setCurrent] = useState<{ id: string; version: number } | null>(product ? { id: product.id, version: product.version } : null);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [active, setActive] = useState<Section>('info');
  const initial = useRef(startingPhotos(product));
  const wanted = useRef<'draft' | 'submit'>('draft');
  const photosRef = useRef(photos);
  const removedRef = useRef(removed);
  const handled = useRef<FormState | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // The save routine runs after an await, so it reads the latest lists from refs.
  useEffect(() => {
    photosRef.current = photos;
    removedRef.current = removed;
  });

  const mediaWork = useCallback(() => {
    const now = photosRef.current;
    if (now.some((p) => p.file) || removedRef.current.length > 0) return true;
    const before = initial.current;
    return now.length !== before.length || now.some((p, i) => p.id !== before[i]?.id || p.cover !== before[i]?.cover || p.alt !== before[i]?.alt);
  }, []);

  const save = useCallback(async (prev: FormState, fd: FormData) => {
    wanted.current = fd.get('intent') === 'submit' ? 'submit' : 'draft';
    // Photos change the item, and a changed item goes back to draft: so with photo work the item is saved as a draft first and sent for review
    // as the very last step (see `finish`).
    if (wanted.current === 'submit' && mediaWork()) fd.set('intent', 'draft');
    return saveProductAction(prev, fd);
  }, [mediaWork]);
  const [state, action, formRef] = useRestoringAction(save);

  const snapOf = useCallback((): Snap => {
    const f = formRef.current;
    const v = (n: string) => String((f?.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '');
    const checked = (n: string) => Boolean((f?.elements.namedItem(n) as HTMLInputElement | null)?.checked);
    return { name: v('name'), description: v('description'), category: v('categorySlug'), price: v('price'), ask: checked('askQuote'), from: checked('priceFrom'), unit: v('unit'), availability: v('availability'), date: v('projectDate') };
  }, [formRef]);
  const [snap, setSnap] = useState<Snap>({
    name: product?.name ?? '',
    description: product?.description ?? '',
    category: product?.business_categories?.slug ?? '',
    price: product && product.price_cents !== null ? (product.price_cents / 100).toFixed(2) : '',
    ask: product?.ask_for_quote ?? false,
    from: product?.price_from ?? false,
    unit: product?.unit ?? '',
    availability: product?.availability ?? '',
    date: product?.project_date?.slice(0, 7) ?? '',
  });
  const refresh = useCallback(() => setSnap(snapOf()), [snapOf]);
  useEffect(() => {
    if (state.status === 'error') requestAnimationFrame(refresh);
  }, [state, refresh]);

  // Which section the person is looking at (for the navigation bar).
  useEffect(() => {
    const nodes = SECTIONS.map((s) => root.current?.querySelector<HTMLElement>(`[data-section="${s}"]`)).filter(Boolean) as HTMLElement[];
    if (nodes.length === 0 || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) setActive((hit.target as HTMLElement).dataset.section as Section);
      },
      { rootMargin: '-10% 0px -70% 0px' },
    );
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [kindSel]);

  const go = (s: Section) => {
    setActive(s);
    const node = root.current?.querySelector<HTMLElement>(`[data-section="${s}"]`);
    const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    node?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  // After the item itself is saved: remove, upload, arrange the photos, and send for review when that was asked.
  const finish = useCallback(async (st: FormState) => {
    const id = st.data?.id;
    let version = Number(st.data?.version);
    if (!id || !Number.isFinite(version)) return;
    setCurrent({ id, version });
    // The server says whether it published or (after an INOK takedown) went to them for a check.
    let publishedKey = st.messageKey ?? 'biz2.products.submitted';
    const done = () => onDone(success(wanted.current === 'submit' ? publishedKey : 'biz2.products.saved'));
    if (!mediaWork()) return done();
    setProblem(null);
    try {
      let list = [...photosRef.current];
      // Photos removed (or replaced by a cropped copy) go first, so the eight-photo limit never gets in the way.
      for (const rid of removedRef.current) {
        setBusy(tm('form.removingPhotos'));
        const res = await fetch(`/api/v1/orgs/${orgId}/product-media?product=${id}&media=${rid}`, { method: 'DELETE', credentials: 'same-origin' });
        const body = (await res.json().catch(() => null)) as { ok?: boolean; version?: number; errorKey?: string } | null;
        if (!body?.ok && body?.errorKey !== 'not_found') throw new Error(body?.errorKey ?? 'internal');
        if (typeof body?.version === 'number') version = body.version;
        setRemoved((r) => r.filter((x) => x !== rid));
        removedRef.current = removedRef.current.filter((x) => x !== rid);
      }
      const total = list.filter((p) => p.file).length;
      let n = 0;
      for (let i = 0; i < list.length; i++) {
        const it = list[i]!;
        if (!it.file) continue;
        n++;
        setBusy(tm('form.uploading', { n, total }));
        const patch = (p: Partial<PhotoItem>) => {
          list = list.map((x) => (x.key === it.key ? { ...x, ...p } : x));
          setPhotos(list);
        };
        patch({ progress: 0, error: undefined });
        try {
          const r = await uploadPhoto(orgId, id, it, (pct) => patch({ progress: pct }));
          version = r.version;
          list = list.map((x) => (x.key === it.key ? { ...x, id: r.id, file: undefined, progress: undefined, replaces: undefined } : x));
          setPhotos(list);
        } catch (e) {
          const key = (e as Error).message;
          patch({ progress: undefined, error: key === 'network_error' ? tm('form.networkError') : te.has(key) ? te(key) : te('internal') });
          throw e;
        }
      }
      if (list.length > 0) {
        setBusy(tm('form.arranging'));
        const r = await arrangeProductPhotosAction({ orgId, productId: id, items: list.map((p) => ({ id: p.id!, alt: p.alt.trim() || null, cover: p.cover })) });
        if (!r.ok) throw new Error(r.errorKey);
        version = r.version;
      }
      initial.current = list.map((p) => ({ ...p }));
      setCurrent({ id, version });
      if (wanted.current === 'submit') {
        setBusy(tm('form.sending'));
        const fd = new FormData();
        fd.set('locale', locale);
        fd.set('orgId', orgId);
        fd.set('id', id);
        fd.set('version', String(version));
        const sent = await submitProductAction(idle, fd);
        if (sent.status !== 'success') throw new Error((sent.messageKey ?? 'errors.internal').replace(/^errors\./, ''));
        publishedKey = sent.messageKey ?? publishedKey;
      }
      setBusy(null);
      done();
    } catch (e) {
      const key = (e as Error).message;
      setBusy(null);
      setProblem(key === 'network_error' ? tm('form.networkError') : te.has(key) ? te(key) : te('internal'));
    }
  }, [mediaWork, onDone, orgId, locale, te, tm]);

  useEffect(() => {
    if (state.status !== 'success' || handled.current === state) return;
    handled.current = state;
    void finish(state);
  }, [state, finish]);

  const isService = kindSel === 'service';
  const isProject = kindSel === 'project';
  const price = product && product.price_cents !== null ? (product.price_cents / 100).toFixed(2) : '';
  const done = {
    info: snap.name.trim().length >= 2 && Boolean(snap.category),
    media: photos.length > 0,
    commercial: isProject ? true : snap.ask || snap.price.trim() !== '',
  };
  const ready = done.info && done.commercial;
  const sectionDone = (s: Section) => (s === 'review' ? ready : done[s]);
  const priceText = priceLabel(
    { price_cents: snap.ask || snap.price.trim() === '' || !Number.isFinite(Number(snap.price)) ? null : Math.round(Number(snap.price) * 100), price_from: snap.from, ask_for_quote: snap.ask, unit: snap.unit || null },
    locale,
    tm,
    t,
  ).text;
  const cover = photos.find((p) => p.cover) ?? photos[0];
  const locked = busy !== null;

  return (
    <form ref={formRef} action={action} className="form mk-form" style={{ maxWidth: 'none' }} onInput={refresh} onChange={refresh} aria-busy={locked}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="orgId" value={orgId} />
      <input type="hidden" name="id" value={current?.id ?? ''} />
      <input type="hidden" name="version" value={current?.version ?? ''} />
      <div ref={root} className="mk-form-body">
        {product && product.status !== 'draft' ? <p className="message message-warn">{t('editWarn')}</p> : null}
        {product?.review_note ? (
          <p className="message">
            <strong>{t('reviewNote')}: </strong>
            {product.review_note}
          </p>
        ) : null}
        <nav className="mk-steps" aria-label={tm('form.stepsLabel')}>
          <ol>
            {SECTIONS.map((s, i) => (
              <li key={s}>
                <button type="button" className="mk-step" aria-current={active === s ? 'step' : undefined} data-done={sectionDone(s) ? 'true' : 'false'} onClick={() => go(s)}>
                  <span className="mk-step-n" aria-hidden="true">
                    {sectionDone(s) && s !== 'review' ? <Check size={14} strokeWidth={3} /> : i + 1}
                  </span>
                  <span className="mk-step-label">{tm(`form.sec.${s}`)}</span>
                  {sectionDone(s) && s !== 'review' ? <span className="sr"> ({tm('form.sectionDone')})</span> : null}
                </button>
              </li>
            ))}
          </ol>
        </nav>

        <section className="mk-sec" data-section="info" aria-labelledby="mk-s-info">
          <h3 id="mk-s-info" className="biz-form-h">
            {tm('form.sec.info')}
          </h3>
          <p className="mut biz-note">{tu('formIntro')}</p>
          <div className="field">
            <label htmlFor="pf-kind">{t('fKind')}</label>
            <select id="pf-kind" name="kind" value={kindSel} onChange={(e) => setKindSel(e.target.value as ProductKind)} aria-describedby="pf-kind-hint">
              <option value="product">{t('kProduct')}</option>
              <option value="service">{t('kService')}</option>
              <option value="project">{tm('form.kProject')}</option>
            </select>
            <p className="hint" id="pf-kind-hint">
              {tm(`form.kindHint.${kindSel}`)}
            </p>
          </div>
          <div className="field">
            <label htmlFor="pf-name">{t('fName')}</label>
            <input id="pf-name" name="name" type="text" required minLength={2} maxLength={120} defaultValue={product?.name ?? ''} data-autofocus />
          </div>
          <div className="field">
            <label htmlFor="pf-desc">{t('fDesc')}</label>
            <textarea id="pf-desc" name="description" rows={4} maxLength={1000} defaultValue={product?.description ?? ''} />
          </div>
          <CategoryFields groups={groups} product={product} />
        </section>

        <section className="mk-sec" data-section="media" aria-labelledby="mk-s-media">
          <h3 id="mk-s-media" className="biz-form-h">
            {tm('form.sec.media')}
          </h3>
          <p className="mut biz-note">{tm(isProject ? 'form.mediaIntroProject' : 'form.mediaIntro')}</p>
          <ProductPhotos
            items={photos}
            locked={locked}
            onChange={(next) => {
              // A stored photo that disappeared from the list (removed, or replaced by its cropped copy) is deleted when the item is saved.
              const keep = new Set(next.map((p) => p.id).filter(Boolean));
              const replaced = new Set(next.map((p) => p.replaces).filter(Boolean));
              const gone = photos.filter((p) => p.id && !keep.has(p.id)).map((p) => p.id!);
              const nowRemoved = new Set([...removed, ...gone]);
              for (const id of keep) nowRemoved.delete(id as string);
              for (const id of replaced) nowRemoved.add(id as string);
              setRemoved([...nowRemoved]);
              setPhotos(next);
            }}
          />
        </section>

        <section className="mk-sec" data-section="commercial" aria-labelledby="mk-s-com">
          <h3 id="mk-s-com" className="biz-form-h">
            {tm('form.sec.commercial')}
          </h3>
          {isProject ? (
            <div className="field" style={{ maxWidth: 260 }}>
              <label htmlFor="pf-date">{tm('form.fDate')}</label>
              <input id="pf-date" name="projectDate" type="month" max={new Date().toISOString().slice(0, 7)} defaultValue={product?.project_date?.slice(0, 7) ?? ''} aria-describedby="pf-date-hint" />
              <p className="hint" id="pf-date-hint">
                {tm('form.dateHint')}
              </p>
            </div>
          ) : (
            <>
              <p className="mut biz-note">{tu('currencyNote')}</p>
              <div className="mk-row">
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
                        {t(unitKey(u))}
                      </option>
                    ))}
                  </select>
                </div>
                {!isService ? (
                  <div className="field" style={{ flex: '1 1 120px' }}>
                    <label htmlFor="pf-min">{t('fMin')}</label>
                    <input id="pf-min" name="minOrder" type="number" min={1} max={1000000} defaultValue={product?.min_order ?? ''} />
                  </div>
                ) : null}
              </div>
              <label className="mk-check">
                <input type="checkbox" name="priceFrom" defaultChecked={product?.price_from ?? false} disabled={ask} />
                <span>
                  <strong>{tm('form.fFrom')}</strong>
                  <span className="hint">{tm('form.fromHint')}</span>
                </span>
              </label>
              <div className="sw-row">
                <span id="pf-hide">{t('fHide')}</span>
                <Switch checked={ask} onChange={setAsk} label={t('fHide')} name="askQuote" />
              </div>
              <div className="mk-row">
                <div className="field" style={{ flex: '1 1 180px' }}>
                  <label htmlFor="pf-avail">{tm('form.fAvail')}</label>
                  <select id="pf-avail" name="availability" defaultValue={product?.availability ?? ''}>
                    <option value="">{tm('form.availNone')}</option>
                    {PRODUCT_AVAILABILITY.map((a) => (
                      <option key={a} value={a}>
                        {tm(`avail.${a}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="field" style={{ flex: '1 1 140px' }}>
                  <label htmlFor="pf-lead">{tm(isService ? 'form.fLeadService' : 'form.fLead')}</label>
                  <input id="pf-lead" name="leadTime" type="number" min={0} max={365} inputMode="numeric" defaultValue={product?.lead_time_days ?? ''} />
                </div>
              </div>
              {!isService ? (
                <div className="field">
                  <label htmlFor="pf-delivery">{tm('form.fDelivery')}</label>
                  <input id="pf-delivery" name="deliveryNote" type="text" maxLength={200} defaultValue={product?.delivery_note ?? ''} placeholder={tm('form.deliveryPh')} aria-describedby="pf-delivery-hint" />
                  <p className="hint" id="pf-delivery-hint">
                    {tm('form.deliveryHint')}
                  </p>
                </div>
              ) : null}
            </>
          )}
          <fieldset className="mk-specs">
            <legend>{tm(isProject ? 'form.fSpecsProject' : isService ? 'form.fSpecsService' : 'form.fSpecs')}</legend>
            <p className="hint">{tm('form.specsHint', { max: MAX_SPECS })}</p>
            {specs.map((s, i) => (
              <div className="mk-spec" key={s.key}>
                <input name="specLabel" type="text" maxLength={60} value={s.label} placeholder={tm('form.specLabelPh')} aria-label={tm('form.specLabel', { n: i + 1 })} onChange={(e) => setSpecs(specs.map((x) => (x.key === s.key ? { ...x, label: e.target.value } : x)))} />
                <input name="specValue" type="text" maxLength={160} value={s.value} placeholder={tm('form.specValuePh')} aria-label={tm('form.specValue', { n: i + 1 })} onChange={(e) => setSpecs(specs.map((x) => (x.key === s.key ? { ...x, value: e.target.value } : x)))} />
                <button type="button" className="mk-ic mk-ic-danger" aria-label={tm('form.specRemove', { n: i + 1 })} title={tm('form.specRemove', { n: i + 1 })} onClick={() => setSpecs(specs.filter((x) => x.key !== s.key))}>
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            ))}
            {specs.length < MAX_SPECS ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSpecs([...specs, { key: newKey(), label: '', value: '' }])}>
                <Plus size={16} aria-hidden="true" /> {tm('form.specAdd')}
              </button>
            ) : null}
          </fieldset>
        </section>

        <section className="mk-sec" data-section="review" aria-labelledby="mk-s-rev">
          <h3 id="mk-s-rev" className="biz-form-h">
            {tm('form.sec.review')}
          </h3>
          <p className="mut biz-note">{tm('form.reviewIntro')}</p>
          <div className="mk-review">
            <div className="mk-preview" aria-label={tm('form.previewLabel')}>
              <div className="mk-preview-img">
                {cover ? (
                  // eslint-disable-next-line @next/next/no-img-element -- a local preview (data: URL) or a private-bucket route
                  <img src={cover.src} alt="" width={320} height={240} />
                ) : (
                  <span className="mut">{tm('form.noPhotoYet')}</span>
                )}
              </div>
              <div className="mk-preview-body">
                <span className="mk-kind">{tm(`kindName.${kindSel}`)}</span>
                <strong>{snap.name.trim() || tm('form.namePlaceholder')}</strong>
                {isProject ? <span className="mut">{snap.date || ' '}</span> : <span className="mk-price">{priceText}</span>}
              </div>
            </div>
            <ul className="mk-check-list" aria-label={tm('form.checklistLabel')}>
              <CheckItem ok={snap.name.trim().length >= 2} label={tm('form.chkName')} />
              <CheckItem ok={Boolean(snap.category)} label={tm('form.chkCategory')} />
              <CheckItem ok={snap.description.trim().length >= 20} label={tm('form.chkDesc')} soft />
              <CheckItem ok={photos.length > 0} label={tm('form.chkPhoto')} soft />
              {isProject ? null : <CheckItem ok={snap.ask || snap.price.trim() !== ''} label={tm('form.chkPrice')} />}
            </ul>
          </div>
          <p className="hint">{tm('form.reviewFlow')}</p>
          {product ? (
            <p>
              <Link className="btn btn-secondary btn-sm" href={`/orgs/${orgId}/business/products/${product.id}/preview`} target="_blank">
                <ExternalLink size={16} aria-hidden="true" /> {tm('form.openPreview')}
              </Link>
            </p>
          ) : (
            <p className="hint">{tm('form.previewAfterSave')}</p>
          )}
        </section>
      </div>

      <div className="mk-foot">
        {busy ? (
          <p className="mk-busy" role="status" aria-live="polite">
            <span className="mk-spin" aria-hidden="true" /> {busy}
          </p>
        ) : null}
        {problem ? (
          <p className="message message-error" role="alert">
            <strong>{tm('form.partlySaved')} </strong>
            {problem}
          </p>
        ) : null}
        <FormMessage state={state.status === 'error' ? state : idle} />
        <div className="btn-row">
          <Submit intent="draft" kind="secondary" busy={locked}>
            {t('saveDraft')}
          </Submit>
          <Submit intent="submit" kind="primary" busy={locked}>
            {t('submit')}
          </Submit>
        </div>
      </div>
    </form>
  );
}

function CheckItem({ ok, label, soft = false }: { ok: boolean; label: string; soft?: boolean }) {
  const tm = useTranslations('mkt.form');
  return (
    <li data-ok={ok ? 'true' : 'false'}>
      <span className="mk-dot" aria-hidden="true">
        {ok ? <Check size={12} strokeWidth={3} /> : null}
      </span>
      <span>
        {label}
        <span className="sr"> – {ok ? tm('ok') : soft ? tm('recommended') : tm('required')}</span>
      </span>
      {!ok && soft ? <em className="mut">{tm('recommended')}</em> : null}
    </li>
  );
}

