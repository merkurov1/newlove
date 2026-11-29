# Pierrot Telegram webhook — production idempotency and owner audit

Date: 2026-11-29
Scope: `app/api/pierrot/route.ts`, `lib/pierrot/telegram/*`,
`lib/telegram/updateIdempotency.ts`, migrations and production configuration.

No tokens, secrets, message bodies or private memory appear in this document.

## 1. Reported symptoms

- The bot sends the same answer more than once.
- The owner account is no longer recognized in the private chat.

## 2. Confirmed production facts

- `public.telegram_update_leases` is absent in the production database.
  Lease reads/writes log PGRST205 and the HTTP API reports 404.
- `public.temple_users` contains a row for the owner's Telegram id. This proves
  the id reaches Temple; it is not and must not be a Pierrot owner credential.
- `public.temple_identity_links` is also absent. That table belongs to the
  separate Temple identity-link feature (`/api/temple/identity/link`). The
  Pierrot webhook never imports `lib/temple/**`, so this 404 is unrelated to
  bot authorization and must not be mixed into the Pierrot fix.

## 3. Root cause of duplicate answers

The duplicate was not caused only by the missing lease table. The exact
sequence was:

1. `POST /api/pierrot` claims the update. With the lease table missing, the
   claim is `unavailable` and the code falls back to the durable
   `ingest_log` unique key.
2. The webhook then used grammY `webhookCallback(bot, 'std/http')`.
   `webhookCallback` applies an internal **10 second** timeout by default
   (`node_modules/grammy/out/convenience/webhook.js`), with
   `onTimeout: 'throw'`.
3. Owner and public model requests legitimately run for 50–55 seconds
   (`lib/pierrot/telegram/gateway.ts` and
   `lib/pierrot/personalAssistant/gateway.ts`).
4. At 10 seconds the callback rejected. The route's catch block treated this as
   a handler failure, deleted the `ingest_log` claim (or marked the lease
   failed) and returned 500.
5. The original handler was **still running** and delivered its answer.
6. Telegram retried the update because of the 500. The claim had been released,
   so the retry was accepted and delivered a second answer.

The timeout rejection was indistinguishable from a real handler failure in the
old code, so the retry/recovery logic actively created duplicates.

## 4. Fix

### 4.1 No internal webhook timeout

`webhookCallback` was removed. The route now:

- validates the webhook secret itself (same 401 behaviour when enforcement is
  on),
- calls `bot.init()` once and then `bot.handleUpdate(payload)` directly,
- acknowledges only after the handler finishes.

There is no artificial 10 second deadline. The platform's `maxDuration = 60`
and the existing 50–55 second model timeouts remain the outer bound.

### 4.2 Delivery-aware finalisation

`lib/pierrot/telegram/processTelegramUpdate.ts` owns the claim/finish boundary:

- the claim is taken before any handler runs;
- the handler runs inside an `AsyncLocalStorage` request context
  (`lib/pierrot/telegram/requestContext.ts`);
- every confirmed Telegram send marks the update delivered;
- the **first** confirmed delivery immediately marks the lease `completed`;
- a failure **after** delivery is acknowledged and never retried;
- a failure **before** delivery releases the legacy claim or marks the lease
  `failed`, so the next Telegram delivery can safely retry.

This closes the crash-after-send window: even if the process dies immediately
after sending, a redelivered update is answered as `duplicate`.

### 4.3 Claim order and fail-closed behaviour

`lib/pierrot/telegram/updateClaim.ts` keeps the existing order:

1. lease claim (`telegram_update_leases`);
2. only when the lease store is unavailable, the old `ingest_log` claim;
3. if both are unavailable, HTTP 503 with `Retry-After` and no handler run.

A completed lease or a successful `ingest_log` row is permanent deduplication.
The legacy row is released only for a pre-delivery failure.

## 5. Owner recognition and isolation

- Owner ids now resolve through one module,
  `lib/pierrot/telegram/owner.ts`:
  `PIERROT_OWNER_TELEGRAM_ID`, `MY_TELEGRAM_ID` and
  `TELEGRAM_ALLOWED_USER_IDS`.
- Usernames and message text are never read for authorization.
- `isTelegramAdmin()` now requires both the numeric owner id and
  `isOwnerRequestVerified()`. When a webhook secret is configured, the update
  must carry the matching `X-Telegram-Bot-Api-Secret-Token`; a missing or wrong
  header disables owner mode. The public assistant keeps the documented opt-in
  behaviour when no secret is configured.
- Human-presence and notification checks use the same verified-owner gate.
- The shared `/api/pierrot-web` owner check
  (`isVerifiedTelegramOwnerRequest`) uses the same owner set, so the bot and the
  backend cannot disagree about the owner id.
- `temple_users` and `temple_identity_links` are never consulted.

## 6. Migration

Apply manually after review:

```
migrations/2026-11-29_pierrot_telegram_update_leases.sql
```

It creates only `public.telegram_update_leases`, enables RLS, revokes all from
`public`, `anon` and `authenticated`, and grants all to `service_role`. No RLS
policy is created, so the table is deny-by-default for every non-service role.

`migrations/2026-12-17_pierrot_telegram_multiuser.sql` remains a separate
manual-review feature. It is dated later than this audit and is not required for
webhook idempotency.

Safe production verification (no row contents, no secrets):

```sql
-- table exists
select to_regclass('public.telegram_update_leases') is not null as lease_table_present;

-- RLS and grants
select relrowsecurity
from pg_class
where oid = 'public.telegram_update_leases'::regclass;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name = 'telegram_update_leases'
order by grantee, privilege_type;

-- counts only
select state, count(*) from public.telegram_update_leases group by state;
```

## 7. Environment checklist (booleans only)

Run in an environment that already has the production variables loaded:

```
node scripts/telegram/verify-pierrot-owner-env.mjs <expected-owner-id>
```

The script prints booleans only: whether the expected id is in
`TELEGRAM_ALLOWED_USER_IDS`, whether `PIERROT_OWNER_TELEGRAM_ID` /
`MY_TELEGRAM_ID` match, whether the internal secret exists, and whether webhook
secret enforcement is on. It never prints an id, username, token or secret.

The server-side diagnostic is also content-free:

```
curl -s -H "x-pierrot-internal: $PIERO_API_SECRET" \
  "https://www.merkurov.love/api/pierrot?owner_id=<expected-owner-id>"
```

The response reports `owner.owner_id_probe_present` and the allowlist/owner-env
consistency booleans. It never echoes the probe id or any secret.

If the expected id is absent:

1. add it to `TELEGRAM_ALLOWED_USER_IDS` in the Production environment, or set
   `PIERROT_OWNER_TELEGRAM_ID`;
2. keep `PIERROT_OWNER_TELEGRAM_ID` and `MY_TELEGRAM_ID` equal if both exist;
3. set `TELEGRAM_WEBHOOK_ENFORCE_SECRET=1` and register the webhook with the
   same `secret_token`;
4. redeploy. This is an owner action; the automation runner must not change
   production env or deploy.

## 8. Production smoke test

Use a non-production test update first where possible.

1. Send one private message from the owner account.
   Expected: exactly one answer, owner context present.
2. Redeliver the same update id (Telegram retry simulation or a manual POST with
   the same `update_id`).
   Expected: HTTP 200 `{ duplicate: true }`; no second Telegram message.
3. Send one message from an ordinary Telegram account.
   Expected: public answer only; no owner tools, Brain or memory.
4. Force a model timeout before delivery.
   Expected: a retryable error answer and a released/failed claim; a subsequent
   delivery may answer once.
5. Force a failure after delivery.
   Expected: no retry; the already delivered answer is not duplicated.
6. Query `telegram_update_leases` for the tested update.
   Expected: `state = completed` and no repeated sends for the same id.

## 9. Correlating production evidence safely

Update ids and correlation ids are routing metadata, not message content. The
following queries return no message bodies and no secrets:

```sql
-- legacy claims for Pierrot updates
select idempotency_key, source, received_at, item_id
from public.ingest_log
where idempotency_key like 'telegram:pierrot:%'
order by received_at desc
limit 50;

-- lease lifecycle for the same window
select update_id, state, attempts, error_code, received_at, completed_at, updated_at
from public.telegram_update_leases
order by updated_at desc
limit 50;
```

Structured application logs contain `correlationId`, `stage`, `outcome` and
`durationMs` only (`lib/pierrot/personalAssistant/diagnostics.ts`). They never
contain the message, the answer or the secret. A duplicate is confirmed when one
update id has two `completed`/sent outcomes, or when an update that timed out at
~10 seconds has a later retry with a second delivery.

## 10. Regression tests

```
pnpm test --runInBand \
  lib/pierrot/telegram/__tests__/processTelegramUpdate.test.ts \
  lib/pierrot/telegram/__tests__/owner.test.ts \
  lib/pierrot/telegram/__tests__/leaseMigration.test.ts \
  lib/pierrot/personalAssistant/__tests__/webhookAuth.test.ts \
  lib/knowledge/rag/__tests__/rag.test.ts
```

Covered cases: redelivered update, concurrent delivery, pre-delivery failure,
post-delivery failure, expired lease recovery, retry budget exhaustion,
fail-closed storage, owner allowlist match/mismatch, username rejection and
public-user isolation.
