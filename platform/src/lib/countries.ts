/**
 * Countries: the 249 ISO 3166-1 alpha-2 codes. Names are never stored; they come from Intl.DisplayNames (CLDR data maintained with the
 * JavaScript engine), which covers English, Malay and Tamil in Node and in the Cloudflare Workers runtime, so no dataset dependency is needed.
 * The database holds the same list (private.valid_country); a unit test compares the two.
 */
export const COUNTRY_CODES: readonly string[] = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ ' +
  'OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'
).split(' ');

export const isCountry = (code: string): boolean => COUNTRY_CODES.includes(code);

export interface CountryOption {
  code: string;
  name: string;
  /** English name too, so that typing "India" works in every language. */
  en: string;
}

export function countryName(locale: string, code: string | null | undefined): string {
  if (!code) return '';
  return new Intl.DisplayNames([locale], { type: 'region' }).of(code) ?? code;
}

/** Every country in the reader's language, Malaysia first. Built on the server and passed to the picker, so both sides show the same names. */
export function countryOptions(locale: string): CountryOption[] {
  const local = new Intl.DisplayNames([locale], { type: 'region' });
  const en = new Intl.DisplayNames(['en'], { type: 'region' });
  const order = new Intl.Collator(locale);
  const all = COUNTRY_CODES.map((code) => ({ code, name: local.of(code) ?? code, en: en.of(code) ?? code }));
  return all.sort((a, b) => Number(b.code === 'MY') - Number(a.code === 'MY') || order.compare(a.name, b.name));
}
