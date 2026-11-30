# Pierrot Telegram inline HTTP 400 and `PGRST205` — diagnosis and fix

Date: 2026-11-30
Scope: `lib/pierrot/telegram/inline.ts`, `lib/pierrot/telegram/botApi.ts`,
`lib/pierrot/telegram/surfaces.ts`, `lib/pierrot/telegram/lifecycle.ts`,
`migrations/2026-11-29_pierrot_telegram_update_leases.sql`,
`scripts/audit-migration-history.mjs` and their tests.

No bot token, authorization header, message body, user id, chat id or inline
query id is printed in this document or in the application diagnostics.

## 1. What was reproduced

The inline surface builds one `InlineQueryResultArticle` and sends it through
`answerInlineQuery`. Two independent defects were found by serializing the
actual payload against the Bot API schema:

### 1.1 Invalid `InlineQueryResultsButton` shape (deterministic 400)

Telegram's `InlineQueryResultsButton` is:

```
text            string   required
web_app         object   optional
start_parameter string   optional (1-64 chars, [A-Za-z0-9_-])
```

`buildInlineAnswer()` used to emit:

```json
{ "text": "Open @PierrotAi_bot", "type": "switch_pm", "parameter": "inline" }
```

There is no `type` or `parameter` field. If extra fields are ignored, the button
has neither `start_parameter` nor `web_app`; Telegram rejects that button with
HTTP 400. This affected every empty query, short query, owner-only notice and
error article — all paths that render a `switch_pm` button. It also meant the
text retry repeated the same invalid button.

Fix: the button is now serialized exactly as
`{ "text": "...", "start_parameter": "inline" }` (sanitized to
`[A-Za-z0-9_-]{1,64}`). A test asserts the exact key set.

### 1.2 Rich Message rejection lost the answer (the visible regression)

`answerInlineQuery` is atomic: when Telegram returns HTTP 400 the answer was not
sent. The retry correctly downgraded `rich_message` to `text`, but the retry body
was a static placeholder:

```
<b>Pierrot</b>
Open the private chat to view this answer.
```

It did not contain the question or the answer. This is the observed "Pierrot
replaces a real answer with an invitation" regression.

Fix: `textOnlyInlineAnswer()` converts the Rich Message HTML into Telegram's
text HTML dialect:

- the quoted question (`<blockquote>`) and the answer body are kept verbatim;
- `strong/em/ins/strike/del` are normalised to `b/i/u/s`;
- `p`, headings, lists, tables and `<br>` are converted to line breaks,
  bullets and column separators (Telegram text mode does not support those
  tags; sending them is itself a 400 class);
- `<script>`/`<style>` are removed with their content;
- raw `<`, `>` and bare `&` are escaped; existing entities are preserved;
- unsafe links (`javascript:` etc.) lose the tag but keep their text;
- the result is truncated at 4096 raw HTML characters without splitting an
  entity and with all open tags closed.

### 1.3 Documented Telegram 400/404/network classes

The application now classifies only by the API response, never by assumptions:

| Class | Evidence | Behaviour |
| --- | --- | --- |
| `400` with a parse/entity/result description | `error_code = 400`, not ambiguous | one atomic text retry, now with the full answer |
| `400` invalid `InlineQueryResultsButton` | payload had no `start_parameter`/`web_app` | fixed at serialization; regression test |
| `400` `message_text` over 4096 chars | generated payload length | bounded conversion; regression test |
| `404` / "method not found" | `error_code = 404` | treated as rich-unsupported, text fallback |
| network / timeout | no HTTP response, `ambiguous = true` | never retried; a duplicate is worse than a retry |
| `429` | `parameters.retry_after` | retained in safe diagnostics, not retried blindly |

The exact production `description` string from Telegram was **not** available in
this environment: there are no production credentials or Telegram tokens here,
and the execution contract forbids reading secrets or calling production. The
classes above are deterministic from the serialized payload and the public Bot
API schema. The production log line should be checked with the new diagnostics
(section 2) before declaring the production cause closed.

## 2. Safe Telegram diagnostics

`callTelegramApi` now keeps a `TelegramApiErrorInfo` with:

- `method` (for example `answerInlineQuery`);
- `errorCode` (`error_code` or HTTP status);
- `description` (max 300 chars, bot token redacted, control characters
  stripped);
- `retryAfter`;
- `ambiguous` (true only when no HTTP response was received);
- `correlationId` (opaque `tgq_…`/`tgg_…` hash supplied by the surface).

`telegramApiDiagnostic(error)` returns exactly these fields. Surface failure
logs include the same object under `telegram`, next to the existing
`correlationId`, `stage`, `outcome` and `durationMs`.

It never contains the token, request body, answer text, sender id, chat id or
inline query id. Tests assert that a 400, 404, 429 and network failure keep the
diagnostic fields and never leak a payload or token.

## 3. `PGRST205` root cause and production state

`PGRST205` is returned by PostgREST when the requested relation is not in its
schema cache. For `public.telegram_update_leases` there are three possible
causes, checked in this order:

1. the table does not exist in the database;
2. it exists but is not in an exposed schema / the role cannot see it;
3. it exists but the PostgREST schema cache is stale.

Repository evidence and the previous production audit
(`docs/audits/pierrot-telegram-webhook-idempotency-2026-11-29.md`) establish
that `public.telegram_update_leases` is **absent from the production database**,
which explains cause 1. The application therefore fell back to `ingest_log`.
The larger `2026-12-17_pierrot_telegram_multiuser.sql` is future-dated and was
deliberately not used as proof that the table exists.

The minimal, additive migration is:

```
migrations/2026-11-29_pierrot_telegram_update_leases.sql
```

It creates only `telegram_update_leases`, enables RLS, revokes all privileges
from `public`/`anon`/`authenticated`, grants them to `service_role`, and now
issues `notify pgrst, 'reload schema'` so the cache refresh is deterministic
after the migration commits. No policy is created, so browser roles remain
deny-by-default.

**No production DDL was executed.** Applying the migration is an owner action.

Read-only verification after applying it (no row contents, no secrets):

```sql
select to_regclass('public.telegram_update_leases') is not null as table_present;

select c.relrowsecurity
from pg_class c
where c.oid = 'public.telegram_update_leases'::regclass;

select grantee, privilege_type
from information_schema.role_table_grants
where table_schema = 'public' and table_name = 'telegram_update_leases'
order by grantee, privilege_type;

select count(*) from public.telegram_update_leases;

-- migration history: the minimal lease migration must appear exactly once
select version, name, inserted_at
from supabase_migrations.schema_migrations
where name ilike '%telegram_update_leases%'
   or version like '20261129%'
order by version;
```

The repository audit script now reports the lease table, its index and client
grants separately:

```
DATABASE_URL=... node scripts/audit-migration-history.mjs
```

`drift.missingTelegramUpdateLease` is true until the migration is applied.
Note that `DATABASE_URL` is read from the operator environment; this task did
not read it or any `.env` file.

## 4. Update lifecycle when the lease table is unavailable

The behaviour is explicit and fail-closed:

1. `telegram_update_leases` is tried first (`claimed`/`reclaim`/`in_progress`/
   `duplicate`/`failed_permanent`/`unavailable`).
2. If it is unavailable (including `PGRST205`), the existing `ingest_log`
   unique-key claim is used. A successful row is permanent deduplication.
3. If both stores are unavailable, the webhook answers `503` with `Retry-After`
   and **does not run the handler**, so Telegram retries instead of silently
   losing the update.
4. A pre-delivery failure releases/fails the claim and stays retryable.
5. The first confirmed Telegram send marks the update `completed` immediately,
   so a crash after sending cannot produce a second reply.
6. A live lease answers `503` (retry), an expired lease is reclaimed, and the
   attempt budget stops after five attempts.

Tests cover missing table, live lease, expired lease, reclaim, complete, fail,
concurrent workers, redelivery, pre/post-delivery failure and both stores
unavailable.

## 5. Changed files

- `lib/pierrot/telegram/inline.ts` — valid button, Rich→text fallback, escaping,
  truncation.
- `lib/pierrot/telegram/botApi.ts` — `method` + `correlationId` diagnostics,
  token/description sanitisation, `telegramApiDiagnostic`.
- `lib/pierrot/telegram/surfaces.ts` — pass correlation ids, log safe Telegram
  diagnostics.
- `lib/pierrot/telegram/delivery.ts` and `app/api/pierrot/route.ts` — carry the
  existing assistant correlation id into Rich Message delivery, so private-chat
  diagnostics have the same fields.
- `migrations/2026-11-29_pierrot_telegram_update_leases.sql` — PostgREST cache
  reload after commit.
- `scripts/audit-migration-history.mjs` — separate lease table/index/grant
  report.
- Tests: `inline.test.ts`, `surfaces.test.ts`, `botApi.test.ts` (new),
  `leaseLifecycle.test.ts` (new), `delivery.test.ts`, `leaseMigration.test.ts`.

## 6. Verification performed

- `pnpm typecheck` — passed.
- `pnpm exec eslint <touched files>` — passed.
- `pnpm test --runInBand lib/pierrot/telegram` — 15 suites, 97 tests passed.

Not performed in this environment:

- production migration history / production table inspection (no database
  credentials; forbidden by the execution contract);
- production deploy or preview;
- real `@PierrotAi_bot` smoke test (no token, no owner authorization; forbidden
  by the contract);
- production build (explicitly excluded by the execution contract for this
  task).

## 7. Required production smoke test (owner)

After applying the migration and deploying through the normal owner-approved
process:

1. Ordinary inline question: full one-time answer in the inline result.
2. Cyrillic question: same answer, no mojibake, question preserved.
3. Long answer: result is ≤4096 characters, truncated once, not a placeholder.
4. Rich answer: renders as Rich Message; force `TELEGRAM_RICH_MESSAGES=0` to
   confirm the same content arrives as text.
5. Force a Rich rejection: the text fallback contains the original question and
   the answer body.
6. Replay the same webhook update: HTTP 200 `{ duplicate: true }`, no second
   Telegram message.
7. Query the lease row for the tested update: `state = completed` exactly once.
8. Confirm the production log line contains `method`, `errorCode`,
   `description`, `correlationId` and no token/message/id.
