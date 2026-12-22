import { createServerClient, type CookieOptions } from '@supabase/ssr';
import createIntlMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { isOversizedNonUpload } from './lib/body-guard';
import { buildCsp, newNonce, supabaseOriginFromEnv } from './lib/csp';
import { isAppLocale, LOCALE_ALT, LOCALE_COOKIE, resolveLocale } from './i18n/locales';
import { routing } from './i18n/routing';
import { sessionCookieOptions } from './lib/supabase/config';

const intl = createIntlMiddleware(routing);

type PendingCookie = { name: string; value: string; options: CookieOptions };

/**
 * 1) Supabase session refresh (validated with the Auth server via getUser; refreshed cookies are forwarded to the
 *    render of this same request and set on the response), 2) per-request CSP nonce, 3) next-intl locale routing.
 *
 * Request headers (CSP + x-nonce) can only be forwarded to the render through a rebuilt request, which is safe for
 * GET/HEAD. Mutations (server actions, POST) skip the rebuild: they return RSC payloads, not HTML documents.
 */
export default async function proxy(request: NextRequest) {
  // Refuse big bodies on everything except the upload pages (see src/lib/body-guard.ts).
  if (isOversizedNonUpload(request.method, request.headers.get('content-length'), request.nextUrl.pathname)) {
    return new Response(null, { status: 413 });
  }

  const nonce = newNonce();
  const csp = buildCsp({ nonce, isDev: process.env.NODE_ENV === 'development', supabaseOrigin: supabaseOriginFromEnv() });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('content-security-policy', csp);

  const pending: PendingCookie[] = [];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith('sb-'));
  if (url && key && hasSession) {
    const supabase = createServerClient(url, key, {
      cookieOptions: sessionCookieOptions(),
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          pending.push(...cookiesToSet);
        },
      },
    });
    await supabase.auth.getUser();
  }

  const forward = request.method === 'GET' || request.method === 'HEAD';
  let source: NextRequest = request;
  if (forward) {
    if (pending.length) {
      // Same-request visibility of refreshed tokens: merge them into the cookie header handed to the render.
      const jar = new Map(request.cookies.getAll().map((c) => [c.name, c.value]));
      for (const c of pending) {
        if (c.value) jar.set(c.name, c.value);
        else jar.delete(c.name);
      }
      headers.set('cookie', [...jar].map(([n, v]) => `${n}=${v}`).join('; '));
    }
    source = new NextRequest(request.url, { headers, method: request.method });
  }

  // A URL with no language prefix opens in the visitor's saved language (cookie) or Bahasa Melayu; an explicit /xx/ prefix always wins.
  const first = request.nextUrl.pathname.split('/')[1] ?? '';
  const unprefixed = !isAppLocale(first);
  const chosen = unprefixed ? resolveLocale({ cookie: request.cookies.get(LOCALE_COOKIE)?.value }) : null;
  const response =
    unprefixed && chosen
      ? NextResponse.redirect(new URL(`/${chosen}${request.nextUrl.pathname === '/' ? '' : request.nextUrl.pathname}${request.nextUrl.search}`, request.url))
      : intl(source);
  for (const c of pending) response.cookies.set(c.name, c.value, c.options as Parameters<typeof response.cookies.set>[2]);
  response.headers.set('Content-Security-Policy', csp);
  const path = request.nextUrl.pathname;
  const privatePath = new RegExp(`^/(?:${LOCALE_ALT})/(?:account|admin|orgs|enquiries|orders|deals|notifications|invite|mfa|reset-password)(?:/|$)`).test(path)
    || new RegExp(`^/(?:${LOCALE_ALT})/business-help/(?:find|saved|settings)(?:/|$)`).test(path);
  if (privatePath) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

export const config = {
  // Skip API routes, the auth callback (outside the locale prefix), Next internals and files with a dot.
  matcher: '/((?!api|auth|trpc|_next|_vercel|.*\\..*).*)',
};
