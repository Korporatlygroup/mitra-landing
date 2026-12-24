# Email: what is sent, when, and the daily limit

In-app notifications are created immediately and never limited. Email is a separate, smaller step (migration 431).

**Sent at once (essential):** sign-up, password and security (Supabase Auth), team and partner invitations, verification decisions, Help & Feedback reports to the support inbox and the confirmation to the reporter.

**Sent as one summary (optional):** unread messages and enquiries, quotations, agreements, requests, sourcing, approvals and support replies. An item waits 60 minutes, is dropped if it was read or dealt with, and joins one summary per person per 24 hours. An item is reminded about once.

**Never emailed:** likes, comments, follows, routine order status changes and every kind that is not listed in `private.email_item_type`. A new notification kind stays in the app until it is added there.

Programme reminders are off until a person switches them on, and come as one email per person per 24 hours. The news digest is weekly at most. Both also need room in the budget.

## The daily limit

Resend counts one UTC day (it resets at 08:00 Malaysia time) for the whole account, other applications and received mail included. INOK reads Resend's own count (`x-resend-daily-quota`) after every send, so mail from other applications is included from INOK's next send onwards.

Settings are one row, `private.email_settings`:

| Column | Now | Meaning |
|---|---|---|
| `daily_limit` | 100 | The plan's daily limit |
| `essential_reserve` | 50 | Optional email stops once 50 of 100 are used |
| `optional_daily_max` | 40 | Most optional emails in one day |
| `summary_delay` | 60 minutes | How long an item waits |
| `summary_gap` | 24 hours | Shortest time between two summaries to one person |

After a plan upgrade: `update private.email_settings set daily_limit = 1600, essential_reserve = 300, optional_daily_max = 1000;`

When Resend answers that the limit is used up, both queues pause until 00:05 UTC. Nothing is lost and no try is used up. To resume earlier (after an upgrade): `update private.email_usage set paused_until = null;`

Use per day: `select * from private.email_usage order by day desc;`

Invitations and verification decisions are sent directly, not from a queue: if the limit is used up, the invitation form says the email could not be sent and it has to be sent again.
