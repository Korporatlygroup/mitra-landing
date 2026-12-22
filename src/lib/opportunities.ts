// "Latest Business Opportunities": read once at BUILD time from the INOK app's public feed and baked into static HTML, so the page
// needs no key, no database access, no client script and no CSP change. The feed is already allow-listed by the app; every field is
// checked and length-capped again here, and links must point into the app. Any failure gives an honest empty state, never invented items.
// INOK_OPPORTUNITIES_URL overrides the feed (local preview); "off" skips the request.
import http from 'node:http';
import https from 'node:https';
import site from '../../content/site.json';
import { parseFeed, formatDay, type Opportunity } from './opp-parse';
export { formatDay, parseFeed };
export type { Opportunity };
export const opportunityTypes = Object.keys(site.opportunities.types);

// node:http with its own one-off connection, not fetch: on Windows, fetch's pooled sockets still closing when `astro build` exits
// crash Node (libuv "UV_HANDLE_CLOSING" assertion), which would fail a by-hand deploy.
const getJson = (address: string) =>
  new Promise<unknown>((resolve, reject) => {
    const client = address.startsWith('https:') ? https : http;
    const req = client.get(address, { agent: false, headers: { accept: 'application/json', connection: 'close' }, timeout: 10_000 }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk: string) => {
        body += chunk;
        if (body.length > 200_000) req.destroy(new Error('feed too large'));
      });
      res.on('error', reject);
      res.on('end', () => {
        if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
        try {
          resolve(JSON.parse(body));
        } catch {
          reject(new Error('feed is not JSON'));
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timed out')));
    req.on('error', reject);
  });

async function load(): Promise<Opportunity[]> {
  const feed = process.env.INOK_OPPORTUNITIES_URL ?? `${site.app.origin}/api/v1/public/opportunities?limit=6&funded=1`;
  if (feed === 'off') return [];
  try {
    return parseFeed(await getJson(feed), site.app.origin, opportunityTypes);
  } catch (e) {
    console.warn(`[opportunities] feed unavailable, showing the empty state: ${(e as Error).message}`);
    return [];
  }
}

export const opportunities = await load();

