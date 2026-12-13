import { countryName } from './countries';

export interface Place {
  district?: string | null;
  state?: string | null;
  region?: string | null;
  country?: string | null;
}

/** "Petaling, Selangor" in Malaysia; "Little India, Central Region, Singapore" elsewhere. Never a street address. */
export function placeText(locale: string, p: Place): string {
  const abroad = p.country && p.country !== 'MY' ? p.country : null;
  return [p.district, abroad ? p.region : p.state, abroad ? countryName(locale, abroad) : null].filter(Boolean).join(', ');
}
