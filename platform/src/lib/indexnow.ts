/** Optional IndexNow configuration. No submission is attempted unless both values are set. */
export function getIndexNowConfig() {
  const key = process.env.INDEXNOW_KEY?.trim();
  const host = (process.env.INDEXNOW_HOST?.trim() || 'inok.my').replace(/^https?:\/\//, '').replace(/\/$/, '');
  return key ? { key, host } : null;
}

export function indexNowEndpoint(config = getIndexNowConfig()) {
  return config ? `https://${config.host}/indexnow` : null;
}
