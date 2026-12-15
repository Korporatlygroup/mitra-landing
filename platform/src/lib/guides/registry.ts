/**
 * Product tours. A tour is a list of steps; a step names the page it lives on (null = stay) and the element to point at. Texts live in
 * messages (guide.step.<id>); the version is raised whenever steps change so progress is never mixed across versions.
 * Guidance never blocks and never writes anything: a tour only points at things.
 */
export type TourKey = 'owner-start' | 'member-start' | 'buyer-start' | 'partner-start';

export interface TourStep {
  id: string;
  /** Path without the language prefix; null keeps the current page. */
  route: string | null;
  /** CSS selector; null shows a centred note. A step whose element is missing is skipped. */
  target: string | null;
}
export interface TourDef {
  key: TourKey;
  version: number;
  /** Organisation the progress belongs to (null = the person's account). */
  orgId: string | null;
  steps: TourStep[];
}

const H1 = 'main h1';

export function tourFor(kind: 'business' | 'partner' | 'buyer', orgId: string | null, perms: ReadonlySet<string>): TourDef | null {
  if (kind === 'business' && orgId) {
    const b = `/orgs/${orgId}/business`;
    if (perms.has('business:edit') && perms.has('listing:publish')) {
      return {
        key: 'owner-start', version: 1, orgId,
        steps: [
          { id: 'checklist', route: '/', target: '[data-checklist]' },
          { id: 'quick', route: `${b}/quickstart`, target: '.quick' },
          { id: 'details', route: `${b}/360`, target: H1 },
          { id: 'listing', route: `${b}/listing`, target: H1 },
          { id: 'products', route: `${b}/products`, target: H1 },
          { id: 'customers', route: `${b}/requests`, target: H1 },
          { id: 'finish', route: null, target: null },
        ],
      };
    }
    return {
      key: 'member-start', version: 1, orgId,
      steps: [
        { id: 'home', route: '/', target: H1 },
        ...(perms.has('business:edit') ? [{ id: 'products', route: `${b}/products`, target: H1 }] : []),
        ...(perms.has('request:respond') ? [{ id: 'customers', route: `${b}/requests`, target: H1 }] : []),
        { id: 'members', route: `/orgs/${orgId}/members`, target: H1 },
        { id: 'finish', route: null, target: null },
      ],
    };
  }
  if (kind === 'partner' && orgId) {
    return { key: 'partner-start', version: 1, orgId, steps: [{ id: 'partner', route: `/orgs/${orgId}/partner`, target: H1 }, { id: 'finish', route: null, target: null }] };
  }
  return {
    key: 'buyer-start', version: 1, orgId: null,
    steps: [
      { id: 'search', route: '/', target: '.home-search' },
      { id: 'directory', route: '/directory', target: H1 },
      { id: 'requests', route: '/requests', target: H1 },
      { id: 'enquiries', route: '/enquiries', target: H1 },
      { id: 'finish', route: null, target: null },
    ],
  };
}

export const WELCOME_KEY = 'welcome';
export const WELCOME_VERSION = 1;

/** GUIDES_ENABLED=false switches all guidance off. "optin" (used by the browser tests) shows it only to browsers carrying the inok_guides=on cookie. */
export function guidesMode(env: string | undefined): 'on' | 'off' | 'optin' {
  return env === 'false' ? 'off' : env === 'optin' ? 'optin' : 'on';
}
