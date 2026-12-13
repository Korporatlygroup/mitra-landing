import type { LegalDocument, LegalSlug } from '@/lib/legal';
import { complaints as complaintsEn } from './en/complaints';
import { cookies as cookiesEn } from './en/cookies';
import { governmentDisclaimer as govEn } from './en/government-disclaimer';
import { marketplacePolicy as marketEn } from './en/marketplace-policy';
import { privacy as privacyEn } from './en/privacy';
import { terms as termsEn } from './en/terms';
import { complaints as complaintsMs } from './ms/complaints';
import { cookies as cookiesMs } from './ms/cookies';
import { governmentDisclaimer as govMs } from './ms/government-disclaimer';
import { marketplacePolicy as marketMs } from './ms/marketplace-policy';
import { privacy as privacyMs } from './ms/privacy';
import { terms as termsMs } from './ms/terms';
import { complaints as complaintsTa } from './ta/complaints';
import { cookies as cookiesTa } from './ta/cookies';
import { governmentDisclaimer as govTa } from './ta/government-disclaimer';
import { marketplacePolicy as marketTa } from './ta/marketplace-policy';
import { privacy as privacyTa } from './ta/privacy';
import { terms as termsTa } from './ta/terms';

export const LEGAL_CONTENT: Record<'en' | 'ms' | 'ta', Record<LegalSlug, LegalDocument>> = {
  en: { privacy: privacyEn, terms: termsEn, 'marketplace-policy': marketEn, cookies: cookiesEn, 'government-disclaimer': govEn, complaints: complaintsEn },
  ms: { privacy: privacyMs, terms: termsMs, 'marketplace-policy': marketMs, cookies: cookiesMs, 'government-disclaimer': govMs, complaints: complaintsMs },
  ta: { privacy: privacyTa, terms: termsTa, 'marketplace-policy': marketTa, cookies: cookiesTa, 'government-disclaimer': govTa, complaints: complaintsTa },
};

export function getLegalContent(locale: string, slug: LegalSlug): LegalDocument {
  return LEGAL_CONTENT[locale === 'ms' || locale === 'ta' ? locale : 'en'][slug];
}
