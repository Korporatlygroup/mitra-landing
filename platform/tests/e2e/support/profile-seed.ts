import { createOrgAs, createUser, sql, type TestUser } from './db';

// Seeds one published-ready business through the same RPCs the app uses (no stock images, no real businesses), and approves it as a reviewer.
export const as = (userId: string, statements: string, aal = 'aal1') =>
  sql(`do $do$ begin perform set_config('request.jwt.claims', json_build_object('sub','${userId}','role','authenticated','aal','${aal}')::text, true); set local role authenticated; ${statements} end $do$`);

export interface Seed {
  name: string;
  category: string;
  state: string;
  district: string;
  headline: string;
  description: string;
  links?: Record<string, string>;
  hours?: string;
  phone?: string;
  services?: { name: string; description: string }[];
  portfolio?: { title: string; description: string; project_date?: string }[];
  ownerName?: string;
}

export async function seedBusiness(seed: Seed) {
  const s = { ...seed, description: seed.description.length >= 30 ? seed.description : `${seed.description} ${seed.headline}` };
  const owner = await createUser('e153', { name: s.ownerName });
  const orgId = await createOrgAs(owner, 'business', s.name);
  const profile = { business_name: s.name, category_slugs: [s.category], state: s.state, district: s.district, country: 'MY', registration_status: 'registered', ssm_number: String(2026e8 + Math.floor(Math.random() * 1e8)).padStart(12, '0'), business_type: 'sdn_bhd', contact_phone: '+60 3 0000 0000', contact_email: 'sample@example.test', description: s.description };
  const draft = {
    headline: s.headline,
    description: s.description,
    services: (s.services ?? [{ name: 'Sample goods', description: 'Sample product for local testing.' }]).map((x) => ({ ...x, category_slug: s.category, nationwide: true, areas: [] })),
    portfolio: (s.portfolio ?? []).map((p) => ({ ...p, category_slug: s.category })),
    show_phone: Boolean(s.phone),
    public_phone: s.phone ?? null,
    show_email: false,
    links: s.links ?? {},
    hours: s.hours ?? null,
  };
  await as(owner.id, `perform public.save_business_profile('${orgId}', $j$${JSON.stringify(profile)}$j$::jsonb); perform public.save_listing_draft('${orgId}', $j$${JSON.stringify(draft)}$j$::jsonb, 0);`);
  return { owner, orgId };
}

export async function approve(owner: TestUser, orgId: string, reviewerId: string) {
  const [l] = await sql<{ draft_version: number }>('select draft_version from public.business_listings where org_id = $1', [orgId]);
  await as(owner.id, `perform public.submit_listing('${orgId}', ${l!.draft_version});`);
  await as(reviewerId, `perform public.review_listing('${orgId}', 'approve', null, ${l!.draft_version});`, 'aal2');
}

