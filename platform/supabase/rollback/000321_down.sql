-- ROLLBACK for 20260701000321_news_photo_covers.sql. NOT a migration (kept outside supabase/migrations).
-- NON-DESTRUCTIVE: it only clears the four cover fields that migration 321 set, and only on a row whose cover_path is still exactly the
-- file 321 assigned. It does not touch text, status, dates or any cover that was changed or uploaded since, and it DELETES NO STORAGE
-- OBJECT: the photo files stay in the insight-covers bucket (removing them is a separate, deliberate step: node scripts/upload-news-photos.mjs --rollback).
-- Safe to run twice. Re-applying 321 afterwards restores the covers.
begin;
update public.news_posts n set cover_path = null, cover_alt = null, cover_caption = null, cover_credit = null
from (values
  ('finland-a-high-value-export-market-for-malaysian-businesses-78010b', 'bdff3e04-64ed-4dc7-8264-a6e72c9cf9b3-w.webp'),
  ('getting-your-product-ready-for-finland-and-the-eu-e7c176', '02e01b31-94c3-410c-8969-26ffe4f141e1-w.webp'),
  ('self-employed-the-government-pays-half-or-more-of-your-perkeso-cover-until-31-de-e3d500', '43a84a1d-34bf-43b0-a511-3f5316a5ef8b-w.webp'),
  ('bank-negara-keeps-the-opr-at-2-75-what-it-means-for-your-loan-c3f54c', 'eb73b5d1-605f-4ffb-8c12-c3973ed35774-w.webp'),
  ('free-mediation-for-business-disputes-of-up-to-rm250-000-5e0944', '9a80ea82-ee2a-4741-b614-9792c13fea05-w.webp'),
  ('free-e-invoice-briefings-from-hasil-december-2026-and-january-2027-68aa2a', '2f6f366a-69fc-4ab4-9815-2cc7498416d6-w.webp'),
  ('rural-entrepreneurs-kkdw-s-spklb-grant-guideline-for-2026-3304ef', '1c43019b-732e-41d1-a754-3cd9b30dbe3e-w.webp'),
  ('budget-2027-help-for-halal-certification-and-ai-adoption-e86d49', 'df192eb9-4345-4b31-8d12-4b9d87c3b71f-w.webp'),
  ('budget-2027-announces-equipment-grants-of-up-to-rm5-000-558877', '05cee7d5-6461-4c78-a8b6-bbf7eaa789b9-w.webp'),
  ('budget-2027-financing-lines-for-women-entrepreneurs-1df7b8', 'd2c89050-f9e1-4965-a5d7-7a15bd37f3ca-w.webp'),
  ('budget-2027-microfinancing-to-rise-to-rm6-6-billion-0be6c2', '9276ebb9-7c65-45e0-b176-ce02537afe4c-w.webp'),
  ('uyarvu-madani-demand-far-above-the-grants-available-more-funding-under-considera-8933aa', 'ac230658-b893-445e-9ffc-6abb3ce866a8-w.webp'),
  ('tekun-updates-its-spumi-financing-conditions-page-3e7317', '0434c347-d970-439b-9c59-58fc52f67b25-w.webp'),
  ('budget-2027-lifts-mitra-s-allocation-to-rm150-million-7a5c61', '2d02e388-16f9-407e-a1cc-174efca05ac4-w.webp'),
  ('berkat-deepavali-festive-financing-closed-on-8-november-2eedaa', '00a3259a-e9bd-44b0-b72d-beb78e6c7d18-w.webp'),
  ('mitra-announces-seven-new-initiatives-worth-rm59-76-million-ef211f', 'f645f770-20e2-45c7-828e-220a71eec70d-w.webp'),
  ('uyarvu-madani-rm3-05-million-granted-to-128-entrepreneurs-so-far-cd181d', 'c6cff5ef-0ea6-4012-beb9-a1ee17985cc1-w.webp')
) as v (slug, cover_path)
where n.slug = v.slug and n.cover_path = v.cover_path;
commit;
