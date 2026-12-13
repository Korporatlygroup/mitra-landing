# Test data register (local demo data)

**None of this data is for production or staging.** All of it is fictional. It exists only in the shared LOCAL Supabase stack. It is used for QA, screenshots and walkthroughs. The scripts refuse to run against anything that is not that local stack.

## Commands

Run these from `platform/`. The shared local stack must be running. The URLs in `.env.local` or the environment must point at it, for example through a local relay container.

```sh
# Create or complete the demo data. It is idempotent: a second run changes nothing in the demo rows.
DEMO_OUT_DIR=<folder outside the repo> node scripts/demo-seed.mjs
# Show what would be removed (dry run), then remove it.
node scripts/demo-clean.mjs
DEMO_OUT_DIR=<same folder> node scripts/demo-clean.mjs --confirm
```

`DEMO_OUT_DIR` defaults to `platform/.demo-local/`, which git ignores. That folder receives:

- `credentials.local.txt`: the passwords and the TOTP secrets for the admin and partner accounts. It is never committed or printed. Treat it as a secret even though it only works locally.
- `logos/*.svg`: a generated monogram for each business. The app has no logo field yet, so these files are not uploaded.

## Isolation controls

- **Local only.** `scripts/demo-lib.mjs` refuses to run when the API or database host is not `127.0.0.1`, `localhost` or `[::1]`, or when `NODE_ENV=production`. It also checks that the API and the database are the same INOK stack: an account read from the database must exist in the API. This stops a run against another local Supabase project. It also requires migration 247 (directory taxonomy). There is no override.
- **Markers.** Every account uses the reserved domain `@inok-demo.example.test`. Every organisation name ends with ` (Demo)`. Every business, listing and supplier description says it is a fictional demo business. Product descriptions end with "Demo item." Registration numbers are `0000000000NN`, which cannot be a real SSM number. Phone numbers use `0000` blocks. Addresses use "Jalan Contoh Demo".
- **Same paths as the app.** Accounts are created through the Auth admin API with administrative email confirmation, using the local service key only. The first administrator is created with `bootstrap_first_admin`. If an administrator already exists, the script uses the same local membership step as the e2e setup. The second administrator, the content editor and the seller team member are invited (`create_invitation`) and accept (`accept_invitation`). Everything else goes through the public RPCs as the signed-in user, at aal2 for staff, so RLS, permissions, validation and the review rules all apply. This covers profiles, categories, listings with submit and approve, products, enquiries, messages, quotations, the acceptance, assistance answers, the partner, suppliers and catalogue products. The catalogue images and the supplier evidence record use the service RPCs that the upload handler calls after a clean scan.
- **Cleanup touches only demo rows.** An organisation is removed only when its name has the ` (Demo)` marker **and** it was created by a demo account. The cleanup order is:
  1. Agreements and deal events, which have no cascading key.
  2. The demo accounts. This runs the app's own erasure trigger, which anonymises the audit history.
  3. The organisations. Their dependent rows go through the schema's ON DELETE rules.
  4. The demo news draft, the demo catalogue images, and the invitation rate-limit counters for exactly the demo addresses.

  If a run stops part-way, `cleanup-pending.json` lets the next run finish the job.
- **What stays after cleanup.** Some append-only rows (`listing_events`, `audit_log`) stay, with the demo actor and details removed by the erasure trigger, as the schema requires. Notifications sent to non-demo staff about demo items also stay.

## Accounts (emails only)

| Email | Role |
|---|---|
| admin-one@inok-demo.example.test | MITRA `admin_super`, first administrator (TOTP) |
| admin-two@inok-demo.example.test | MITRA `admin_super`, invited by admin-one (TOTP). A second person for the two-person rules. |
| content-editor@inok-demo.example.test | MITRA `admin_editor`, invited by admin-one (TOTP) |
| seller-owner@inok-demo.example.test | Owner of Kotakraf Packaging Works (Demo) |
| seller-staff@inok-demo.example.test | `staff` at Kotakraf Packaging Works (Demo), invited by the owner |
| buyer@inok-demo.example.test | Owner of the buyer organisation Seri Pagi Snacks Buying Team (Demo) |
| partner-owner@inok-demo.example.test | Owner of the partner Coastline Sourcing Partner (Demo) (TOTP) |
| owner-&lt;key&gt;@inok-demo.example.test | Owner of each of the other 17 businesses (keys below) |

## Businesses (directory, all published through review)

The first category listed is the primary. The halal column is the public declaration, which applies to food categories only.

| Key | Name | Country / place | Categories | Halal |
|---|---|---|---|---|
| steel | Bayuran Steel Supplies (Demo) | MY, Selangor | hardware-building-supplies, metal-fabrication | n/a |
| machinery | Larkspur Industrial Machinery (Demo) | MY, Pulau Pinang | machinery-equipment, manufacturing | n/a |
| packaging | Kotakraf Packaging Works (Demo) | MY, Johor | packaging-plastics, printing-signage, manufacturing | n/a |
| catering | Rempah Teratai Catering (Demo) | MY, Perak | catering, events-hospitality, wedding-services | certified_declared (fictional issuer and reference) |
| agro | Padisari Agro Supplies (Demo) | MY, Kedah | farm-supplies, agriculture | n/a |
| electrical | Voltara Electrical Trading (Demo) | MY, Selangor | electrical-services, hardware-building-supplies | n/a |
| printing | Tintaku Print House (Demo) | MY, W.P. Kuala Lumpur | printing-signage, graphic-design | n/a |
| textiles | Selendang Loom Textiles (Demo) | MY, Kelantan | textiles-fabrics, traditional-wear, handicrafts | n/a |
| logistics | Jalur Lintas Logistics (Demo) | MY, Selangor | transport-logistics, lorry-haulage | n/a |
| digital | Pixelmangga Digital Services (Demo) | MY, W.P. Kuala Lumpur | tech-digital, website-design, digital-marketing | n/a |
| furniture | Rotan Rimba Furniture (Demo) | MY, Melaka | woodwork-furniture-making, furniture-furnishing | n/a |
| construction | Kukuhbina Construction Materials (Demo) | MY, Negeri Sembilan | hardware-building-supplies | n/a |
| grocery | Lumbung Harian Grocery Wholesale (Demo) | MY, Pahang | food-distribution, grocery | self_declared_suitable |
| beauty | Kemboja Glow Beauty Supplies (Demo) | MY, Sarawak | cosmetics-skincare, wholesale-trading | n/a |
| engineering | Gearloom Precision Components (Demo) | MY, Johor (registered in SG, private) | manufacturing, metal-fabrication, machinery-equipment | n/a |
| millet | Marudhanila Millet Foods (Demo) | IN, Tamil Nadu | food-manufacturing, spices-condiments, import-export | not_provided (food business, no answer) |
| castings | Vaigaimuthu Castings (Demo) | IN, Tamil Nadu | metal-fabrication, machinery-equipment | n/a |
| grill | Quayleaf Grill Kitchen (Demo) | SG, Central Region (registered in IN, private) | restaurants, catering | not_halal |

Each business has:

- one listing service with a minimum order, lead time and capacity;
- one portfolio entry;
- 1 to 3 products or services, approved by admin-one, either priced in MYR or "ask for a quote", with a minimum order;
- private assistance-profile answers covering needs, size, industry, target markets, the private halal answer, turnover and capital, online presence and chambers.

The names were checked with a web search on 11 and 12 December 2026, and no obvious match with a real company was found. One candidate, "Tembusu Lane", was dropped because of a real Singapore restaurant called Tembusu.

## International catalogue

Coastline Sourcing Partner (Demo) has three approved suppliers, and each supplier has two published products with a plain generated picture:

- Thiruvanam Handloom Exports (Demo), India, Erode: prices in INR.
- Saralpack Print Works (Demo), India, Coimbatore: prices in INR.
- Pasirbay Food Trading (Demo), Singapore: prices in USD.

The products cover tiered, fixed and ask-for-quote pricing.

## Scenarios

1. **Full deal.** The buyer asks Kotakraf about mailer boxes and the two sides exchange messages. The owner sends quotation v1. The buyer requests a revision. The team member (staff) sends v2. The buyer accepts, which creates an agreement (`orders` row, terms locked).
2. **Quotation awaiting decision.** The buyer asks Rempah Teratai for a lunch buffet. The two sides exchange messages and a quotation is sent, waiting for the buyer.
3. **New enquiry.** The buyer asks Bayuran Steel about pipes. The enquiry is waiting for the seller.
4. **Content workflow.** The content editor has a news draft in `in_review`, waiting for an administrator. It is never published.
5. **Two-person rules.** Two separate `admin_super` accounts let one administrator propose and the other approve, for example manual assistance programmes.
6. **Directory filters.** The data covers three countries, a private registration country that differs from the operating country, up to three categories, and every halal declaration state: certified, self-declared, not halal and not provided.
7. **Assistance matching.** All 18 businesses have assistance answers. These include Indian and other communities, non-Malaysian citizenship for the businesses outside Malaysia, and varied turnover. INOK is open to every business; these values only exercise the provider conditions.

## Repeatability evidence

These checks were run on 12 and 13 December 2026, on the local stack only.

- **Second run changes nothing.** Running the seed twice in a row gave identical counts and content hashes for every demo table: accounts, organisations, memberships, profiles, categories, listings, products, assistance answers, enquiries, messages, quotations, quotation versions, agreement, suppliers, catalogue products, news draft and images. The tool is `INOK-evidence/demo/scripts/demo-fingerprint.mjs`.
- **Cleanup removes only demo rows.** A full database snapshot was taken before and after cleanup (row hashes of every table). The rows removed matched the demo counts exactly, plus their cascades. Only demo-actor history rows were anonymised. No other row was removed.
- **Seed after cleanup.** Seeding again after cleanup gave the same fingerprint, except the random agreement reference.
