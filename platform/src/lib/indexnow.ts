/** Optional IndexNow configuration. No submission is attempted unless both values are set. */
export function getIndexNowConfig() {
  const key = process.env.INDEXNOW_KEY?.trim();
  const host = (process.env.INDEXNOW_HOST?.trim() || 'inok.my').replace(/^https?:\/\//, '').replace(/\/$/, '');
  const keyLocation = process.env.INDEXNOW_KEY_LOCATION?.trim() || `https://${host}/indexnow-key.txt`;
  return key ? { key, host, keyLocation } : null;
}

export function indexNowEndpoint(config = getIndexNowConfig()) {
  return config ? 'https://api.indexnow.org/indexnow' : null;
}

/** Submit changed public URLs. Disabled safely when INDEXNOW_KEY is not configured. */
export async function submitIndexNow(urls: string[], config = getIndexNowConfig()): Promise<boolean> {
  const endpoint = indexNowEndpoint(config);
  if (!endpoint || urls.length === 0) return false;
  const safeUrls = [...new Set(urls)].filter((value) => {
    try { return new URL(value).hostname === config!.host; } catch { return false; }
  }).slice(0, 10_000);
  if (safeUrls.length === 0) return false;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ host: config!.host, key: config!.key, keyLocation: config!.keyLocation, urlList: safeUrls }),
  });
  return response.ok;
}
