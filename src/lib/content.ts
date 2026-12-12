import site from '../../content/site.json';
import { getMedia, url } from './media';

export type Part = { src: string; poster?: string; alt: string; w: number; h: number };

/** Resolve media ids to playable video parts, skipping any whose file isn't in public/. */
export const videoParts = (ids: readonly string[], fallback = { w: 1280, h: 720 }): Part[] =>
  ids
    .map((id) => getMedia(id))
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

/** With no films and no series, the section and its nav link are hidden. */
export const showInterviews = readyInterviews.length > 0 || readySeries.length > 0;

/** Absolute URL into the INOK platform. */
export const appUrl = (path: string) => `${site.app.origin}${path}`;

type NavLink = { label: string; href: string; group?: string };

/** In-page section links, minus sections that are currently hidden. Only "#…" links take part in the scroll spy. */
const hidden = new Set([!showInterviews && '#interviews'].filter(Boolean));
const sectionLinks = (site.nav as NavLink[]).filter((n) => n.href.startsWith('#') && !hidden.has(n.href));

/** Section links folded into a header menu (e.g. "Programme"), in site.json order. */
export const navGroups = Object.entries(site.navGroups)
  .filter(([key]) => !key.startsWith('_'))
  .map(([key, g]) => ({ key, ...(g as { label: string; caption?: string }), links: sectionLinks.filter((n) => n.group === key) }))
  .filter((g) => g.links.length > 0);

/** Section links shown on their own (Partners, Contact). */
export const navLinks = sectionLinks.filter((n) => !n.group);

/** Links into the platform. Absolute URLs: they must never take part in the in-page scroll spy (no data-spy). */
export const appLinks = site.app.links.map((l) => ({
  label: l.label,
  short: (l as { short?: string }).short ?? l.label,
  href: appUrl(l.path),
  featured: Boolean((l as { featured?: boolean }).featured),
}));
export const signIn = { label: site.app.signIn.label, href: appUrl(site.app.signIn.path) };
export const listBusiness = { label: site.app.list.label, href: appUrl(site.app.list.path) };
