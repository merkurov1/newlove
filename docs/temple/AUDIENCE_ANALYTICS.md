# Temple audience analytics

Date: 2026-11-30. Owner-only view: `/admin/temple`. Read API:
`GET /api/temple/analytics?days=7|30|90`.

## What is measured

| Metric                                    | Source                                                        | Status                                                                  |
| ----------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Total distinct Telegram profiles          | private `temple_users`, distinct `telegram_id`                | Exact                                                                   |
| Active Telegram profiles, 1 / 7 / 30 days | `temple_users.last_seen_at` updated on verified Mini App auth | Exact                                                                   |
| New Telegram profiles                     | `temple_users.first_seen_at`, or legacy `created_at`          | Exact only after the first-seen timestamp exists; otherwise unavailable |
| Web visits                                | `temple_analytics_events.channel = 'web'`                     | Exact for recorded events                                               |
| Telegram Mini App visits                  | `temple_analytics_events.channel = 'telegram'`                | Exact for recorded events                                               |
| Sessions                                  | distinct opaque `session_key`                                 | Exact for recorded events                                               |
| Page views                                | `page_view` events                                            | Exact for recorded events; a beacon may be lost                         |
| Ritual starts                             | `ritual_open` events                                          | Approximate; client intent can be lost                                  |
| Ritual completions                        | trusted server `ritual_complete` events                       | Exact for the recorded completion                                       |
| Tribute completions                       | private `tributes` ledger, `status = 'succeeded'`             | Exact                                                                   |
| D1 / D7 returning visitors                | distinct pseudonymous visitor keys by UTC day                 | Approximate identity metric                                             |

## Definitions that must stay explicit

- **Visitor** — an HMAC pseudonym derived on the server from a random guest
  cookie, a verified `sb:` Supabase id or a verified `tg:` Telegram id. It is an
  identity key, not a person. Guest, Supabase and Telegram keys are never merged
  by username, display name, email or IP.
- **Session / visit** — a random opaque session key with a 30-minute server
  cookie window. Refreshing is a page view in the same session; a new session is
  created only after the cookie expires.
- **Web vs Telegram Mini App** — `channel` is the surface. A verified Telegram
  identity or Telegram WebView/initData marks `telegram`; everything else is
  `web`. The same identity can appear on both surfaces and is counted separately
  per surface, never summed into "people".
- **New visitor in a trend** — the first observed event for that pseudonymous
  key inside the covered period. It is not an account registration.
- **Active Telegram profile** — `last_seen_at` inside the trailing 1/7/30 day
  window from a verified Mini App authentication. Historical DAU/WAU/MAU cannot
  be reconstructed because `last_seen_at` is overwritten.
- **Ritual start** — only `ritual_open`. **Ritual completion** — only a trusted
  server event: `temple_logs` completion routes, Cast route, accepted Vigil
  spark, or a verified Tribute row. Clients cannot emit `ritual_complete`.
- **Tribute** — completion is read from the private paid `tributes` ledger. There
  is no reliable Tribute start event and no analytics event is fabricated for it.

## Historical gaps

The audit baseline is 13 rows in `temple_users` and 287 message-based Telegram
entry rows in `temple_log` as of 2026-11-30. Those three facts are not a visit
history:

- `temple_log` entry rows are messages, not unique visits, and are not backfilled
  into visitor/session metrics.
- `temple_analytics_events` becomes reliable only when its first event exists.
  Daily/monthly trends start there; earlier days are unknown, not zero.
- `temple_users` has no historical first-seen timestamp for rows created before
  `2026-12-22_temple_telegram_first_seen.sql`. Those rows remain `NULL` and are
  never backfilled from `last_seen_at` or `temple_log`. New profiles after the
  migration get an exact `first_seen_at`.
- D1/D7 cohorts near the end of a window cannot have returned yet. No projection
  is made.

## Privacy and access

- `temple_users`, `temple_analytics_events`, `temple_analytics_sessions` and
  `tributes` stay service-role only. Analytics tables have RLS enabled with no
  policies and no `anon`/`authenticated` grants.
- The read API calls `requireAdminFromRequest` before loading any source. It
  returns aggregates only: no event rows, visitor keys, Telegram ids, usernames,
  emails, messages or ritual content.
- The owner page calls `requireAdmin` through the admin layout and again in the
  page. It is never a public dashboard.
- `first_seen_at` is added by an additive migration, with a service-role-only
  trigger. Existing rows are not rewritten.
- No external analytics vendor is used.

## Telemetry isolation

Recording is always after the Temple action has committed. `temple_logs`, Cast
and Vigil use `tryRecordTempleAnalyticsEvent`, which swallows unexpected module
failures as well as database errors. A failed analytics write cannot change
authentication, a ritual result, an accepted Vigil spark or a Tribute payment.
Reading analytics is isolated too: a missing event/profile/Tribute source marks
only that source unavailable on the owner page.
