import en from '../../messages/en.json';
import ta from '../../messages/ta.json';
import ms from '../../messages/ms.json';
import enPartner from '../../messages/p5/partner.en.json';
import taPartner from '../../messages/p5/partner.ta.json';
import msPartner from '../../messages/p5/partner.ms.json';
import enBuyer from '../../messages/p5/buyer.en.json';
import taBuyer from '../../messages/p5/buyer.ta.json';
import msBuyer from '../../messages/p5/buyer.ms.json';
import enAdmin from '../../messages/p5/admin.en.json';
import taAdmin from '../../messages/p5/admin.ta.json';
import msAdmin from '../../messages/p5/admin.ms.json';
import enRd from '../../messages/rd/rd.en.json';
import taRd from '../../messages/rd/rd.ta.json';
import msRd from '../../messages/rd/rd.ms.json';
import enP7User from '../../messages/p7/user.en.json';
import taP7User from '../../messages/p7/user.ta.json';
import msP7User from '../../messages/p7/user.ms.json';
import enP7Admin from '../../messages/p7/admin.en.json';
import taP7Admin from '../../messages/p7/admin.ta.json';
import msP7Admin from '../../messages/p7/admin.ms.json';
import enCommon from '../../messages/p5/common.en.json';
import taCommon from '../../messages/p5/common.ta.json';
import msCommon from '../../messages/p5/common.ms.json';
import enSourcing from '../../messages/p6/en.json';
import taSourcing from '../../messages/p6/ta.json';
import msSourcing from '../../messages/p6/ms.json';
import enDeals from '../../messages/deals/en.json';
import taDeals from '../../messages/deals/ta.json';
import msDeals from '../../messages/deals/ms.json';
import enMatch from '../../messages/match/en.json';
import taMatch from '../../messages/match/ta.json';
import msMatch from '../../messages/match/ms.json';
import enWork from '../../messages/work/en.json';
import taWork from '../../messages/work/ta.json';
import msWork from '../../messages/work/ms.json';
import enAdminUx from '../../messages/adminux/en.json';
import taAdminUx from '../../messages/adminux/ta.json';
import msAdminUx from '../../messages/adminux/ms.json';
import zhAdminUx from '../../messages/adminux/zh-Hans.json';
import enGov from '../../messages/gov/en.json';
import taGov from '../../messages/gov/ta.json';
import msGov from '../../messages/gov/ms.json';
import enMember from '../../messages/member/en.json';
import taMember from '../../messages/member/ta.json';
import msMember from '../../messages/member/ms.json';
import enPublic from '../../messages/public/en.json';
import taPublic from '../../messages/public/ta.json';
import msPublic from '../../messages/public/ms.json';
import zhPublic from '../../messages/public/zh-Hans.json';
import enMembership from '../../messages/membership/en.json';
import taMembership from '../../messages/membership/ta.json';
import msMembership from '../../messages/membership/ms.json';
import zhMembership from '../../messages/membership/zh-Hans.json';
import enReg from '../../messages/reg/en.json';
import taReg from '../../messages/reg/ta.json';
import msReg from '../../messages/reg/ms.json';
import zhHans from '../../messages/zh-Hans.json';
import zhGaps from '../../messages/zh-Hans.gaps.json';
import zhPartner from '../../messages/p5/partner.zh-Hans.json';
import zhBuyer from '../../messages/p5/buyer.zh-Hans.json';
import zhCommon from '../../messages/p5/common.zh-Hans.json';
import zhSourcing from '../../messages/p6/zh-Hans.json';
import zhRd from '../../messages/rd/rd.zh-Hans.json';
import zhP7User from '../../messages/p7/user.zh-Hans.json';
import zhDeals from '../../messages/deals/zh-Hans.json';
import zhMatch from '../../messages/match/zh-Hans.json';
import zhWork from '../../messages/work/zh-Hans.json';
import zhGov from '../../messages/gov/zh-Hans.json';
import enDirx from '../../messages/dirx/en.json';
import taDirx from '../../messages/dirx/ta.json';
import msDirx from '../../messages/dirx/ms.json';
import zhDirx from '../../messages/dirx/zh-Hans.json';
import enPosts from '../../messages/posts/en.json';
import taPosts from '../../messages/posts/ta.json';
import msPosts from '../../messages/posts/ms.json';
import zhPosts from '../../messages/posts/zh-Hans.json';
import enPostsView from '../../messages/postsview/en.json';
import enFeed from '../../messages/feed/en.json';
import enSocial from '../../messages/social/en.json';
import taPostsView from '../../messages/postsview/ta.json';
import taFeed from '../../messages/feed/ta.json';
import taSocial from '../../messages/social/ta.json';
import msPostsView from '../../messages/postsview/ms.json';
import msFeed from '../../messages/feed/ms.json';
import msSocial from '../../messages/social/ms.json';
import zhPostsView from '../../messages/postsview/zh-Hans.json';
import zhFeed from '../../messages/feed/zh-Hans.json';
import zhSocial from '../../messages/social/zh-Hans.json';
import enSupport from '../../messages/support/en.json';
import taSupport from '../../messages/support/ta.json';
import msSupport from '../../messages/support/ms.json';
import zhSupport from '../../messages/support/zh-Hans.json';
import enMail from '../../messages/mail/en.json';
import taMail from '../../messages/mail/ta.json';
import msMail from '../../messages/mail/ms.json';
import zhMail from '../../messages/mail/zh-Hans.json';
import enMkt from '../../messages/mkt/en.json';
import taMkt from '../../messages/mkt/ta.json';
import msMkt from '../../messages/mkt/ms.json';
import zhMkt from '../../messages/mkt/zh-Hans.json';

// Phase 5 strings live in messages/p5/<area>.<locale>.json (top-level namespaces p5partner, p5buyer, p5admin, p5common) so that
// several people can work on them at once. They are merged here, once, for the app, the unit tests and (by file read) the browser tests.
type Tree = Record<string, unknown>;
const isTree = (v: unknown): v is Tree => typeof v === 'object' && v !== null && !Array.isArray(v);
// Deep merge: an area file may extend a shared namespace (the Phase 5 common file adds its keys to `errors`).
const merge = (...parts: Tree[]): Tree => {
  const out: Tree = {};
  for (const part of parts) {
    for (const [k, v] of Object.entries(part)) {
      const cur = out[k];
      out[k] = isTree(cur) && isTree(v) ? merge(cur, v) : v;
    }
  }
  return out;
};

const BASE_MESSAGES = {
  en: merge(en, enPartner, enBuyer, enAdmin, enCommon, enSourcing, enRd, enP7User, enP7Admin, enDeals, enMatch, enWork, enGov, enMember, enPublic, enMembership, enReg, enAdminUx, enDirx, enMkt, enPosts, enPostsView, enFeed, enSocial, enSupport, enMail),
  ta: merge(ta, taPartner, taBuyer, taAdmin, taCommon, taSourcing, taRd, taP7User, taP7Admin, taDeals, taMatch, taWork, taGov, taMember, taPublic, taMembership, taReg, taAdminUx, taDirx, taMkt, taPosts, taPostsView, taFeed, taSocial, taSupport, taMail),
  ms: merge(ms, msPartner, msBuyer, msAdmin, msCommon, msSourcing, msRd, msP7User, msP7Admin, msDeals, msMatch, msWork, msGov, msMember, msPublic, msMembership, msReg, msAdminUx, msDirx, msMkt, msPosts, msPostsView, msFeed, msSocial, msSupport, msMail),
} as const;

// Simplified Chinese: translated user-facing namespaces over the English tree, so any key not yet translated (admin screens) falls back to English.
const ENGLISH = BASE_MESSAGES.en as Tree;
const ZH_HANS_ONLY = merge(zhHans, zhPartner, zhBuyer, zhCommon, zhSourcing, zhRd, zhP7User, zhDeals, zhMatch, zhWork, zhGov, zhMembership, zhGaps, zhPublic, zhAdminUx, zhDirx, zhMkt, zhPosts, zhPostsView, zhFeed, zhSocial, zhSupport, zhMail);
const ZH_HANS = merge(ENGLISH, ZH_HANS_ONLY);
export const MESSAGES = { ...BASE_MESSAGES, 'zh-Hans': ZH_HANS } as { en: Tree; ta: Tree; ms: Tree; 'zh-Hans': Tree };

/** The locale trees WITHOUT the English fallback: used by tests/unit/message-parity.test.ts to find keys a language has not translated. */
export const RAW_MESSAGES = { ...BASE_MESSAGES, 'zh-Hans': ZH_HANS_ONLY } as { en: Tree; ta: Tree; ms: Tree; 'zh-Hans': Tree };

export type Locale = keyof typeof MESSAGES;
export const messagesFor = (locale: Locale): Tree => MESSAGES[locale];
