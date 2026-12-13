/**
 * Where a customer request is to be delivered, and its budget, as shown on screen. No imports from the server, so client
 * components can use the lists cheaply. The database holds the same region and currency lists and is the authority.
 */
import { countryName } from './countries';

/** India's states and union territories, spelled as the database stores them (private.valid_region). */
export const IN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir', 'Jharkhand',
  'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha',
  'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
] as const;

/** Currencies a budget can be given in (private.valid_request_currency). Nothing is converted between them. */
export const REQUEST_CURRENCIES = [
  'MYR', 'INR', 'USD', 'SGD', 'EUR', 'GBP', 'AUD', 'AED', 'CNY', 'JPY', 'IDR', 'THB', 'LKR', 'SAR', 'BND', 'HKD', 'VND', 'BDT', 'CAD', 'CHF', 'NZD', 'KRW',
] as const;

export interface RequestPlace {
  target_country?: string | null;
  target_state?: string | null;
  target_region?: string | null;
  target_district?: string | null;
}

/** "Subang Jaya, Selangor" for Malaysia; "Chennai, Tamil Nadu, India" elsewhere. */
export function deliveryPlace(locale: string, r: RequestPlace): string {
  const abroad = r.target_country && r.target_country !== 'MY' ? countryName(locale, r.target_country) : null;
  return [r.target_district, abroad ? r.target_region : r.target_state, abroad].filter(Boolean).join(', ');
}

/** "RM 100 - 200" in ringgit, "INR 100 - 200" otherwise; null when no budget was given. */
export function budgetText(currency: string | null | undefined, min: number | string | null | undefined, max: number | string | null | undefined): string | null {
  if (min == null && max == null) return null;
  const prefix = !currency || currency === 'MYR' ? 'RM' : currency;
  return `${prefix} ${min ?? '?'} - ${max ?? '?'}`;
}

/** The category name, with the buyer's own words after it for "Other". */
export const categoryLabel = (name: string, custom: string | null | undefined): string => (custom ? `${name}: ${custom}` : name);
