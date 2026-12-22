import site from '../../content/site.json';
import { getMedia, url } from './media';
import type { Site } from './site';

export type Part = { src: string; poster?: string; alt: string; w: number; h: number };

/** Resolve media ids to playable video parts, skipping any whose file isn't in public/. */
export const videoParts = (ids: readonly string[], fallback = { w: 1280, h: 720 }, locale?: string): Part[] =>
  ids
    .map((id) => getMedia(id, locale))
    .filter((m) => m.available && m.item)
    .map((m) => ({
      src: url(m.item!.file!),
      poster: m.hasPoster && m.item!.poster ? url(m.item!.poster) : undefined,
      alt: m.item!.alt,
      w: m.item!.w ?? fallback.w,
      h: m.item!.h ?? fallback.h,
    }));

/** Interview films whose file exists in public/. */
export const readyInterviews = site.interviews.items.filter((i) => getMedia(i.media).available);

/** Interview series (vertical episodes): only parts with a file; a series with none is dropped. */
export const readySeries = site.interviews.series
  .map((s) => ({ ...s, parts: videoParts(s.parts, { w: 540, h: 960 }) }))
  .filter((s) => s.parts.length > 0);

/** The same lists in one language (site = getSite(locale)): titles and text come from that language, availability does not change. */
export const readyInterviewsFor = (s: Site) => s.interviews.items.filter((i) => getMedia(i.media).available);
export const readySeriesFor = (s: Site, locale: string) =>
  s.interviews.series
    .map((x) => ({ ...x, parts: videoParts(x.parts, { w: 540, h: 960 }, locale) }))
    .filter((x) => x.parts.length > 0);

/** With no films and no series, the section and its nav link are hidden. */
export const showInterviews = readyInterviews.length > 0 || readySeries.length > 0;

/** Absolute URL into the INOK platform. */
export const appUrl = (path: string) => `${site.app.origin}${path}`;

/** Fills {name} placeholders in a translated string. */
export const fill = (text: string, vars: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));

type NavLink = { label: string; href: string; group?: string };

/** Absolute URL into the platform in a given language: the "/en/" entry paths in site.json are retargeted to /<locale>/. */
export const appUrlFor = (path: string, locale: string) => appUrl(path.replace(/^\/en(?=\/|$|\?)/, `/${locale}`));

/** Retargets a link that already points at the platform's English entry (https://app.inok.my/en...) to the visitor's language; other links are returned unchanged. */
export const localizeHref = (href: string, locale: string) =>
  href.startsWith(`${site.app.origin}/en`) ? appUrlFor(href.slice(site.app.origin.length), locale) : href;

/** Header navigation for one language (site = getSite(locale)). */
export function navModel(s: Site, locale: string) {
  const hidden = new Set([!showInterviews && '#interviews'].filter(Boolean));
  const sectionLinks = (s.nav as NavLink[]).filter((n) => n.href.startsWith('#') && !hidden.has(n.href));
  // Section links folded into a header menu (e.g. "Programme"), in site.json order.
  const navGroups = Object.entries(s.navGroups)
    .filter(([key]) => !key.startsWith('_'))
    .map(([key, g]) => ({ key, ...(g as { label: string; caption?: string }), links: sectionLinks.filter((n) => n.group === key) }))
    .filter((g) => g.links.length > 0);
  // Section links shown on their own (Partners, Contact).
  const navLinks = sectionLinks.filter((n) => !n.group);
  // Links into the platform. Absolute URLs: they must never take part in the in-page scroll spy (no data-spy).
  const appLinks = s.app.links.map((l) => ({
    label: l.label,
    short: (l as { short?: string }).short ?? l.label,
    href: appUrlFor(l.path, locale),
    featured: Boolean((l as { featured?: boolean }).featured),
  }));
  return {
    navGroups,
    navLinks,
    appLinks,
    signIn: { label: s.app.signIn.label, href: appUrlFor(s.app.signIn.path, locale) },
    listBusiness: { label: s.app.list.label, href: appUrlFor(s.app.list.path, locale) },
  };
}
