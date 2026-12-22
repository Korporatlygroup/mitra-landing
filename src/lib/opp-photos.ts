// Topical photo choice for the strip, shared by the build and the browser refresh (same result for the same list).
const groups: Record<string, number> = { tech: 2, manufacturing: 2, food: 2, agriculture: 2, trade: 2, women: 2, youth: 2, energy: 2, financing: 4, training: 4, event: 1, tender: 1, resource: 4 };
const topics: Array<[string, RegExp]> = [
  ['women', /\b(women|woman|wanita|female|lady|puan)\b/i],
  ['youth', /\b(youth|belia|graduate|graduan|school-leaver|young|tunas|undergraduate)\b/i],
  ['energy', /(energy|solar|renewable|hydrogen|low-carbon|ccus|electric mobility)/i],
  ['agriculture', /(agricultur|agropreneur|agro|farm|agri-?food|agritech|fisher|livestock|food security|bio-economy|tani\b)/i],
  ['food', /(\bfood\b|halal|hawker|penjaja|restaurant|beverage|f&b|catering)/i],
  ['tech', /(\bai\b|artificial intelligence|digital|technolog|software|semiconductor|chip design|cradle|mdec|mosti|pre-seed|pre-commerciali|startup|start-up|innovation)/i],
  ['manufacturing', /(manufactur|industr|machinery|factory|automation|equipment)/i],
  ['trade', /(export|matrade|logistic|transport|shipping|warehouse|market development|trade fair)/i],
];
const byType: Record<string, string[]> = { grant: ['youth', 'tech', 'trade'], programme: ['youth', 'tech', 'trade'], financing: ['financing'], training: ['training'], event: ['event'], tender: ['tender'], resource: ['resource'] };
// One picture per card, stable for a record and never repeated within the strip: best unused candidate in list order, topical group first, then neighbouring groups.
const hash = (str: string) => [...str].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0, 2166136261);
const keysOf = (g: string) => Array.from({ length: groups[g] ?? 0 }, (_, n) => `${g}-${n + 1}`);
const rot = (a: string[], seed: string) => (a.length ? [...a.slice(hash(seed) % a.length), ...a.slice(0, hash(seed) % a.length)] : a);
export function assignPhotos(opportunities: Array<{ type: string; url: string; title: string; summary: string | null; provider: string | null }>): Map<string, string> {
  const used = new Set<string>();
  const chosen = new Map<string, string>();
  for (const i of opportunities) {
  const words = `${i.title} ${i.summary ?? ''} ${i.provider ?? ''}`;
  const fixed = i.type === 'event' || i.type === 'tender';
  const topic = fixed ? undefined : topics.find(([, re]) => re.test(words))?.[0];
  const own = (topic ? [topic] : byType[i.type] ?? []).flatMap(keysOf);
  const near = fixed ? [] : topics.map(([g]) => g).filter((g) => g !== topic).flatMap(keysOf);
  const c = [...rot(own, i.url), ...rot(near, i.url)];
  const k = c.find((x) => !used.has(x)) ?? c[0];
  if (k) { used.add(k); chosen.set(i.url, k); }
}
  return chosen;
}
