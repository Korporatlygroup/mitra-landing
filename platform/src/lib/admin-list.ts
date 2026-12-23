/** Search and paging for administration lists: the queues are small and already filtered by the database, so this narrows and slices them in the page. */
export const ADMIN_PAGE_SIZE = 20;

export interface AdminListState {
  q: string;
  page: number;
}

export function adminListState(sp: Record<string, string | string[] | undefined>): AdminListState {
  const q = (typeof sp.q === 'string' ? sp.q : '').trim().slice(0, 80);
  const page = Math.max(1, Math.min(500, Number(typeof sp.page === 'string' ? sp.page : '1') || 1));
  return { q, page };
}

const fold = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function adminSlice<T>(rows: T[], state: AdminListState, text: (r: T) => string, size = ADMIN_PAGE_SIZE): { rows: T[]; total: number; pages: number; page: number } {
  const needle = fold(state.q);
  const hit = needle ? rows.filter((r) => fold(text(r)).includes(needle)) : rows;
  const pages = Math.max(1, Math.ceil(hit.length / size));
  const page = Math.min(state.page, pages);
  return { rows: hit.slice((page - 1) * size, page * size), total: hit.length, pages, page };
}

/** An address on the same admin page with the given parameters (empty values are dropped). */
export function adminHref(path: string, params: Record<string, string | number | undefined>): string {
  const qs = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '' && v !== 1)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return qs ? `${path}?${qs}` : path;
}
