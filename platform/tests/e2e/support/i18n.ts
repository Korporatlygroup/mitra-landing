import fs from 'node:fs';
import path from 'node:path';
import { platformDir } from './env';

type Tree = { [k: string]: string | Tree };
const cache: Record<string, Tree> = {};

/** Looks a message up by dotted key in messages/<locale>.json (read at run time; the app owns the files). */
export function msg(locale: 'en' | 'ta' | 'ms' | 'zh-Hans', key: string, vars: Record<string, string> = {}): string {
  if (!cache[locale]) {
    const read = (f: string) => JSON.parse(fs.readFileSync(path.join(platformDir, 'messages', f), 'utf8')) as Tree;
    // main file plus the Phase 5 area files (messages/p5/<area>.<locale>.json), merged by top-level namespace like src/i18n/messages.ts
    const merge = (a: Tree, b: Tree): Tree => {
      for (const [k, v] of Object.entries(b)) {
        const cur = a[k];
        a[k] = typeof cur === 'object' && typeof v === 'object' ? merge(cur, v) : v;
      }
      return a;
    };
    const withP5 = ['partner', 'buyer', 'admin', 'common'].reduce((acc, x) => merge(acc, read(`p5/${x}.${locale}.json`)), read(`${locale}.json`));
    merge(withP5, read(`p6/${locale}.json`));
    // redesign strings (messages/rd/rd.<locale>.json, edited directly)
    const withRd = merge(withP5, read(`rd/rd.${locale}.json`));
    // Phase 7 completion strings (messages/p7/<area>.<locale>.json) extend the gov namespace
    const withP7 = ['user', 'admin'].reduce((acc, x) => merge(acc, read(`p7/${x}.${locale}.json`)), withRd);
    // deals strings (labels the plan changed) are merged last, exactly as src/i18n/messages.ts does
    cache[locale] = merge(merge(merge(merge(withP7, read(`deals/${locale}.json`)), read(`match/${locale}.json`)), read(`work/${locale}.json`)), read(`public/${locale}.json`));
    // Government assistance workspace strings (gov.hub.*)
    merge(cache[locale]!, read(`gov/${locale}.json`));
    merge(cache[locale]!, read(`member/${locale}.json`));
    merge(cache[locale]!, read(`membership/${locale}.json`));
    // registration improvements (reg.*)
    merge(cache[locale]!, read(`reg/${locale}.json`));
    // administration screens (adminUx.*): src/i18n/messages.ts merges messages/adminux/<locale>.json
    merge(cache[locale]!, read(`adminux/${locale}.json`));
    merge(cache[locale]!, read(`dirx/${locale}.json`));
    merge(cache[locale]!, read(`mkt/${locale}.json`));
    merge(cache[locale]!, read(`posts/${locale}.json`));
    merge(cache[locale]!, read(`postsview/${locale}.json`));
    merge(cache[locale]!, read(`social/${locale}.json`));
    merge(cache[locale]!, read(`support/${locale}.json`));
    merge(cache[locale]!, read(`feed/${locale}.json`));
  }
  let cur: string | Tree | undefined = cache[locale];
  for (const part of key.split('.')) cur = typeof cur === 'object' ? cur[part] : undefined;
  if (typeof cur !== 'string') throw new Error(`Missing message ${locale}:${key}`);
  return cur.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? `{${k}}`);
}
