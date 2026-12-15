/** Builds an editorial draft from the supplied announcement; it never publishes it. */
export function announcementDraft(payload: Record<string, unknown>, today = new Date()): Record<string, unknown> | null {
  const title = payload.title;
  const summary = payload.summary;
  const publisher = payload.publisher;
  const sourceUrl = payload.official_url;
  if (typeof title !== 'string' || title.trim().length < 3 || title.length > 160
    || typeof summary !== 'string' || summary.trim().length < 10 || summary.length > 400
    || typeof publisher !== 'string' || publisher.trim().length < 2 || publisher.length > 120
    || typeof sourceUrl !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?::443)?\//.test(sourceUrl) || sourceUrl.length > 500) return null;
  const categories = Array.isArray(payload.categories) ? payload.categories.filter((x): x is string => typeof x === 'string') : [];
  const category = categories.includes('Grants') ? 'grants' : categories.includes('Business training') ? 'training'
    : categories.includes('Business loans') || categories.includes('Financing guarantees') ? 'financing' : 'news';
  const body = `${summary.trim()}\n\nWhy this may matter to businesses\n${categories.length ? `The announcement concerns ${categories.join(', ')}.` : 'Review the official announcement for details relevant to your business.'}\n\nWhat to check next\nConfirm current conditions, dates and application instructions with ${publisher.trim()} at the official source. This article summarises an announcement; it does not confirm programme eligibility or an open application window.`;
  return { title: title.trim(), summary: summary.trim(), body, category, language: 'en', sectors: [], states: [],
    publisher: publisher.trim(), source_url: sourceUrl, source_published_on: payload.publication_date ?? null,
    retrieved_on: today.toISOString().slice(0, 10) };
}
