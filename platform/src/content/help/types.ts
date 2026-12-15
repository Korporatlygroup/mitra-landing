export const HELP_LANGS = ['en', 'ms', 'ta'] as const;
export type HelpLang = (typeof HELP_LANGS)[number];
export type L10n<T> = Record<HelpLang, T>;

export const CATEGORY_IDS = ['start', 'business', 'trade', 'growth'] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export interface GuideText {
  title: string;
  summary: string;
  /** Numbered steps, in order. */
  steps: string[];
  /** What you should see when the steps are done. */
  outcome: string;
  faq: { q: string; a: string }[];
}

export interface GuideShot {
  /** Id of an image pair public/help/<id>-1280.webp and <id>-360.webp (written by tests/e2e/help-screenshots.spec.ts). */
  id: string;
  /** English alt text and one-line caption (the screens are English with sample data). Numbered badges come from manifest.json. */
  alt: string;
  caption: string;
}

/**
 * One help guide = one file in guides/. Routes may use {org} (the person's business) and {partner} (their partner organisation);
 * tests/unit/help-content.test.ts checks that every route is a real page.
 */
export interface Guide {
  slug: string;
  category: CategoryId;
  order: number;
  /** Offers "Start interactive guide" (the product tour for the person's role, from the welcome-and-tours release). */
  tour: boolean;
  goTo: string;
  related: string[];
  shots?: GuideShot[];
  /** Malay and Tamil are machine drafts until a native speaker has reviewed them. */
  text: L10n<GuideText>;
}

export interface HelpCategory {
  id: CategoryId;
  order: number;
  title: L10n<string>;
  summary: L10n<string>;
}
