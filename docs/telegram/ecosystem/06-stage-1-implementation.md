# 06 — Stage 1 implementation notes (read-only metrics + channel registry)

Status: **implemented in code, not deployed or reconciled against production**.
This note records what Stage 1 does, which mappings are proven, and which
mappings remain blocked. Evidence marks follow [README.md](./README.md#evidence-legend).

## Scope actually implemented

- `lib/telegram/ecosystem/channels.ts` — typed channel registry and loud identity
  diagnostic. It stores numeric chat ids and token environment-variable **names**
  only.
- `lib/telegram/ecosystem/metrics/flow.ts` — Flow publication, type, language,
  own/external, per-day, delay and crosspost-delivery readers.
- `lib/telegram/ecosystem/metrics/temple.ts` — Vigil spark, ritual, announcement,
  session, visitor, page-view, lifetime and Journal release readers.
- `lib/telegram/ecosystem/metrics/windows.ts` — UTC windows, equal-length
  comparison windows and `reliableSince` gate.
- `lib/telegram/ecosystem/digest.ts` — private dry-run Daily Summary text. Every
  number carries its source and UTC window.
- `app/api/telegram/ecosystem/daily-summary/route.ts` — owner-only GET preview
  and POST owner-DM delivery. Body-supplied user/chat ids are ignored.
- `migrations/2026-11-28_telegram_channel_registry.sql` — additive registry
  table, RLS enabled, service-role only, with a matching rollback file.

No Flow/Temple delivery path, webhook, token value, cron or public channel send
was changed or added.

## Channel mapping evidence

| Registry key      | Identity                                                                                     | Evidence                                                             | Status                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `main`            | `@merkurov_am`                                                                               | Public preview in [01-technical-map.md](./01-technical-map.md) `[P]` | Username proven; numeric id not needed for Stage 1 and left `NULL`                          |
| `unframed`        | Configured Flow target: `TELEGRAM_CHANNEL_ID \| PIERROT_CHANNEL_ID \| OSIRIS_CHANNEL_ID`     | Current code `lib/flow/telegram.ts` `[R]`                            | Numeric id **unresolved** until a production read-only check pins it in `telegram_channels` |
| `heart_and_angel` | Configured Vigil target: `TEMPLE_CHANNEL_ID \| HEART_AND_ANGEL_CHANNEL_ID \| @heartandangel` | Current code `lib/vigil/channelPost.ts` `[R]`                        | Username default proven in code; numeric id **unresolved** until pinned                     |

The registry table is deliberately **not** seeded with guessed ids for UNFRAMED
or Heart & Angel. Until the owner adds the real ids, the metric service reports
`UNFRAMED delivered items` as unavailable and prints the loud diagnostic:

`CHANNEL IDENTITY UNVERIFIED: ... Telegram delivery is NOT labelled UNFRAMED.`

When the configured Flow id and the pinned registry id differ, the diagnostic is
`CHANNEL IDENTITY MISMATCH: ... NOT relabelled UNFRAMED.`

## Owner reconciliation procedure

1. Apply the registry migration manually after review (never automatically).
2. Resolve the real numeric ids from a read-only production check, for example
   `getChat` / `getChatMemberCount` through the existing bot credentials, or the
   live `items.metadata.crosspost.channels.telegram.chatId` values.
3. Insert the two rows into `public.telegram_channels`:
   `('unframed', <numeric id>, <username>, 'unframed', 'PIERROT_BOT_TOKEN', true, 'registry_table')`
   and the Heart & Angel equivalent with `TEMPLE_BOT_TOKEN`.
4. Run the Stage 1 digest for 7 consecutive days and reconcile every number with
   the read-only queries in
   [02-metrics-inventory.md](./02-metrics-inventory.md#8-read-only-verification-queries).
5. Record any mismatch instead of editing the diagnostic away.

## Read-only SQL used for reconciliation

The canonical queries are in
[02-metrics-inventory.md](./02-metrics-inventory.md#8-read-only-verification-queries).
For the digest window, replace the relative intervals with the same explicit UTC
bounds that the digest prints, for example:

```sql
-- Flow publication count
select count(*)
from public.items
where status = 'published' and visibility = 'public'
  and published_at >= '2026-11-28T00:00:00Z'
  and published_at <  '2026-11-29T00:00:00Z';

-- Telegram delivery split
select
  metadata #>> '{crosspost,channels,telegram,status}' as status,
  (metadata #>> '{crosspost,channels,telegram,uncertain}')::boolean as uncertain,
  count(*)
from public.items
where status = 'published' and visibility = 'public'
  and published_at >= '2026-11-28T00:00:00Z'
  and published_at <  '2026-11-29T00:00:00Z'
group by 1, 2;

-- Vigil sparks: canonical analytics source only
select count(*) from (
  select distinct event_key
  from public.temple_analytics_events
  where event_name = 'ritual_complete'
    and ritual = 'VIGIL_SPARK'
    and occurred_at >= '2026-11-28T00:00:00Z'
    and occurred_at <  '2026-11-29T00:00:00Z'
) s;

-- Vigil announcements: delivery only, never added to sparks
select count(*)
from public.vigil_channel_outbox
where status = 'sent'
  and sent_at >= '2026-11-28T00:00:00Z'
  and sent_at <  '2026-11-29T00:00:00Z';
```

A missing table or failed query means the corresponding digest block is omitted,
not zero-filled.

## Remaining blockers before Stage 1 can be marked complete

- Production numeric ids for UNFRAMED and Heart & Angel are not proven in this
  repository and remain unresolved.
- The 7-day owner DM soak and its SQL reconciliation require production access and
  are not performed by this task.
- Deployment status is owned by the runner; this task only supplies the code.
