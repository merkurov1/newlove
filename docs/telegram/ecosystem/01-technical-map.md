# 01 — Technical map of the existing Telegram integrations

Read-only audit, 2026-11-28. Evidence marks: `[P]` public production preview,
`[R]` repository code, `[D]` existing document, `[U]` unverified.

## 1. Shape of the system

```text
                    ┌──────────────────────────────┐
Telegram users ───► │ /api/pierrot (grammY)        │──► /api/pierrot-web
                    │ PIERROT_BOT_TOKEN            │    (internal secret,
                    │ private / group / inline /   │     verified headers)
                    │ guest                        │
                    └───────────┬──────────────────┘
                                │ owner-only /flow
                                ▼
                    ┌──────────────────────────────┐
Flow admin ───────► │ lib/flow/publish.ts          │──► lib/flow/crosspost.ts
                    │ items + metadata.crosspost   │      ├─ Telegram  (TELEGRAM_CHANNEL_ID)
                    └──────────────────────────────┘      ├─ Bluesky
                                                          ├─ Facebook
                                                          └─ Threads

Temple Mini App ──► /api/temple/auth (initData) ──► temple session
Vigil spark ──────► /api/vigil/claim ──► vigil_spark_claims
                                      ├─ temple_log (VIGIL_SPARK)
                                      ├─ vigil_channel_outbox ──► TEMPLE_BOT_TOKEN
                                      │                          └─► @heartandangel
                                      └─ temple_analytics_events

Legacy ───────────► /api/telegram/webhook (draft ingestion)
                    /api/bot (owner research bot)
```

There is **no edge from the editorial side to @merkurov_am** in the current
code. That edge does not exist and must not be improvised inside the crosspost
module. `[R]`

## 2. Bot identities

Token values are never read or printed. Only environment variable names appear
here.

| Purpose                      | Token env (name only)                                                  | Inbound endpoint               | Chat surfaces                                                                | Outbound targets                                                       | State                                 |
| ---------------------------- | ---------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------- |
| Pierrot assistant            | `PIERROT_BOT_TOKEN`                                                    | `POST /api/pierrot`            | private DM, private topics, group/supergroup, inline, guest, channel updates | DM replies, Flow crosspost channel, owner notifications, Whisper voice | live `[R]` `[P]`                      |
| Temple / Heart & Angel       | `TEMPLE_BOT_TOKEN`                                                     | `POST /api/temple/auth`        | Telegram Mini App session, identity link                                     | one anonymous Vigil post to @heartandangel                             | live `[R]` `[P]`                      |
| Legacy owner research        | `TELEGRAM_BOT_TOKEN`                                                   | `POST /api/bot`                | owner DM                                                                     | `CHANNEL_ID` photo via the `pub_post` callback (legacy)                | code present, use unknown `[R]` `[U]` |
| Legacy content webhook       | first of `PIERROT_BOT_TOKEN`, `OSIRIS_BOT_TOKEN`, `TELEGRAM_BOT_TOKEN` | `POST /api/telegram/webhook`   | allowed users only                                                           | none (creates Flow drafts)                                             | code present `[R]` `[U]`              |
| Unframed publisher proposals | `TELEGRAM_BOT_TOKEN`                                                   | `POST /api/unframed/telegram`  | web form                                                                     | `TELEGRAM_CHAT_ID` (not a channel publication)                         | code present `[R]`                    |
| Whispers                     | `PIERROT_BOT_TOKEN` → `TELEGRAM_BOT_TOKEN` fallback                    | `POST /api/whispers`, `/reply` | web/bot                                                                      | admin chat voice/message                                               | code present `[R]`                    |

Rules already enforced by existing documentation:

- one bot token → exactly one webhook URL; `getWebhookInfo` before any change;
- `/api/pierrot` is the primary bot; `/api/bot` and `/api/telegram/webhook` are
  legacy endpoints and must not share a token with it. `[D]`

`docs/telegram-operations.md` and `docs/telegram/pierrot-multiuser-production.md`
contain the owner-only webhook procedure. This audit did not call Telegram. `[U]`

## 3. Endpoint and auth inventory

| Endpoint                       | Caller                     | Authentication                                                                         | Purpose                                                           |
| ------------------------------ | -------------------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| `/api/pierrot`                 | Telegram                   | optional secret-token enforcement (`TELEGRAM_WEBHOOK_ENFORCE_SECRET`), owner allowlist | assistant, owner commands, Flow publish, callbacks, notifications |
| `/api/pierrot-web`             | server-to-server / browser | internal secret, Supabase session, or verified Telegram headers                        | shared Pierrot AI pipeline                                        |
| `/api/bot`                     | Telegram                   | optional secret-token enforcement                                                      | legacy owner research bot                                         |
| `/api/telegram/webhook`        | Telegram                   | mandatory `X-Telegram-Bot-Api-Secret-Token`, fails closed                              | legacy Flow draft ingestion                                       |
| `/api/telegram/share/prepared` | Mini App                   | verified initData + `PIERROT_BOT_TOKEN`                                                | prepared inline messages                                          |
| `/api/temple/auth`             | Mini App                   | verified initData with `TEMPLE_BOT_TOKEN`                                              | Temple session + `temple_users` upsert                            |
| `/api/temple/identity/link`    | Mini App + Supabase        | fresh initData (5 min) **and** Supabase access token, `confirm: true`                  | explicit identity link ceremony                                   |
| `/api/temple/analytics`        | beacon / owner             | client: allowed event names; report: `requireAdminFromRequest`                         | pseudonymous analytics + aggregate report                         |
| `/api/temple/log`              | public legacy utility      | rate limit only; message is re-written through `publicTempleTraceMessage`              | legacy trace row                                                  |
| `/api/vigil/claim`             | Mini App / web             | resolved stable identity (`tg:` / `sb:`), 24 h cooldown                                | accepted spark, outbox, analytics                                 |
| `/api/unframed/telegram`       | publisher form             | rate limit only                                                                        | proposal notification to `TELEGRAM_CHAT_ID`                       |
| `/api/flow/items`              | admin                      | `requireAdminFromRequest`                                                              | create/publish Flow item + crosspost                              |

## 4. `/api/pierrot` handler inventory

Registered in `app/api/pierrot/route.ts`.

| Handler                                | Who it serves                       | Guard                                                           |
| -------------------------------------- | ----------------------------------- | --------------------------------------------------------------- | --------- | ---------- | ------------------ |
| `/start`, `/help`                      | everyone                            | private welcome only for owner/admin; otherwise generic         |
| `/flow`, `flow:mode:*`, `flow:again`   | owner only                          | `isTelegramAdmin` + private context                             |
| `/cancel`                              | owner flow mode / public flow state | mode lookup                                                     |
| `/end`, `/status`, `/human`            | owner + human handoff               | owner session state                                             |
| `/settings`, `notif:toggle:*`          | owner only                          | admin check + notification preferences                          |
| `/privacy`, `/delete`, `/memory`       | public and owner                    | profile-scoped store, opt-in memory                             |
| `message:text`                         | private + addressed group turns     | channel posts ignored; bot senders ignored; group needs address |
| `message:photo` / `voice` / `document` | private + addressed group turns     | same address rule; group media only when addressed              |
| `hp:accept                             | decline                             | status                                                          | end:<id>` | owner only | admin check + UUID |
| `p:<base64>` callback                  | public                              | prompt length + callback size limits                            |

Two properties matter for this project:

- **Channel posts are never answered.** `bot.on('message:text')` returns early
  when `ctx.chat.type === 'channel'`. The assistant is not a channel publisher.
  `[R]`
- **Group turns require address.** A mention, a reply to the bot or a command
  is required. Anything else returns before the AI call. This is deliberate and
  documented. `[R]`

### Personal-assistant profile

`authorizePersonalAssistantUpdate` fails closed: it needs the exact webhook
secret, and rejects group, supergroup and channel contexts. This profile is a
private-chat-only surface. `[R]`

## 5. Context and memory isolation (verified)

`lib/pierrot/telegram/context.ts` defines a surface and a scope key:

| Surface   | Scope key                                        |
| --------- | ------------------------------------------------ |
| `private` | `private`                                        |
| `topic`   | `private:t<threadId>`                            |
| `group`   | `group:<chatId>` or `group:<chatId>:t<threadId>` |
| `inline`  | `inline:<senderId>`                              |
| `guest`   | `guest:<chatId>`                                 |

`lib/pierrot/telegram/store.ts` stores profiles in dedicated tables:

- `pierrot_tg_profiles` — one row per `(telegramUserId, scopeKey)`;
- `pierrot_tg_messages` — transcript filtered by profile UUID;
- `pierrot_tg_memories` — opt-in memories filtered by profile UUID.

There is no method that joins profiles, no link to owner history, Brain,
projects, analytics or the owner Media Archive. `[R]`

`/api/pierrot-web` re-validates the scope on the server. Examples: a
`group:<chatId>` key requires `chatType` group/supergroup **and** the matching
chat id; `private` requires `chatId === senderId`; inline and guest scopes become
ephemeral and skip storage entirely. A supplied owner credential is rejected on
this path. `[R]`

Consequence for the community group: each participant has their own profile
inside that group scope, and the model receives only the addressed message,
Telegram-supplied reply/quote text, and that participant's own profile history
in that scope. It does not fetch group history and cannot read other
participants' profiles. `[R]`

## 6. Flow → Telegram / UNFRAMED

| Fact                                                        | Evidence                                                 |
| ----------------------------------------------------------- | -------------------------------------------------------- |
| Default channels are Telegram + Bluesky                     | `lib/flow/crosspost.ts` (`defaultRequestedChannels`)     |
| Facebook and Threads are independent                        | `migrations/2026-11-13_flow_crosspost_meta_channels.sql` |
| Canonical state is `items.metadata.crosspost.channels`      | `lib/flow/crosspost.ts`, `lib/flow/distribution.ts`      |
| `distributions` is a mirror, not the source of truth        | `mirrorDistributions` in `lib/flow/crosspost.ts`         |
| Already-published channels are not reposted                 | `selectChannels` + per-channel state                     |
| Timeouts become `uncertain`, not `published`                | `CrosspostChannelState.uncertain`                        |
| Direct Telegram publish uses slug `tg-<chat>-<message>`     | `lib/telegram/flowPublish.ts` + `lib/flow/publish.ts`    |
| Telegram bot used for crosspost prefers `PIERROT_BOT_TOKEN` | `lib/flow/telegram.ts` (`telegramConfig`)                |

The channel target is resolved from
`TELEGRAM_CHANNEL_ID | PIERROT_CHANNEL_ID | OSIRIS_CHANNEL_ID`. Public evidence
shows Flow posts landing in @unframed_am as **Pierrot**, which is consistent
with that configuration, but the repository alone cannot prove the numeric id.
`[R]` `[P]` `[U]`

**Not present:** any concept of "main channel" in the crosspost engine, any
second Telegram channel target, or any per-channel editorial selection. `[R]`

## 7. Temple → Heart & Angel

| Fact                                    | Evidence                                                        |
| --------------------------------------- | --------------------------------------------------------------- |
| One accepted spark → one anonymous post | `lib/vigil/channelPost.ts` (`VIGIL_CHANNEL_MESSAGE`)            |
| Sender is the Temple bot                | token `TEMPLE_BOT_TOKEN`                                        |
| Default channel is `@heartandangel`     | `lib/vigil/channelPost.ts` (`DEFAULT_TEMPLE_CHANNEL_ID`)        |
| Failure never changes the spark result  | `publishVigilChannelPost` returns a result; caller ignores      |
| Durable delivery + retry                | `vigil_channel_outbox` + `/api/cron/vigil-outbox` (every 5 min) |
| One event key per spark                 | `vigilChannelEventKey = sha256(identityKey + sparkAt)`          |
| Delivery lock                           | conditional `status = 'pending'` → `sending` update             |

Public evidence: @heartandangel shows the exact message from sender **Temple of
Love** multiple times per day. `[P]`

## 8. Data model (tables that matter here)

| Table                                       | Written by                     | Contains                                            | Privacy                                         |
| ------------------------------------------- | ------------------------------ | --------------------------------------------------- | ----------------------------------------------- |
| `items`                                     | Flow publish / admin           | publications, `type`, `lang`, timestamps, metadata  | public read for published+public                |
| `items.metadata.crosspost.channels`         | crosspost                      | per-channel status, ids, hashes, attempts           | canonical crosspost state                       |
| `distributions`                             | crosspost mirror               | `telegram/mastodon/bluesky/facebook/threads` status | service role                                    |
| `ingest_log`                                | Telegram ingestion             | idempotency keys for update delivery                | service role                                    |
| `telegram_flow_sessions`                    | `/flow` mode                   | 30-min publish mode per user/chat                   | service role                                    |
| `telegram_notification_preferences`         | `/settings`                    | owner categories                                    | service role                                    |
| `telegram_notification_deliveries`          | notification helper            | `(user, event_key)` dedupe claim                    | service role                                    |
| `pierrot_tg_profiles/messages/memories`     | Telegram assistant store       | per user × scope                                    | service role, isolated                          |
| `temple_users`                              | `/api/temple/auth`             | Telegram identity that opened the Mini App          | service role                                    |
| `temple_log`                                | rituals, legacy public utility | operational event log, may contain legacy raw text  | service role only; public feed via server route |
| `temple_analytics_events`                   | server + beacon                | pseudonymous events with unique `event_key`         | service role                                    |
| `temple_analytics_sessions`                 | server                         | 30-min visit sessions                               | service role                                    |
| `vigil_hearts`                              | `/api/vigil/claim`             | the one shared heart                                | public read, service write                      |
| `vigil_spark_claims`                        | `/api/vigil/claim`             | per-identity 24 h cooldown                          | service role                                    |
| `vigil_spark_stats` / `vigil_spark_metrics` | trigger / view                 | lifetime snowball count                             | service role                                    |
| `vigil_channel_outbox`                      | `/api/vigil/claim`             | one row per accepted spark announcement             | service role                                    |
| `temple_identity_links`                     | identity link ceremony         | explicit Supabase ↔ Telegram link                  | service role                                    |
| `letters`                                   | Journal / Flow issue           | `kind='issue'`, `lang`, `published`, `publishedAt`  | public read for published                       |
| `flow_ai_context`                           | publish pipeline               | retrieval context for Flow items                    | service role                                    |

## 9. Deduplication mechanisms already present

| Layer                 | Mechanism                                                              |
| --------------------- | ---------------------------------------------------------------------- |
| Telegram update       | `ingest_log` unique `idempotency_key` (`telegram:pierrot:<updateId>`)  |
| Telegram update lease | `telegram_update_leases` for slow-webhook retries                      |
| Flow direct publish   | deterministic slug `tg-<chat>-<message>`; unique `(lang, slug)`        |
| Crosspost             | per-channel state, `contentHash`, `uncertain` never auto-retried       |
| Crosspost mirror      | `distributions` unique `(item_id, channel)`                            |
| Notifications         | `telegram_notification_deliveries` unique `(user, event_key)`          |
| Vigil spark           | conditional 24 h update lock on `vigil_spark_claims`                   |
| Vigil announcement    | `vigil_channel_outbox.event_key` primary key + conditional claim       |
| Temple analytics      | unique `event_key`; deterministic server keys; defensive report dedupe |
| Flow issue / journal  | row id dedupe while paginating                                         |

Full metric-level dedupe rules are in
[02-metrics-inventory.md](./02-metrics-inventory.md#6-deduplication-rules).

## 10. Production evidence (public, read-only, 2026-11-28)

Snapshot method: `https://t.me/s/<channel>` parsed for message `datetime`
attributes and sender labels; `https://t.me/<group>` for group metadata. No
owner credentials, no Bot API, no private data.

### @unframed_am — Flow / UNFRAMED

- Title: **Unframed**, 4 subscribers; counters: 112 photos, 3 videos, 131 links. `[P]`
- Recent public window: 14 messages from 2026-11-26T06:01Z to 2026-11-28T15:27Z.
- 13 of 14 have sender label **Pierrot**; daily counts 5 / 4 / 5.
- Message bodies include `[ Flow ]` links and `[ Flow ]` source cards.

### @heartandangel — Temple / Heart & Angel

- Title: **Heart & Angel**, 212 subscribers; 1.54K photos, 263 videos, 29 files, 1.2K links. `[P]`
- Recent window: 15 messages from 2026-11-26T10:02Z to 2026-11-28T16:51Z.
- 10 of 15 have sender label **Temple of Love** and the Vigil text
  `Зажгли ещё одно сердечко. ❤️ / Открыть храм`.
- The rest are forwards from Unframed and from the main channel; forward
  mechanics are not implemented in the repo. `[U]`

### @merkurov_am — main channel (already exists)

- Title: **Art x Love x Money**, 141 subscribers; 732 photos, 115 videos, 17 files, 843 links. `[P]`
- Bio: `Art is Love 🎨♥️💸 Since 1259 A.D. 🌐 ³ http://merkurov.love`. `[P]`
- Recent window: 20 messages from 2026-11-21T08:16Z to 2026-11-28T15:27Z.
- Author label: **Anton Merkurov** for 19 of 20; daily counts:
  3, 2, 3, 1, 2, 1, 5, 3 (21 → 28 November).
- Content includes manual posts, links to the Journal, forwards from Unframed and
  Heart & Angel, and one forwarded Pierrot Dev notification (a DM to the owner,
  forwarded manually). `[P]`
- No comment/reply widget or linked discussion group is visible. `[P]` `[U]`

### @merkurov_art — community group (already exists)

- Public group title `🎨❤️💰`, description **Communication hub**, 4 members. `[P]`
- No bot configuration for this group exists in the repository. `[R]`

## 11. Verified / unverified matrix

| Claim                                                       | Status                  |
| ----------------------------------------------------------- | ----------------------- |
| Flow crossposts reach @unframed_am                          | verified `[P]`          |
| Vigil announcements reach @heartandangel                    | verified `[P]`          |
| Main channel is Anton's manual channel                      | verified `[P]`          |
| Main channel has an automated publisher                     | **no** `[R]`            |
| Group exists and is public                                  | verified `[P]`          |
| Pierrot participates proactively in the group               | **no** `[R]`            |
| Pierrot answers only when addressed in groups               | verified `[R]`          |
| Telegram contexts are isolated per user × scope             | verified `[R]`          |
| Group and channel history are separated                     | verified `[R]`          |
| Bot is admin of @merkurov_am / @merkurov_art                | unknown `[U]`           |
| `TELEGRAM_CHANNEL_ID` equals @unframed_am                   | unknown `[U]`           |
| Webhook URLs and allowed updates                            | unknown `[U]`           |
| Applied migrations match `migrations/`                      | unknown `[U]`           |
| Channel views/reactions/forwards are available in code/data | **no** `[R]`            |
| Discussion Group is linked to the main channel              | no evidence `[P]` `[U]` |

## 12. Gaps that block a safe implementation

1. **No main-channel publisher, registry or publication journal.** Any existing
   "send to channel" helper is bound to a single configured Flow channel.
2. **Channel identity is not pinned anywhere.** Without a registry, "published to
   UNFRAMED" cannot be distinguished from "published to whichever channel the
   environment points at".
3. **No reach data.** Views, reactions, forwards, subscriber history and
   comment activity are absent. They must not be simulated.
4. **No group allowlist, kill switch, initiative budget or moderation policy.**
   The only existing protection is "require address".
5. **No approval workflow.** Owner commands exist in DM, but there is no
   draft → approve → publish path for a channel post.
6. **Legacy `temple_log` is not a metrics source.** It is an operational log with
   historical raw text and possible duplicates; analytics tables are the
   dependable source.
7. **Manual forwards between channels are invisible.** Current cross-channel
   repetition is not recorded and cannot be de-duplicated automatically until a
   registry/journal exists.

These gaps are addressed only as **proposals** in
[05-implementation-plan.md](./05-implementation-plan.md).
