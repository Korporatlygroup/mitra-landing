export const LANGS = ['en', 'ms', 'ta', 'zh-Hans'] as const;
export type Lang = (typeof LANGS)[number];
