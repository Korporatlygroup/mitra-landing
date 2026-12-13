/** Shared (client-safe) types and constants for business products and services. */
import type { CategoryRow } from '@/lib/category-ui';

export const PRODUCT_UNITS = ['piece', 'set', 'kg', 'hour', 'day', 'job'] as const;
export const PRODUCT_HALAL = ['not_specified', 'halal', 'non_halal'] as const;
export type ProductHalal = (typeof PRODUCT_HALAL)[number];
export type ProductStatus = 'draft' | 'in_review' | 'live' | 'changes_requested' | 'rejected' | 'archived';

export interface BizProduct {
  id: string;
  org_id: string;
  kind: 'product' | 'service';
  name: string;
  description: string | null;
  price_cents: number | null;
  unit: string | null;
  min_order: number | null;
  ask_for_quote: boolean;
  status: ProductStatus;
  /** The subcategory (business category); null on items added before categories. */
  category_id: string | null;
  category_other: string | null;
  halal_status: ProductHalal;
  business_categories?: { slug: string } | null;
  review_note: string | null;
  submitted_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface AdminBizProduct extends Omit<BizProduct, 'created_at' | 'updated_at' | 'category_id' | 'business_categories'> {
  category: CategoryRow | null;
  org_name: string;
}
