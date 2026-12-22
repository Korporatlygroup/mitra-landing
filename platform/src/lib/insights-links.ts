/** Which Business Insights (news and guides) sector a business category group points to. Only food and drink, and agriculture, are linked. */
const GROUP_TO_SECTOR: Record<string, 'food-beverage' | 'agriculture'> = {
  'food-drink': 'food-beverage',
  'agriculture-fisheries': 'agriculture',
};

export type InsightSector = (typeof GROUP_TO_SECTOR)[string];

/** The insight sectors for the groups of a business's categories (distinct, in order). */
export function insightSectorsFor(groupSlugs: readonly (string | null | undefined)[]): InsightSector[] {
  return [...new Set(groupSlugs.map((g) => (g ? GROUP_TO_SECTOR[g] : undefined)).filter((s): s is InsightSector => Boolean(s)))];
}

export const isInsightSector = (s: unknown): s is InsightSector => s === 'food-beverage' || s === 'agriculture';
