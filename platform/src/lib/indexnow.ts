/** Optional IndexNow configuration. No submission is attempted unless both values are set. */
export function getIndexNowConfig() {
  const key = process.env.INDEXNOW_KEY?.trim();
  const host = (process.env.INDEXNOW_HOST?.trim() || 'inok.my').replace(/^https?:\/\//, '').replace(/\/$/, '');
  return key ? { key, host } : null;
}

export function indexNowEndpoint(config = getIndexNowConfig()) {
  return config ? `https://${config.host}/indexnow` : null;
}

/** Submit changed public URLs. Disabled safely when INDEXNOW_KEY is not configured. */
export async function submitIndexNow(urls: string[], config = getIndexNowConfig()): Promise<boolean> {
  const endpoint = indexNowEndpoint(config);
  if (!endpoint || urls.length === 0) return false;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: config!.host, key: config!.key, keyLocation: `https://${config!.host}/${config!.key}.txt`, urlList: [...new Set(urls)].slice(0, 10_000) }),
  });
  return response.ok;
}
