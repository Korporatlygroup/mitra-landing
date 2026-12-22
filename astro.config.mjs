import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import site from './content/site.json' with { type: 'json' };

// The directory preview reads the app's public businesses feed in the browser (connect-src) and shows approved business images (img-src).
const appOrigin = process.env.PUBLIC_INOK_DIRECTORY_URL ? new URL(process.env.PUBLIC_INOK_DIRECTORY_URL).origin : site.app.origin;

// Every file under public/, listed once here (resolved from this file, not the working directory) and
// baked into the build as __PUBLIC_FILES__. src/lib/media.ts uses it to decide real file vs placeholder,
// so the result doesn't depend on the host's build cwd or runtime (Cloudflare, Vercel, ...).
// In dev, restart the server after adding media.
const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const publicFiles = fs
  .readdirSync(publicDir, { recursive: true, withFileTypes: true })
  .filter((d) => d.isFile())
  .map((d) => path.relative(publicDir, path.join(d.parentPath ?? d.path, d.name)).split(path.sep).join('/'));

// Static output. Set `site` once hosting is decided (geta.com.my / korporatlygroup.com / standalone).
export default defineConfig({
  output: 'static',
  // Bahasa Melayu is the default and lives at "/"; English, Tamil and Simplified Chinese live under /en/, /ta/ and /zh-Hans/.
  i18n: { defaultLocale: 'ms', locales: ['ms', 'en', 'ta', 'zh-Hans'], routing: { prefixDefaultLocale: false } },
  vite: {
    define: { __PUBLIC_FILES__: JSON.stringify(publicFiles) },
    // Emit every asset (incl. small font subsets) as a file rather than a data: URI, so font-src stays 'self'.
    build: { assetsInlineLimit: 0 },
  },
  // Content-Security-Policy as a <meta> tag: Astro hashes every bundled/inline script and style.
  // Everything is self-hosted (fonts, media), so only 'self' is allowed. Headers a <meta> tag
  // can't carry (frame-ancestors, HSTS, ...) are set by the host: see vercel.json and public/_headers.
  security: {
    csp: {
      algorithm: 'SHA-256',
      directives: [
        "default-src 'self'",
        `img-src 'self' data: ${appOrigin}`,
        "font-src 'self'",
        "media-src 'self'",
        `connect-src 'self' ${appOrigin}`,
        "object-src 'none'",
        "base-uri 'self'",
        // Add the enquiry-form host here once contact.formAction is set.
        "form-action 'self'",
        'upgrade-insecure-requests',
      ],
      // Reveal delays are inline style="--d:…" attributes: CSS custom properties only, no script.
      styleDirective: { resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }] },
    },
  },
});
