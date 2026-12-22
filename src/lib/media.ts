import mediaJson from '../../content/media.json';
import altMs from '../../content/i18n/media.ms.json';
import altTa from '../../content/i18n/media.ta.json';
import altZh from '../../content/i18n/media.zh-Hans.json';

export type MediaItem = {
  id: string;
  section: string;
  type: 'image' | 'video' | 'logo';
  file?: string;
  file_sm?: string;
  poster?: string;
  w?: number | null;
  h?: number | null;
  alt: string;
  description?: string;
  consent?: 'pending' | 'confirmed' | 'not-needed';
  notes?: string;
};

const items = new Map<string, MediaItem>(
  (mediaJson.items as MediaItem[]).map((m) => [m.id, m]),
);

// Files under public/, listed at build time in astro.config.mjs (no filesystem access here, so this works
// whatever the host's build cwd or runtime).
declare const __PUBLIC_FILES__: string[];
const publicFiles = new Set(__PUBLIC_FILES__);
const onDisk = (file?: string) => !!file && publicFiles.has(file);

// Translated alt text per language (English lives in media.json). A missing entry falls back to English.
const ALTS: Record<string, Record<string, string>> = { ms: altMs, ta: altTa, 'zh-Hans': altZh };

/** Looks up a media.json entry (alt text in the given language) and whether its optimised file exists in public/. */
export function getMedia(id?: string | null, locale?: string) {
  const base = id ? items.get(id) : undefined;
  const alt = base && locale ? ALTS[locale]?.[base.id] : undefined;
  const item = base && alt ? { ...base, alt } : base;
  return {
    item,
    available: !!item && onDisk(item.file),
    hasSmall: !!item && onDisk(item.file_sm),
    hasPoster: !!item && onDisk(item.poster),
  };
}

/** Root-relative URL for a file under public/. */
export const url = (file: string) => `${import.meta.env.BASE_URL.replace(/\/$/, '')}/${file}`;
