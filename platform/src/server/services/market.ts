import { MARKET_PAGE_SIZE, type MarketCard, type MarketDetail, type MarketFilters } from '@/lib/market';
import { failFrom, ok, type Db, type Result } from './result';

export interface MarketGroup { slug: string; name_en: string; name_ms: string; name_ta: string; icon: string }
export interface MarketCategory { slug: string; name_en: string; name_ms: string | null; name_ta: string; group_slug: string; icon: string; halal_applicable: boolean; n: number }
export interface MarketResult { total: number; limit: number; offset: number; items: MarketCard[]; groups: MarketGroup[]; categories: MarketCategory[] }

/** One page of live items of published businesses. The database decides what is public; nothing is filtered here. */
export async function searchMarket(db: Db, f: MarketFilters): Promise<Result<MarketResult>> {
  const { data, error } = await db.rpc('market_search', {
    p_q: f.q ?? null,
    p_categories: f.categories.length ? f.categories : null,
    p_state: f.state ?? null,
    p_kind: f.kind ?? null,
    p_price: f.price ?? null,
    p_availability: f.availability ?? null,
    p_sort: f.sort ?? null,
    p_limit: MARKET_PAGE_SIZE,
    p_offset: (f.page - 1) * MARKET_PAGE_SIZE,
  });
  return error ? failFrom(error) : ok(data as MarketResult);
}

/** The public page of one item, or null when it is not public (unknown, not approved, business suspended). */
export async function getMarketProduct(db: Db, id: string): Promise<MarketDetail | null> {
  const { data, error } = await db.rpc('market_product', { p_id: id });
  return error || !data ? null : (data as MarketDetail);
}

export async function mySavedListings(db: Db): Promise<{ ids: string[]; items: MarketCard[] }> {
  const { data, error } = await db.rpc('market_my_saves');
  if (error || !data) return { ids: [], items: [] };
  return data as { ids: string[]; items: MarketCard[] };
}

export async function setListingSaved(db: Db, id: string, saved: boolean): Promise<Result<boolean>> {
  const { data, error } = await db.rpc('market_save', { p_product: id, p_saved: saved });
  return error ? failFrom(error) : ok(Boolean(data));
}

export async function removeProductPhoto(db: Db, orgId: string, productId: string, mediaId: string): Promise<Result<{ replaced_path: string | null; version: number }>> {
  const { data, error } = await db.rpc('biz_product_media_remove', { p_org: orgId, p_product: productId, p_media: mediaId });
  return error ? failFrom(error) : ok(data as { replaced_path: string | null; version: number });
}

export async function arrangeProductPhotos(db: Db, orgId: string, productId: string, items: { id: string; alt: string | null; cover: boolean }[]): Promise<Result<{ version: number; status: string }>> {
  const { data, error } = await db.rpc('biz_product_media_arrange', { p_org: orgId, p_product: productId, p_items: items });
  return error ? failFrom(error) : ok(data as { version: number; status: string });
}

export async function reorderBizProducts(db: Db, orgId: string, ids: string[]): Promise<Result<null>> {
  const { error } = await db.rpc('biz_products_reorder', { p_org: orgId, p_ids: ids });
  return error ? failFrom(error) : ok(null);
}
