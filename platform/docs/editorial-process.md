# Biweekly editorial process: programmes and news

Every 14 days (and sooner for a known deadline), by an INOK editor, with an authorised administrator publishing. Monitoring stays off; this is a manual process.

1. **Review official sources.** MITRA, TEKUN, SME Corp, SME Bank, AIM, KUSKOP and the Ministry of Finance, plus recognised press for discovery only.
2. **Find changes.** New schemes, changed amounts or criteria, opened or closed rounds, new announcements.
3. **Verify against official evidence.** A press report is a lead, not proof. If the agency page cannot be read, say so in the entry and keep the status "not confirmed".
4. **Check the details that mislead most:** repayable financing versus grant; allocation or budget line versus an open call; dates and the date of the source.
5. **Enter it in the review queue.** Programmes through the source and proposal workflow (`gov_submit_candidate`); news as drafts with publisher, source link and dates. Original summaries only.
6. **A reviewer approves** in Admin, with a written reason. Nothing is published automatically; approval marks a programme reviewed, so only approve what step 3 supports.
7. **Record** the sources, retrieval date and decision (the admin screens write the audit trail).
8. **Archive** closed programmes and outdated news instead of deleting them.

**Re-confirm unchanged programmes.** A programme entered by hand counts as checked only for the source's freshness window (72 hours by default); after that members see it as "Cannot assess". After opening the official page and finding nothing changed, a publisher confirms it in Admin, under Programmes, "Needs re-checking". A changed detail goes through a proposal as usual.

Researched records waiting to be queued are in `supabase/imports/`. They are run by hand and create pending proposals and news drafts only.

## Cadence and what is automated

| Task | How often | Who |
|---|---|---|
| Look for new opportunities (discovery) | Weekly | Editor, by hand |
| Full review of published programmes and news | Every two weeks | Editor and a second administrator |
| Programmes closing within 30 days (shown in Admin) | Weekly, then every few days in the last week | Editor |
| Programmes past their closing date (shown in Admin) | Same day | Editor closes or archives |

**Nothing is collected automatically in production today.** The scheduled job that reads registered sources, sends reminders and sends the news digest runs only when the Worker variable `SCHEDULE_GOV_JOBS` is `on` and the Monitoring switch is on. Even then it only proposes changes; people approve them. Do not describe it as automatic until a scheduled run has been seen in the admin source health. Sources that refuse automated reading are checked by hand (see `opportunity-research/source-register.md`).

Switches: Publishing may stay on for reviewed content; Monitoring and Notifications stay off until their operational checks pass and the administrator approves.
