import type { APIRoute } from 'astro';
import { guides } from '../lib/guides';
import { LOCALES, DEFAULT_LOCALE, homePath } from '../lib/site';

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().slice(0, 10);
  const home = LOCALES.map((l) => `https://inok.my${homePath(l)}`);
  const alternates = LOCALES.map((l) => `<xhtml:link rel="alternate" hreflang="${l}" href="https://inok.my${homePath(l)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="https://inok.my${homePath(DEFAULT_LOCALE)}"/>`;
  const urls = [...home, `https://inok.my/guides/`, ...guides.map((guide) => `https://inok.my/guides/${guide.slug}`)];
  const xml = `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.map((url) => `<url><loc>${url}</loc><lastmod>${lastmod}</lastmod>${home.includes(url) ? alternates : ''}</url>`).join('')}</urlset>`;
  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
