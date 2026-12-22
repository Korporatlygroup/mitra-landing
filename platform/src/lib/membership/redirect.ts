import { isPlanKey, MEMBERSHIP_SETTINGS_PATH, type PlanKey } from './plans';

/** The locale-less path a chosen plan leads to after sign-up/sign-in. Only an allow-listed plan key is ever put in the URL. */
export function membershipLanding(locale: string, plan: PlanKey): string {
  return `/${locale}${MEMBERSHIP_SETTINGS_PATH}?plan=${plan}`;
}

/**
 * The link behind a plan button. Signed out: registration with `next` set to the membership page (the existing, validated
 * `next` handling in sign-up, sign-in and the auth callback returns the person there). Signed in: straight to the page.
 * Standard is not purchasable yet, so it goes to the existing register-interest form.
 */
export function planHref(plan: PlanKey, signedIn: boolean, locale: string): string {
  if (plan === 'standard') return `/express-interest?plan=standard`;
  const target = membershipLanding(locale, plan);
  return signedIn ? MEMBERSHIP_SETTINGS_PATH + `?plan=${plan}` : `/signup?next=${encodeURIComponent(target)}`;
}

/** Reads a `plan` query value defensively: anything not on the allow-list is ignored. */
export function parsePlan(v: string | string[] | undefined): PlanKey | null {
  const s = Array.isArray(v) ? v[0] : v;
  return isPlanKey(s) ? s : null;
}
