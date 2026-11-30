# Pierrot Telegram — multi-user production checklist

This document covers the parts that cannot be automated safely from code. It
never contains tokens or secret values.

## 1. Database

### 1a. Webhook idempotency (apply first)

Production was missing `public.telegram_update_leases`, so every webhook call
logged PGRST205/404 and fell back to `ingest_log`. Apply the minimal additive
migration after review:

```
migrations/2026-11-29_pierrot_telegram_update_leases.sql
```

It creates only `telegram_update_leases`, enables RLS, revokes access from
`public`/`anon`/`authenticated` and grants it to `service_role`. No policy is
created, so the table is deny-by-default outside the service role.

The migration ends with `notify pgrst, 'reload schema'`. `PGRST205` means
PostgREST has no entry for the relation in its schema cache; after the
migration commits, the notification makes the new table visible immediately.
Until then the webhook falls back to `ingest_log` (see below). The exact
diagnosis and the read-only verification SQL are in
`docs/audits/pierrot-telegram-inline-400-pgrst205-2026-11-30.md`.

This file is intentionally separate from the larger multiuser migration: the
lease table is required for exactly-once webhook delivery, while the profile
tables are a separate feature.

### 1b. Multi-user profiles (optional feature)

`migrations/2026-12-17_pierrot_telegram_multiuser.sql` is dated later and is
explicitly marked "prepared for manual review". It creates
`pierrot_tg_profiles`, `pierrot_tg_messages`, `pierrot_tg_memories` and (again)
`telegram_update_leases`, enables RLS and grants access only to `service_role`.
Review its date, scope and current production schema before applying it. It is
not needed for update idempotency. The older
`2026-12-14_pierrot_personal_assistant.sql` remains in use for the existing
isolated personal profile.

Until the lease migration is applied, the webhook falls back to the existing
`ingest_log` deduplication. Multi-user memory/history profiles require the
multiuser migration.

## 2. Environment

Required for the bot itself:

- `PIERROT_BOT_TOKEN`
- `NEXT_PUBLIC_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `PIERO_API_SECRET` (server-to-server secret shared with `/api/pierrot-web`)

Recommended:

- `NEXT_PUBLIC_APP_URL`
- `PIERROT_BOT_USERNAME` (default `PierrotAi_bot`)
- `PIERROT_BOT_ID` (numeric id; optional)
- `TELEGRAM_ALLOWED_USER_IDS` (owner allowlist)
- `TELEGRAM_WEBHOOK_ENFORCE_SECRET=1`
- `TELEGRAM_WEBHOOK_SECRET` (the value registered as `secret_token`)
- `TELEGRAM_RICH_MESSAGES=0` only to force the legacy HTML fallback

Owner-only inline/guest Media Archive access additionally requires webhook
secret enforcement. Without a verified secret the owner flag is not trusted.

## 3. Bot API settings

Run:

```
pnpm telegram:configure
```

The script reads `getMe`, applies `setMySettings` when the API server supports
it, and prints `getWebhookInfo` with `allowed_updates`. It never calls
`setWebhook` or `deleteWebhook` and never deletes pending updates.

Desired settings:

- `supports_inline_queries: true`
- `supports_guest_queries: true`
- `can_join_groups: true`
- `can_read_all_group_messages: false` (Group Privacy Mode stays on)
- `has_topics_enabled: true`
- `allows_users_to_create_topics: true`
- `has_topic_sidebar: true`

If `setMySettings` is unavailable, configure the same values in BotFather:

1. `/mybots` → `@PierrotAi_bot` → Bot Settings → Inline Mode → Enable.
2. Bot Settings → Group Privacy → keep enabled.
3. Bot Settings → Topics in private chats → enable, allow users to create topics.
4. Bot Settings → Guest Mode → enable, if the entry is present.

## 4. Webhook

Do not re-register blindly. Inspect the current webhook first:

```
curl -s "https://api.telegram.org/bot$PIERROT_BOT_TOKEN/getWebhookInfo"
```

Only if `allowed_updates` is an explicit list missing `guest_message`,
`inline_query` or `message`, update it once with the same URL and secret:

```
{
  "url": "https://www.merkurov.love/api/pierrot",
  "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
  "allowed_updates": [
    "message",
    "edited_message",
    "channel_post",
    "callback_query",
    "inline_query",
    "chosen_inline_result",
    "guest_message"
  ],
  "drop_pending_updates": false
}
```

Never pass `drop_pending_updates: true`.

Server-side check:

```
curl -s -H "x-pierrot-internal: $PIERO_API_SECRET" \
  https://www.merkurov.love/api/pierrot
```

The response reports `getMe`, `getWebhookInfo` and whether secret enforcement is
active. It is read-only.

## 5. Production verification (manual)

Unit tests do not prove production behaviour. Verify with at least two ordinary
Telegram accounts plus the owner account, on iOS, Android and Desktop:

1. **Isolation** — user A and user B each say “Запомни, что меня зовут …”, then
   ask “Что ты помнишь?”. Neither sees the other’s name. Repeat in two private
   topics; topic histories do not mix.
2. **Public vs owner** — a public user asks for a project, Brain, analytics or
   Media Archive; no owner data appears. The owner in the private chat keeps the
   existing owner answers and Flow commands.
3. **Inline** — `@PierrotAi_bot <question>` in a group, a channel and a DM.
   The user chooses and sends the result. Owner-only Media Archive results are
   available only to the owner and are marked personal.
4. **Guest** — summon the bot in a group where it is not a member. It answers in
   the same chat using only the referenced message. It does not read history.
5. **Mention/reply** — in a normal group, an unrelated message is ignored. A
   mention and a reply to the bot both answer. Reply analysis uses the quoted
   message, not another message.
6. **Topics** — two private topics keep separate history, typing indicators and
   callbacks land in the right topic.
7. **Rich/fallback** — a long structured answer renders on current clients. Set
   `TELEGRAM_RICH_MESSAGES=0` and confirm the same answer still arrives as HTML
   and is split at Telegram's limit. For inline results, a rejected Rich payload
   is retried as text with the original question and answer body preserved, never
   as a "open the private chat" placeholder.
8. **Duplicates** — resend the same update (or simulate a slow webhook). Only one
   answer is produced. A crashed processing lease is reclaimed after expiry.
9. **Provider failure** — simulate 429/timeout. The user receives a retryable
   error answer; inline shows the private-chat fallback; nothing is silently lost.
10. **Security** — a request without the webhook secret cannot perform owner
    inline/guest actions; callback data never authorizes the owner.

## 6. Rollback

The migration is additive. Application rollback can ignore the new tables. Do
not drop tables or the lease rows during an incident; rebuild the previous
deployment and keep the data.
