/**
 * Per-request Content-Security-Policy (built in src/proxy.ts, following the Next.js 16 nonce guide).
 * Scripts: nonce + 'strict-dynamic', no 'unsafe-inline'. 'unsafe-eval' only in development.
 * Styles keep 'unsafe-inline': a nonce does not cover inline style="" attributes and Next/React may emit them;
 * inline styles cannot execute script, so this is an accepted, documented trade-off.
 */
export function buildCsp(opts: { nonce: string; isDev: boolean; supabaseOrigin: string }): string {
  const connect = ["'self'", opts.supabaseOrigin].filter(Boolean);
  if (opts.isDev) connect.push('ws:', 'wss:');
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${opts.nonce}' 'strict-dynamic'${opts.isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    // blob: is the preview of a photo the person just picked in the message box; it exists only in their own browser tab.
    ['img-src', "'self'", 'data:', 'blob:', opts.supabaseOrigin].filter(Boolean).join(' '),
    "font-src 'self'",
    // Videos on business posts come from storage through a redirect; blob: is the composer's local preview.
    ['media-src', "'self'", 'blob:', opts.supabaseOrigin].filter(Boolean).join(' '),
    // Videos load only after the reader presses play (components/insights/VideoEmbed).
    'frame-src https://www.youtube-nocookie.com',
    `connect-src ${connect.join(' ')}`,
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

export function supabaseOriginFromEnv(url = process.env.NEXT_PUBLIC_SUPABASE_URL): string {
  try {
    return new URL(url ?? '').origin;
  } catch {
    return '';
  }
}

export function newNonce(): string {
  return btoa(crypto.randomUUID());
}
