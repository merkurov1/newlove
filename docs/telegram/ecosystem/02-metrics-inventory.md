# 02 — Metrics inventory: Flow / UNFRAMED and Temple / Heart & Angel

Date: 2026-11-28. Scope: only metrics that the repository can compute from data
it already owns. Nothing here requires a new provider.

Evidence marks: `[R]` repository code, `[D]` existing document, `[P]` public
preview, `[U]` unverified.

## 1. Counting rules (apply to every metric)

1. **A publication is not reach.** The number of posts is never presented as
   views, audience or engagement.
2. **A missing value is not zero.** If a source is unavailable, the block is
   omitted. Zero is written only when the source answered and returned zero.
3. **One event, one source.** When several tables observe the same event (spark,
   ritual, publication), exactly one source is the counter. The others are
   cross-checks.
4. **Comparable periods only.** Day/week/month deltas use the same source, the
   same filters and equal-length, immediately preceding windows. No projection.
5. **No backfill by guess.** If measurement started later than the window start,
   report the absolute number with `reliableSince` and do not print a delta.
6. **Identities are not people.** Unique participants/visitors are distinct
   stable keys, not verified humans.
7. **UTC everywhere.** Editorial display may convert to `Europe/London`, but the
   stored window and query boundaries are UTC.

## 2. Source catalog

| Source                              | Owner / origin                 | Grain                        | Reliable since             | Use                          |
| ----------------------------------- | ------------------------------ | ---------------------------- | -------------------------- | ---------------------------- |
| `items`                             | Flow publish / admin           | one row per publication      | project start              | Flow counts, types, dates    |
| `items.metadata.crosspost.channels` | crosspost engine               | one state per item × channel | crosspost feature          | delivery status              |
| `distributions`                     | crosspost mirror               | one row per item × channel   | Flow core SQL              | delivery cross-check         |
| `letters`                           | Journal / Flow issue           | one row per issue            | Journal launch             | Journal events               |
| `temple_analytics_events`           | server routes + beacon         | one event per `event_key`    | 2026-11-27 migration `[D]` | Temple counting source       |
| `temple_analytics_sessions`         | server                         | one 30-min session           | 2026-11-27 `[D]`           | sessions                     |
| `vigil_spark_claims`                | `/api/vigil/claim`             | one row per identity         | 2026-11-16 migration       | cooldown + lifetime keys     |
| `vigil_spark_stats` / `_metrics`    | trigger / view                 | one lifetime counter         | 2026-11-27 reconcile       | lifetime total only          |
| `vigil_channel_outbox`              | `/api/vigil/claim`             | one row per accepted spark   | 2026-11-28 migration       | announcement count           |
| `temple_log`                        | rituals, legacy public utility | one operational row          | legacy                     | **legacy only**, not primary |
| `temple_users`                      | `/api/temple/auth`             | one row per Telegram user    | Temple auth launch         | Mini App identities          |
| `pierrot_tg_*`                      | Pierrot assistant store        | per user × scope             | multi-user migration       | **never** editorial metrics  |

`temple_log` warning: it contains historical entry, navigation, incomplete and
ritual rows, may contain legacy free text, and one action can produce more than
one row. It must not be the primary counting source for new reporting. `[D]`

Dates in the "reliable since" column are migration dates. They prove when a
schema was written, not that it exists in production. A later stage must verify
each table before relying on it. `[U]`

## 3. Flow / UNFRAMED metrics

### FLOW-PUB-COUNT — published Flow items

- **Definition:** published, public Flow records whose `published_at` falls in
  the window. Drafts and private records are excluded.
- **Source:** `items` (`status='published'`, `visibility='public'`).
- **Period:** any window; day/week/month.
- **Grain:** per item.
- **Limits:** `published_at` can be backdated by an editor; counts describe the
  declared publication date, not the moment the row was created.
- **Existing implementation:** `calculateMetrics()` in `lib/flow-issue/build.ts`
  (pure, tested) counts `published.length` and explicitly excludes drafts.

### FLOW-PUB-TYPE — composition by type

- **Definition:** the same published set grouped by `items.type`
  (`note`, `article`, `link`, `photo`, `video`, `quote`).
- **Source:** `items.type`.
- **Limits:** a link whose preview carries the text still counts as `link`; type
  describes the author's chosen form, not information density.
- **Reusable:** `calculateMetrics().byType`.

### FLOW-PUB-LANG — composition by language

- **Definition:** published items grouped by `items.lang`.
- **Limits:** legacy rows may carry a mismatched language; the existing
  `quality.langFieldMismatch` metric measures that. Do not silently "fix" it.

### FLOW-OWN-EXTERNAL — own vs external material

- **Definition:** `own` = `note`/`photo`, or a `source_url` on `merkurov.love`;
  everything else is `external`.
- **Source:** `isOwn()` in `lib/flow-issue/build.ts`.
- **Limits:** this is an editorial classification, not proof of authorship. It
  exists to separate Anton's own material from curated outside links.

### FLOW-PER-DAY — daily cadence

- **Definition:** published items per UTC day in the window.
- **Source:** `calculateMetrics().perDay`.

### FLOW-PUB-DELAY — publication delay

- **Definition:** median seconds between `created_at` and `published_at`.
- **Limits:** measures workflow latency, not audience behaviour. Never present as
  engagement.

### FLOW-CROSSPOST-STATUS — delivery state per channel

- **Definition:** for each published item, the state of `telegram`, `bluesky`,
  `facebook`, `threads` in `items.metadata.crosspost.channels`.
- **Allowed states:** `pending`, `publishing`, `published`, `failed`, `skipped`.
- **Rule:** `failed` with `uncertain=true` is not a failure and not a success; it
  requires explicit owner retry.
- **Source:** `lib/flow/distribution.ts` (pure reader) and `distributions` mirror.

### UNF-PUB-COUNT — publications delivered to UNFRAMED

- **Definition:** items with Telegram crosspost state `published`, restricted to
  the channel whose numeric id is registered as UNFRAMED.
- **Source:** crosspost state `chatId` + message ids.
- **Blocker:** the repository does not pin which channel
  `TELEGRAM_CHANNEL_ID` points at. Until a channel registry exists, the honest
  label is **"published to Telegram"**, not "published to UNFRAMED". `[U]`
- **Limits:** one item may produce several messages (text parts, media groups).
  Count **items**, not `messageIds.length`, unless the metric is explicitly
  "messages delivered".

### UNF-DELIVERY-HEALTH — delivery failures

- **Definition:** Telegram crosspost states `failed` (with `uncertain` split out)
  in the window.
- **Use:** operational health only. Never editorial content.

### Not available (do not fabricate)

| Wanted metric                    | Status  | Why                                                         |
| -------------------------------- | ------- | ----------------------------------------------------------- |
| Channel views per post           | absent  | No Bot API/MTProto read path in the repo.                   |
| Reactions, forwards, shares      | absent  | No storage, no ingestion.                                   |
| Subscriber count / growth        | absent  | `getChatMemberCount` is not called; no history table.       |
| Comment activity                 | absent  | No linked discussion group evidence; no ingestion.          |
| Click-through to `merkurov.love` | partial | Site analytics exist, but are not joined to Telegram posts. |
| UNFRAMED audience demographics   | absent  | Not available from the current Telegram surface.            |

`analytics_metrics_daily` stores website/search metrics from GA4/Umami/GSC
(`migrations/2026-11-30_website_analytics.sql`). It is **site** traffic, not
Telegram reach, and must stay labelled that way even if a future join by URL is
added.

## 4. Temple / Heart & Angel metrics

### TPL-VIGIL-SPARKS — accepted sparks per window

- **Definition:** accepted Vigil sparks whose completion time is inside the
  window.
- **Primary source:** `temple_analytics_events` where
  `event_name='ritual_complete' AND ritual='VIGIL_SPARK'`, deduplicated by
  `event_key` (`vigil_spark:<heartId>:<sparkAt>`).
- **Why this source:** it is the only table with a unique idempotency key and a
  server-derived timestamp for every completion, and it is already the
  documented completion contract. `[D]`
- **Reliable since:** the analytics migration (2026-11-27). Before that, the
  source does not exist.
- **Known undercount:** the analytics write is best-effort after the spark
  commits. If it fails, the spark is real but not counted. The outbox is the
  closest cross-check; it is not a replacement (do not sum).
- **Cross-checks (never summed):**
  - `vigil_channel_outbox` rows by `spark_at` — one row per accepted spark, but
    only since 2026-11-28 and only for announcements that were enqueued;
  - `vigil_spark_claims` — current cooldown rows, no per-spark history;
  - `temple_log` rows with `event_type IN ('VIGIL','VIGIL_SPARK')` — legacy
    approximation, may include duplicates.

### TPL-VIGIL-LIFETIME — lifetime sparks

- **Definition:** all-time accepted sparks.
- **Source:** `vigil_spark_metrics.lifetime_total` (trigger-maintained, seeded
  from the canonical log).
- **Limits:** it is a lifetime counter, not a window metric; subtracting two
  reads is not a substitute for `TPL-VIGIL-SPARKS`.
- **Existing implementation:** `lib/vigil/analytics.ts`
  (`buildVigilMetrics`, `VIGIL_METRICS_METHODOLOGY`).

### TPL-VIGIL-PARTICIPANTS — unique and returning identities

- **Definition:** distinct stable identity keys (`tg:` / `sb:`) with ≥ 1 spark;
  returning = > 1 spark.
- **Source:** `vigil_spark_metrics` (`unique_participants`,
  `returning_participants`, `telegram_participants`, `supabase_participants`).
- **Limits:** identities, not people. A person with two accounts is two keys.
  Tracking starts when `vigil_spark_claims` exists; no backfill. `[D]`
- **Repeat rate:** `returning / unique`, bounded 0..1, `null` when unique = 0.

### TPL-VIGIL-ANNOUNCEMENTS — Telegram notifications sent

- **Definition:** `vigil_channel_outbox` rows with `status='sent'` in the window.
- **Meaning:** a **Telegram delivery**, not another spark.
- **Rule:** `sent ≤ accepted sparks`. If announcements exceed sparks, the cause
  is a data bug, not a growth metric.
- **Source:** `vigil_channel_outbox` (one `event_key` per spark).

### TPL-RITUAL-STARTS / TPL-RITUAL-COMPLETIONS

- **Definition:** `ritual_open` events and `ritual_complete` events.
- **Source:** `temple_analytics_events`, unique `event_key`.
- **Limits:** `ritual_open` counts intent, not completion. Client beacons may be
  lost; completions are server-derived and more trustworthy.
- **Conversion:** `completions / starts`, bounded, `null` without starts.

### TPL-RITUAL-BY-TYPE

- **Definition:** completions grouped by canonical ritual
  (`VIGIL_SPARK`, `CAST`, `ABSOLUTION`, `ASH`, `MEDITATION`, `WHISPER`,
  `TRIBUTE`, `HEARTANDANGEL`, `SILENCE`).
- **Source:** `temple_analytics_events.ritual` through
  `buildTempleAnalyticsReport().byRitual`.
- **Limits:** aliases are normalized (`LETITGO → ASH`, `CALM → MEDITATION`).
  Unknown legacy values appear as `UNKNOWN` and are not presented as a ritual.
- **Absolution privacy:** identity is never published for Absolution, even when
  `is_public_identity` is true (`lib/temple/feed.ts`). Counts are allowed; names
  are not.

### TPL-SESSIONS / TPL-VISITORS / TPL-PAGEVIEWS

- **Definition:** distinct 30-minute session keys; distinct HMAC visitor keys;
  `page_view` events.
- **Source:** `temple_analytics_sessions` / `buildTempleAnalyticsReport`.
- **Limits:** refresh is a new page view, same session; guest and signed-in keys
  are never merged. Not "people".

### TPL-RETURNING-D1 / D7

- **Definition:** visitors active on at least two UTC days (returning); active
  on the next UTC day (D1); active on/after the seventh UTC day (D7).
- **Limits:** cohorts near the end of the window cannot have returned yet; no
  projection.

### TPL-CHANNEL-SPLIT — `web` vs `telegram`

- **Definition:** the same metrics split by `channel` (`web` / `telegram`).
- **Use:** separates Mini App traffic from web traffic. Do not sum these into a
  "total people" metric.

### TPL-MATERIALS — new Heart & Angel material

- **Definition:** a new Journal issue or an explicitly recorded material release.
- **Source:** `letters` (`kind='issue'`, `published=true`, `publishedAt`) plus a
  manual editorial input for content that has no table.
- **Limits:** there is no automatic "new Heart & Angel artwork" table. Do not
  infer releases from file timestamps or storage listings.

### TPL-AUTH-USERS — Temple Mini App identities

- **Definition:** rows in `temple_users` (Telegram identities that completed
  initData auth).
- **Limits:** **not** channel subscribers. A person can subscribe without ever
  opening the Mini App, and vice versa. Never label this "audience".

### Not available

| Wanted metric                          | Status  | Why                                                  |
| -------------------------------------- | ------- | ---------------------------------------------------- |
| @heartandangel subscribers             | absent  | Not stored; no `getChatMemberCount` call.            |
| Post views / reactions                 | absent  | No Telegram read path.                               |
| Vigil sparks per day before 2026-11-27 | absent  | Analytics started then; `temple_log` is legacy only. |
| Cast/Absolution content                | private | Never leaves the ritual; only counts are available.  |
| Unique humans                          | absent  | Identity keys cannot be resolved to people.          |

## 5. Entity classification (must stay separate)

| Entity               | Example                                 | Counts as a user action? | Counts as a ritual? | Counts as a notification? |
| -------------------- | --------------------------------------- | ------------------------ | ------------------- | ------------------------- |
| Accepted spark       | `vigil_spark_claims` conditional update | yes                      | yes                 | no                        |
| Spark log row        | `temple_log` `VIGIL_SPARK`              | same event               | same event          | no                        |
| Outbox row           | `vigil_channel_outbox`                  | no                       | no                  | pending/sending           |
| Outbox sent message  | `status='sent'`                         | no                       | no                  | yes                       |
| Analytics completion | `ritual_complete`                       | yes                      | yes                 | no                        |
| Analytics page view  | `page_view`                             | yes (attention)          | no                  | no                        |
| `ENTER` / `NAV` log  | `temple_log`                            | infrastructure           | no                  | no                        |
| `MODAL_OPEN`         | `temple_log`                            | intent only              | no                  | no                        |
| Crosspost delivery   | `metadata.crosspost` / `distributions`  | no                       | no                  | delivery                  |

## 6. Deduplication rules

### D-1 Flow publication

- Identity: `items.id`.
- One publication = one row, regardless of how many Telegram messages it
  produced.
- `items.metadata.crosspost.channels.<channel>` is per item × channel and is
  idempotent by state; `distributions` is unique on `(item_id, channel)`.

### D-2 Telegram delivery

- Identity: `(item_id, channel)` in crosspost state.
- `messageIds` are delivery artifacts; they are not publications.
- `uncertain=true` is excluded from both success and failure counts until the
  owner resolves it.

### D-3 Telegram update replay

- Identity: `ingest_log.idempotency_key` + update lease. A retried webhook cannot
  create a second item or a second answer.

### D-4 Vigil spark

- Identity: one accepted claim, then one `event_key` per surface:
  - outbox: `sha256(identityKey + sparkAt)`;
  - analytics: `vigil_spark:<heartId>:<sparkAt>`.
- **Counting source:** analytics completion.
- **Never** add outbox rows, `temple_log` rows and analytics rows together.

### D-5 Temple ritual

- Identity: analytics `event_key` (`temple:ritual_complete:<log id>`,
  `cast:<record id>`, or the stable server key for the ritual).
- The report also de-duplicates by `event_key` defensively.
- `temple_log` is joined only to attribute a legacy period, never to add a second
  count for the same completion.

### D-6 Notifications

- Identity: `(telegram_user_id, event_key)` in
  `telegram_notification_deliveries`; outbox `event_key` for Vigil.
- Delivery retries never create a new logical event.

### D-7 Editorial reposts

- No editorial post may repeat a source event that was already used in the last
  14 days in the same channel.
- Related events inside a 6-hour window are merged into one post before the
  frequency rules are applied.
- Cross-channel copying (Unframed → main) is allowed only as an explicitly
  selected editorial item with added context, never as an automatic mirror.

## 7. Comparability matrix

| Metric family       | Day | Week | Month | Delta to previous period           | Notes                                  |
| ------------------- | --- | ---- | ----- | ---------------------------------- | -------------------------------------- |
| Flow publications   | yes | yes  | yes   | yes                                | same source, equal windows             |
| Flow by type        | yes | yes  | yes   | yes                                | small samples: show counts, not shares |
| Telegram delivery   | yes | yes  | yes   | yes                                | operational, not editorial             |
| Vigil sparks        | yes | yes  | yes   | only after 2026-11-28              | analytics start bounds the window      |
| Vigil lifetime      | n/a | n/a  | n/a   | no                                 | lifetime counter only                  |
| Vigil identities    | no  | yes  | yes   | only when both periods are tracked | identities, not people                 |
| Ritual starts       | yes | yes  | yes   | only after 2026-11-27              | beacon loss is possible                |
| Ritual completions  | yes | yes  | yes   | only after 2026-11-27              | server-derived                         |
| Sessions / visitors | yes | yes  | yes   | only after 2026-11-27              | pseudonymous keys                      |
| D1 / D7 return      | no  | yes  | yes   | no projection                      | end-of-window cohorts are incomplete   |
| Channel reach       | no  | no   | no    | no                                 | data absent                            |

Rule of thumb for small numbers: if a window has fewer than 5 events, show the
absolute count and skip percentages. Percentages on tiny samples read as
precision that does not exist.

## 8. Read-only verification queries (owner or operator only)

Do not run from the application. Do not mutate. Use a read-only connection or
the SQL editor with service role and record the timestamp.

```sql
-- FLOW-PUB-COUNT, last 24h / 7d
select
  count(*) filter (where published_at >= now() - interval '24 hours') as d1,
  count(*) filter (where published_at >= now() - interval '7 days') as d7
from public.items
where status = 'published' and visibility = 'public';

-- FLOW-PUB-TYPE, last 7d
select type, count(*)
from public.items
where status = 'published' and visibility = 'public'
  and published_at >= now() - interval '7 days'
group by type
order by count(*) desc;

-- Telegram delivery state, last 7d
select
  metadata #>> '{crosspost,channels,telegram,status}' as status,
  count(*)
from public.items
where status = 'published' and visibility = 'public'
  and published_at >= now() - interval '7 days'
group by 1;

-- Vigil sparks by day (primary source)
select date_trunc('day', occurred_at) as day, count(*)
from public.temple_analytics_events
where event_name = 'ritual_complete' and ritual = 'VIGIL_SPARK'
  and occurred_at >= now() - interval '7 days'
group by 1 order by 1;

-- Vigil announcements (delivery, not sparks)
select date_trunc('day', sent_at) as day, count(*)
from public.vigil_channel_outbox
where status = 'sent' and sent_at >= now() - interval '7 days'
group by 1 order by 1;

-- Temple ritual completions by type
select ritual, count(*)
from public.temple_analytics_events
where event_name = 'ritual_complete'
  and occurred_at >= now() - interval '7 days'
group by 1 order by 2 desc;

-- Lifetime Vigil metrics
select * from public.vigil_spark_metrics;
```

Any query that fails because a table or view is missing is itself evidence: the
migration is not applied, and the corresponding block must be omitted rather
than filled with zero.

## 9. Editorial blocks enabled by these metrics

| Block               | Allowed content                                            | Forbidden                          |
| ------------------- | ---------------------------------------------------------- | ---------------------------------- |
| Flow                | publication count, type mix, 1–3 selected items with links | "views", "reach", "audience"       |
| UNFRAMED            | delivered item count, delivery health                      | calling deliveries "views"         |
| Temple              | sparks, identities, rituals, sessions, conversion          | calling identities "people"        |
| Heart & Angel       | Vigil volume, ritual mix, new issue                        | subscriber counts, private content |
| Personal activity   | own Flow items, Journal issue, explicit project milestone  | inferred authorship, private DMs   |
| Pierrot observation | interpretation of the above, clearly authored by Pierrot   | invented facts, external news      |

## 10. Open questions for the owner

1. Should `TELEGRAM_CHANNEL_ID` be documented in the channel registry as
   UNFRAMED, or should a new explicit `UNFRAMED_CHANNEL_ID` be introduced
   (without removing the old variable)?
2. Is `getChatMemberCount` acceptable as a daily subscriber snapshot for
   @unframed_am / @heartandangel / @merkurov_am, once the bot is an
   administrator? It gives a number, not growth history.
3. Which timezone should define the editorial "day" for Daily Summary? The repo
   uses `Europe/London` for owner-facing settings; storage stays UTC.
4. Is `temple_log` allowed as a legacy-only approximation for periods before
   2026-11-27, clearly labelled, or should those periods be reported as
   unavailable?
