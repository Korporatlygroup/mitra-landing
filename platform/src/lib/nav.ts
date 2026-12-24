/**
 * The signed-in navigation model: side-menu groups, phone tab bar and the Create menu, built from the workspace context.
 * Pure (no I/O) so the grouping and permission rules are unit tested. The database still enforces every permission;
 * these flags only decide what the menu offers.
 *
 * Decisions (recorded here):
 * - The side menu has one "Work" entry. Buying, selling, sourcing, requests, messages, quotations and orders are its sections,
 *   shown as a second row of tabs on those pages (`work`), so each destination is listed once.
 * - "Buy on INOK" is the existing Find a business page (/directory, which also covers /search). There is no separate buying page.
 * - Selling: in a business workspace it is "Find customers" (the seller's request inbox). Otherwise it is "Sell on INOK": the person's
 *   business if they have one, else the /list-your-business start.
 * - Partners keep their own Work group (buyer requests); the deal pages they can open still get the shared tabs.
 */

export type NavIcon =
  | 'home' | 'bell' | 'search' | 'store' | 'list' | 'box' | 'message' | 'target' | 'eye' | 'shield' | 'users'
  | 'bookmark' | 'news' | 'settings' | 'help' | 'board' | 'upload' | 'check' | 'plus' | 'file' | 'menu';

export interface NavItem {
  key: string;
  href: string;
  icon: NavIcon;
  label: string;
  /** Locale-less path prefixes that mark this item as the current page. */
  match: string[];
  exact?: boolean;
  count?: number;
}
export interface NavGroup {
  key: 'overview' | 'work' | 'business' | 'support' | 'account' | 'admin';
  label: string;
  items: NavItem[];
}
export interface NavTab {
  key: string;
  href: string;
  icon: NavIcon;
  label: string;
  match: string[];
  exact?: boolean;
}
export interface CreateEntry {
  key: string;
  href: string;
  icon: NavIcon;
  title: string;
  sub: string;
}

export interface NavInput {
  kind: 'business' | 'partner' | 'buyer';
  /** Active organisation (null for a person with no organisation yet). */
  orgId: string | null;
  /** A business the person belongs to (used for "Sell on INOK" while working as a buyer). */
  businessOrgId: string | null;
  canReadVerification: boolean;
  isStaff: boolean;
  unread: number;
  newRequests: number;
}

/** Translation lookup; keys are listed in NAV_LABEL_KEYS so a unit test can check every one exists in every language. */
export type Lookup = (key: string) => string;

export const NAV_LABEL_KEYS = [
  'ws.menu.sMain', 'deals.nav.work', 'ws.menu.sBusiness', 'ws.menu.sSupport', 'ws.menu.sAccount', 'ws.menu.sAdmin',
  'ws.menu.home', 'ws.menu.notifications', 'uiNav.buyOnInok', 'ws.menu.sellOnInok', 'deals.nav.findCustomers',
  'work.tabsLabel', 'deals.tabOverview', 'work.tabs.wholesale', 'work.tabs.india', 'work.tabs.post', 'work.tabs.requests', 'work.tabs.messages', 'work.tabs.quotations', 'deals.tabOrders',
  'deals.nav.businessDetails', 'ws.menu.profileEdit', 'ws.menu.listing', 'ws.menu.products', 'ws.menu.posts', 'ws.menu.verification', 'ws.menu.team',
  'ws.menu.matches', 'ws.menu.govHelp', 'ws.menu.savedAssistance', 'ws.menu.news', 'ws.menu.settings', 'ws.menu.helpComplaints', 'ws.menu.helpGuides',
  'p5partner.nav.requests', 'p5partner.nav.catalogue', 'p5partner.nav.suppliers', 'p5partner.nav.products', 'p5partner.nav.import',
  'ws.menu.adminConsole', 'ws.menu.adminReviews', 'ws.menu.adminListings', 'ws.menu.adminDuplicates', 'ws.menu.adminProgrammes', 'ws.menu.adminNews', 'ws.menu.adminUsers', 'ws.menu.adminAudit',
  'ws.tabHome', 'uiNav.tabBuy', 'uiNav.tabSell', 'ws.tabMessages', 'ws.tabProducts', 'p5partner.nav.requestsShort',
  'uiNav.create.post', 'uiNav.create.postSub', 'uiNav.create.product', 'uiNav.create.productSub', 'uiNav.create.request', 'uiNav.create.requestSub', 'uiNav.create.quote', 'uiNav.create.quoteSub',
  'uiNav.create.supplier', 'uiNav.create.supplierSub', 'uiNav.create.partnerProductSub', 'uiNav.create.business', 'uiNav.create.businessSub',
] as const;

/** Pages that belong to "Work" whatever the role (the seller pages are added per organisation). */
export const WORK_MATCH = ['/deals', '/enquiries', '/orders', '/requests', '/sourcing', '/catalogue', '/directory', '/search'];

export interface WorkTab {
  key: 'overview' | 'buy' | 'customers' | 'sell' | 'wholesale' | 'india' | 'post' | 'requests' | 'messages' | 'quotations' | 'orders';
  href: string;
  label: string;
  match: string[];
  count?: number;
}

/**
 * The tab to mark in the Work tabs, or null when the tabs do not belong on this page: pages outside Work, and single records
 * (a conversation, a quotation, a request, a product, a business profile), which have their own way back.
 */
export function workTabKey(path: string, work: WorkTab[]): WorkTab['key'] | null {
  const rest = path.replace(/^\/orgs\/[^/]+/, '');
  if (rest.split('/').some((p) => UUID.test(p)) || /^\/directory\/./.test(path)) return null;
  return currentKey(path, work) as WorkTab['key'] | null;
}

export function buildNav(i: NavInput, t: Lookup): { groups: NavGroup[]; tabs: NavTab[]; create: CreateEntry[]; work: WorkTab[] } {
  const base = i.orgId ? `/orgs/${i.orgId}` : '';
  const bb = `${base}/business`;
  const pb = `${base}/partner`;
  const isBiz = i.kind === 'business' && Boolean(i.orgId);
  const isPartner = i.kind === 'partner' && Boolean(i.orgId);
  const unread = i.unread > 0 ? i.unread : undefined;

  const overview: NavGroup = {
    key: 'overview',
    label: t('ws.menu.sMain'),
    items: [
      { key: 'home', href: '/', icon: 'home', label: t('ws.menu.home'), match: [], exact: true },
      { key: 'notifications', href: '/notifications', icon: 'bell', label: t('ws.menu.notifications'), match: ['/notifications'], count: unread },
    ],
  };

  const buy: NavItem = { key: 'buy', href: '/directory', icon: 'search', label: t('uiNav.buyOnInok'), match: ['/directory', '/search'] };
  const findCustomers = (orgBase: string): NavItem => ({
    key: 'customers', href: `${orgBase}/business/requests`, icon: 'list', label: t('deals.nav.findCustomers'), match: [`${orgBase}/business/requests`, `${orgBase}/business/leads`],
  });
  // Sell on INOK while working as a buyer: the person's business if they have one, otherwise the "list your business" start.
  const sell: NavItem = i.businessOrgId
    ? { key: 'sell', href: `/orgs/${i.businessOrgId}/business/requests`, icon: 'store', label: t('ws.menu.sellOnInok'), match: [] }
    : { key: 'sell', href: '/list-your-business', icon: 'store', label: t('ws.menu.sellOnInok'), match: ['/list-your-business', '/orgs/new'] };

  // The sections of Work: the same list for the side-menu entry and the tabs above each page.
  const tab = (key: WorkTab['key'], href: string, label: string, match: string[] = [href], count?: number): WorkTab => ({ key, href, label: t(label), match, count });
  const selling: WorkTab = isBiz
    ? tab('customers', `${base}/business/requests`, 'deals.nav.findCustomers', findCustomers(base).match, i.newRequests > 0 ? i.newRequests : undefined)
    : tab('sell', sell.href, 'ws.menu.sellOnInok', sell.match);
  const overviewTab = tab('overview', '/deals', 'deals.tabOverview');
  const wholesaleTab = tab('wholesale', '/sourcing', 'work.tabs.wholesale');
  const requestsTab = tab('requests', '/requests', 'work.tabs.requests');
  const dealTabs: WorkTab[] = [
    tab('messages', '/enquiries', 'work.tabs.messages'),
    tab('quotations', '/enquiries/quotation', 'work.tabs.quotations'),
    tab('orders', '/orders', 'deals.tabOrders'),
  ];
  const workTabs: WorkTab[] = isPartner
    ? [overviewTab, wholesaleTab, requestsTab, ...dealTabs]
    : [overviewTab, tab('buy', '/directory', 'uiNav.buyOnInok', buy.match), selling, wholesaleTab, tab('india', '/catalogue', 'work.tabs.india'), tab('post', '/requests/new', 'work.tabs.post'), requestsTab, ...dealTabs];

  const team: NavItem | null = i.orgId ? { key: 'team', href: `${base}/members`, icon: 'users', label: t('ws.menu.team'), match: [`${base}/members`] } : null;

  let work: NavGroup = { key: 'work', label: t('deals.nav.work'), items: [] };
  let mine: NavGroup;
  if (!isPartner) {
    overview.items.splice(1, 0, {
      key: 'work', href: '/deals', icon: 'message', label: t('deals.nav.work'),
      match: [...WORK_MATCH, ...selling.match], count: selling.count,
    });
  }
  if (isBiz) {
    mine = {
      key: 'business',
      label: t('ws.menu.sBusiness'),
      items: [
        { key: 'b360', href: `${bb}/360`, icon: 'target', label: t('deals.nav.businessDetails'), match: [`${bb}/360`] },
        // Business profile is the public page editor (/listing); the business home (exact) and set-up steps also mark it.
        { key: 'profile', href: `${bb}/listing`, icon: 'store', label: t('ws.menu.profileEdit'), match: [`=${bb}`, `${bb}/listing`, `${bb}/onboarding`, `${bb}/quickstart`] },
        // Manage listings is the listings page from uiux/business (/listings, with its preview); it exists after that branch is merged.
        { key: 'listing', href: `${bb}/listings`, icon: 'eye', label: t('ws.menu.listing'), match: [`${bb}/listings`, `${bb}/preview`] },
        { key: 'products', href: `${bb}/products`, icon: 'box', label: t('ws.menu.products'), match: [`${bb}/products`] },
        { key: 'posts', href: `${bb}/posts`, icon: 'news', label: t('ws.menu.posts'), match: [`${bb}/posts`] },
        ...(i.canReadVerification ? [{ key: 'verification', href: `${bb}/verification`, icon: 'shield' as const, label: t('ws.menu.verification'), match: [`${bb}/verification`] }] : []),
        ...(team ? [team] : []),
      ],
    };
  } else if (isPartner) {
    work = {
      key: 'work',
      label: t('deals.nav.work'),
      items: [{ key: 'prequests', href: `${pb}/requests`, icon: 'board', label: t('p5partner.nav.requests'), match: [`${pb}/requests`, `${pb}/sourcing`] }],
    };
    mine = {
      key: 'business',
      label: t('p5partner.nav.catalogue'),
      items: [
        { key: 'suppliers', href: `${pb}/suppliers`, icon: 'store', label: t('p5partner.nav.suppliers'), match: [`${pb}/suppliers`] },
        { key: 'pproducts', href: `${pb}/products`, icon: 'box', label: t('p5partner.nav.products'), match: [`${pb}/products`] },
        { key: 'import', href: `${pb}/import`, icon: 'upload', label: t('p5partner.nav.import'), match: [`${pb}/import`] },
        ...(team ? [team] : []),
      ],
    };
  } else {
    mine = { key: 'business', label: t('ws.menu.sBusiness'), items: team ? [team] : [] };
  }

  const support: NavGroup = {
    key: 'support',
    label: t('ws.menu.sSupport'),
    items: [
      { key: 'matches', href: '/business-help/find', icon: 'target', label: t('ws.menu.matches'), match: ['/business-help/find'] },
      { key: 'gov', href: '/business-help', icon: 'target', label: t('ws.menu.govHelp'), match: ['/business-help'], exact: true },
      { key: 'saved', href: '/business-help/saved', icon: 'bookmark', label: t('ws.menu.savedAssistance'), match: ['/business-help/saved'] },
      { key: 'news', href: '/news', icon: 'news', label: t('ws.menu.news'), match: ['/news'] },
    ],
  };
  const account: NavGroup = {
    key: 'account',
    label: t('ws.menu.sAccount'),
    items: [
      { key: 'settings', href: '/account', icon: 'settings', label: t('ws.menu.settings'), match: ['/account', '/business-help/settings', '/mfa'] },
      { key: 'help', href: '/support', icon: 'message', label: t('ws.menu.helpComplaints'), match: ['/support', '/complaints'] },
      { key: 'guides', href: '/help', icon: 'help', label: t('ws.menu.helpGuides'), match: ['/help'] },
    ],
  };
  const groups = [overview, work, mine, support, account].filter((g) => g.items.length > 0);
  if (i.isStaff) {
    groups.push({
      key: 'admin',
      label: t('ws.menu.sAdmin'),
      items: [
        { key: 'admin', href: '/admin', icon: 'shield', label: t('ws.menu.adminConsole'), match: [], exact: true },
        { key: 'adminReviews', href: '/admin/verification', icon: 'check', label: t('ws.menu.adminReviews'), match: ['/admin/verification'] },
        { key: 'adminListings', href: '/admin/listings', icon: 'store', label: t('ws.menu.adminListings'), match: ['/admin/listings'] },
        { key: 'adminDup', href: '/admin/duplicates', icon: 'users', label: t('ws.menu.adminDuplicates'), match: ['/admin/duplicates'] },
        { key: 'adminProg', href: '/admin/business-help', icon: 'target', label: t('ws.menu.adminProgrammes'), match: ['/admin/business-help'] },
        { key: 'adminNews', href: '/admin/news', icon: 'news', label: t('ws.menu.adminNews'), match: ['/admin/news'] },
        { key: 'adminUsers', href: '/admin/users', icon: 'users', label: t('ws.menu.adminUsers'), match: ['/admin/users'] },
        { key: 'adminAudit', href: '/admin/audit', icon: 'list', label: t('ws.menu.adminAudit'), match: ['/admin/audit'] },
      ],
    });
  }

  // Phone tab bar: Home plus quick access to buying, selling and messages; notifications stay one tap away in the top bar (bell with
  // the unread count) and everything else is in the drawer ("More").
  const home: NavTab = { key: 'home', href: '/', icon: 'home', label: t('ws.tabHome'), match: [], exact: true };
  let tabs: NavTab[];
  if (isPartner) {
    tabs = [
      home,
      { key: 'requests', href: `${pb}/requests`, icon: 'board', label: t('p5partner.nav.requestsShort'), match: [`${pb}/requests`, `${pb}/sourcing`] },
      { key: 'products', href: `${pb}/products`, icon: 'box', label: t('ws.tabProducts'), match: [`${pb}/products`] },
    ];
  } else {
    const sellTab = isBiz ? findCustomers(base) : sell;
    tabs = [
      home,
      { key: 'buy', href: '/directory', icon: 'search', label: t('uiNav.tabBuy'), match: buy.match },
      { key: 'sell', href: sellTab.href, icon: 'store', label: t('uiNav.tabSell'), match: sellTab.match },
      { key: 'messages', href: '/enquiries', icon: 'message', label: t('ws.tabMessages'), match: ['/enquiries'] },
    ];
  }

  // Create: only flows that already exist.
  const create: CreateEntry[] = isBiz
    ? [
        { key: 'post', href: `${bb}/posts?new=1`, icon: 'news', title: t('uiNav.create.post'), sub: t('uiNav.create.postSub') },
        { key: 'product', href: `${bb}/products?new=1`, icon: 'box', title: t('uiNav.create.product'), sub: t('uiNav.create.productSub') },
        { key: 'quote', href: `${bb}/requests`, icon: 'file', title: t('uiNav.create.quote'), sub: t('uiNav.create.quoteSub') },
        { key: 'request', href: '/requests/new', icon: 'board', title: t('uiNav.create.request'), sub: t('uiNav.create.requestSub') },
      ]
    : isPartner
      ? [
          { key: 'product', href: `${pb}/products/new`, icon: 'box', title: t('uiNav.create.product'), sub: t('uiNav.create.partnerProductSub') },
          { key: 'supplier', href: `${pb}/suppliers/new`, icon: 'store', title: t('uiNav.create.supplier'), sub: t('uiNav.create.supplierSub') },
        ]
      : [
          { key: 'request', href: '/requests/new', icon: 'board', title: t('uiNav.create.request'), sub: t('uiNav.create.requestSub') },
          ...(i.businessOrgId ? [] : [{ key: 'business', href: '/list-your-business', icon: 'store' as const, title: t('uiNav.create.business'), sub: t('uiNav.create.businessSub') }]),
        ];

  return { groups, tabs, create, work: workTabs };
}

/**
 * The single best item for `path`: the most specific match wins, so only one side-menu entry is marked current
 * (e.g. /business-help/saved marks Saved programmes, not Government assistance).
 */
export function currentKey(path: string, items: { key: string; href: string; match: string[]; exact?: boolean }[]): string | null {
  let best: { key: string; len: number } | null = null;
  for (const i of items) {
    const cands = i.exact ? [`=${i.href}`, ...i.match] : i.match;
    for (const c of cands) {
      // "=path" matches that page only; other entries match the page and everything below it.
      const m = c.startsWith('=') ? c.slice(1) : c;
      const hit = c.startsWith('=') ? path === m : path === m || path.startsWith(`${m}/`);
      if (hit && (!best || m.length > best.len)) best = { key: i.key, len: m.length };
    }
  }
  return best?.key ?? null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORG_HOME = (o: { id: string; type: string }) => (o.type === 'business' ? `/orgs/${o.id}/business` : o.type === 'partner' ? `/orgs/${o.id}/partner` : '/requests');

/**
 * Where to go after switching to organisation `to`, from the locale-less page `from`, keeping the person's place:
 * - an org page of the same kind keeps its section (/orgs/A/business/products -> /orgs/B/business/products), without record ids;
 * - a shared page stays (/deals, /notifications, /news ...), cut before the first record id (that record belongs to the old context);
 * - anything else (another kind of org page, admin, unknown input) opens the new organisation's home.
 */
export function switchTarget(from: string | null | undefined, to: { id: string; type: string }): string {
  const home = ORG_HOME(to);
  if (typeof from !== 'string' || !from.startsWith('/') || from.startsWith('//') || /[\\\s?#]/.test(from) || from.length > 300) return home;
  const parts = from.split('/').filter(Boolean);
  if (parts[0] === 'admin' || parts.some((p) => p === '..' || p === '.')) return home;
  if (parts[0] === 'orgs') {
    const area = parts[2];
    if (area === 'members') return `/orgs/${to.id}/members`;
    if (!area || area !== (to.type === 'business' ? 'business' : to.type === 'partner' ? 'partner' : '')) return home;
    const section = parts[3];
    if (!section || UUID.test(section) || section === 'onboarding') return `/orgs/${to.id}/${area}`;
    return `/orgs/${to.id}/${area}/${section}`;
  }
  const firstId = parts.findIndex((p) => UUID.test(p));
  if (firstId === 0) return home;
  // A record page (/enquiries/<id>, /enquiries/quotation/<id>, /orders/<id>) goes back to its list: the record may belong to the old organisation.
  return `/${(firstId === -1 ? parts : parts.slice(0, 1)).join('/')}`;
}
