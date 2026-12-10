# Business Insights hub

## What existed and is reused

News and bulletins (`news_posts`, admin editor, save, topics, weekly or fortnightly digest, unsubscribe, bounce
handling), the assistance catalogue with two-person approval, the private business profile (industry, state, interests,
target markets), Resend, and the app's design system and three languages. No second content, matching or subscription
system was added.

Missing before this change: readable article addresses, search indexing (every page was `noindex`), sitemap, sharing
metadata, article search, cover images, a link between an article and a programme, an editor role without publishing,
and any article counts.

## Design

- **One address for readers:** `app.inok.my/<language>/news/<slug>`. The public website `inok.my` links to it and holds
  no copy of the articles. The canonical address uses the article's own language.
- **One source of programme facts:** an article links to catalogue programmes (`news_programmes`); amounts, dates and
  status are read from the programme record when the page is shown.
- **Three kinds of tags:** editorial (`keywords`, free words), relevance (topics, industries, states, markets) and
  provider conditions (only inside programme records).
- **Recommendations** (`src/lib/insights.ts`) show why an item appears and never state eligibility.
- **Permissions** are enforced in the database: `content:edit` to write; `programme:publish` to publish or to change a
  published article. A featured business needs recorded consent.
- **Counts** are daily totals per article, event and source. No visitor identifier or cookie.

## Second pass: design, media and reader actions (migration 000245)

- Hub: large lead story, picture cards, "Recommended for you" with reasons, calendar view, "Coming up", most read (real
  counts only, hidden below five views), saved articles, topic follow button.
- Media: browser-side crop and resize of covers (large and small copy), up to 12 pictures or PDFs per article, YouTube
  embed loaded only on request.
- Readers: reminders (in-app notice, never email), calendar file, document checklist, Useful / Not relevant, reports.
- Reader answers change only that reader's ordering and hiding. They never affect eligibility or programme records.

## Independent review

A separate AI review of the code reported 15 findings. Fixed: all except two, kept as limitations below ("Most read" can be
inflated; draft and archived uploads stay reachable by address).

## Not done

- No newsletter for visitors without an account (it needs its own consent and email confirmation flow).
- Completed registrations and enquiries are not attributed to an article; only the button click is counted.
- Social share images use the cover image or the INOK mark; no generated promotional graphics.
- View and click counts come from a public endpoint: they can be inflated and include staff visits. Treat them as a rough guide.
- "Recommended for me" looks at the newest 50 articles only.
- Article text is written once, in one language. There is no automatic translation.
- Information discovery stays manual or uses the existing source monitor; articles are not generated automatically.
- Deadline alerts and digests are not switched on in production.
- Reminders appear inside INOK only (the calendar file covers phone alerts), and need the notification job to run.
- PDF uploads need the virus scanner (`CLAMD_HOST`) in the environment; without it they are refused. Pictures and covers
  do not need it.
- Covers are cropped to 16:9 in the editor; pictures inside articles are resized but not cropped.
- A removed or replaced cover file stays in storage; nothing links to it.

## Deployment (each step needs approval; follows the matching and subscriptions release)

1. Confirm a database backup exists.
2. Apply `20260701000243_content_editor_role.sql`, `20260701000244_insights_hub.sql`, then
   `20260701000245_insights_media_engagement.sql` (it creates the public `insight-files` bucket). 243 adds a role value, which
   PostgreSQL cannot remove again; it is harmless when unused.
3. Merge, then deploy the application Worker. Check `/en/news`, one article, `/sitemap.xml` and `/robots.txt`.
4. Deploy the public website for the new "Business insights" menu link (after step 3, so the link works).
5. Give staff the Content editor role; publishing stays with content administrators.
6. Submit the sitemap to search consoles when management wants the site indexed. Indexing does not promise ranking or
   traffic.

**Open: the Cloudflare check "Workers Builds: mitra-landing" still fails.** The root `wrangler.jsonc` fixes two causes
reproduced locally (branches run `wrangler versions upload`, which had no configuration and no built `dist/`). The check
fails regardless; read the build log in the Cloudflare dashboard (link on the check) before releasing the public website.
The file is also used by the next website deployment: it runs `npm run build` and serves `dist/`.

**Rollback:** redeploy the previous Worker version and the previous website build. The new columns and tables can stay.
The old Worker does not show the new categories well: before rolling back, move published articles in new categories to
`community`, or archive them.
