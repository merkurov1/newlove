# Telegram Inline hotfix — 2026-11-29 (attempt 3 / recovery)

## Scope and recovery audit

This is the third attempt at task `d97eca54-5aac-4b78-8dab-ddd4fc24e584`.
The previous work was **not discarded**; both commits were inspected before
editing:

| Attempt | Commit | Result |
| --- | --- | --- |
| 1 | `3738a511` | 8 files, full inline deadline/fallback/diagnostics implementation. 64 Telegram tests passed; TypeScript and ESLint passed. OpenCode exited 1 before the PR step. |
| 2 | `0f61d540` | 7 files, added `QUERY_ID_INVALID` handling and corrected documentation. 73 Telegram tests passed; TypeScript and ESLint passed. OpenCode exited 1 before the PR step. |

Attempt 2 was built on attempt 1, so attempt 1's code and tests are already in
the branch. This attempt keeps that work, closes the remaining gaps found in
review, and re-runs every check to an explicit exit code 0.

**Why OpenCode exited 1:** there is no session log, stack trace, failing test or
type error in the repository for either attempt. Both commits were produced
successfully and the recorded test/typecheck runs passed. The only observable
failure is process termination after the work was committed and before the PR
step. No code or test failure can be attributed to either exit; this attempt
therefore verifies each command independently and leaves the tree runnable.

PR #216 (`1d0baf23`, merge `db5631ef`) only added the user's question as a quote
block. Its `verification_status` is `not_run`; a READY Vercel deployment was
never proof that Telegram delivered an inline answer.

## What PR #216 changed (and did not change)

- Added `sourceText` to `readInlineQuery`, preserving line breaks separately from
  the compacted routing query.
- Prepended `<blockquote>question</blockquote>` to both rich and text payloads.
- Added regression tests and passed the same quote through the cache/media paths.

It did **not** touch the pre-existing invalid inline results button, the 12-second
backend wait, guest HTML escaping, or the missing lifecycle table. Those are the
pre-existing failure modes this hotfix addresses.

## Telegram API contract evidence

Checked against the current Bot API documentation:

- `InlineQueryResultsButton` **must use exactly one** of `web_app` or
  `start_parameter`. The old code sent an inline-keyboard shaped object
  (`{ text, type: "switch_pm", parameter }`), which Telegram rejects with a 400
  before showing any result. This object is used for empty/short queries,
  owner-only archive notices and error results.
- `InputRichMessageContent` allows only previously uploaded Telegram files. A
  rich inline payload containing `<img>`, `<video>`, `<audio>`, `<figure>`,
  `<tg-document>`, `<tg-collage>`, `<tg-slideshow>` or `<tg-map>` with an
  external URL is rejected (`Invalid inline message content specified`).
- Rich HTML supports `<blockquote>` with `<br>` line breaks. Legacy HTML
  (`parse_mode: HTML`) supports `<blockquote>` with literal newlines. The quote
  added by PR #216 is therefore **valid** and is not the cause.
- `answerInlineQuery` answers a short-lived query id. Telegram rejects an answer
  that arrives after the client's window with
  `query is too old and response timeout expired or query ID is invalid`. The
  previous 12-second backend wait routinely outlived that window.

## Root causes fixed

### 1. Invalid inline results button (pre-existing)

Fixed to `{ text, start_parameter }`. This removes a deterministic 400 that
fired while the user was still typing and on owner/error results — exactly the
kind of failure observed before PR #216.

### 2. Backend wait outliving the inline query id (pre-existing)

The old handler waited up to 12 seconds and only then called `answerInlineQuery`.
The handler now has:

- 8-second hard handler budget;
- 5-second backend cap;
- 2.5-second delivery cap;
- 2-second reserve for `answerInlineQuery`;
- no backend call at all when less than one second remains.

An expired/invalid query id is detected from the API description and is **not**
retried as a rich-content rejection, because no payload can succeed once the id
is gone. Detection covers the human-readable sentence plus `QUERY_ID_INVALID`,
`query_id_invalid` and `BOT_RESPONSE_TIMEOUT`.

### 3. Rich inline content with external media (pre-existing)

The inline adapter refuses to send media-bearing rich HTML inline and uses the
text channel with the same answer instead. Guest rich results apply the same
check.

### 4. Guest text fallback was unescaped and used a placeholder

`guestArticle` sent raw assistant Markdown as `parse_mode: HTML`; a `<` or `&`
in an answer produced a 400. When rich was rejected, the guest handler replaced
the answer with the user's prompt and the title “Open the private chat”. Both are
fixed: rich and text payloads are built together from the same answer, text is
HTML-escaped, and a rejected rich payload repeats the full answer as text.

### 5. The quote itself

Not a cause. Both payload forms are valid and are covered by tests. The text
fallback uses literal line breaks because the legacy HTML parser does not accept
`<br>`; the rich payload uses `<br>` because its parser does.

## Text fallback content guarantees

- The fallback is built from the **same rich HTML Telegram rejected**, converted
  to plain text (headings, lists, code blocks and link targets preserved), then
  HTML-escaped. If no rich HTML exists, a conservative Markdown-to-text pass is
  used. Underscores are never stripped, so `snake_case` identifiers survive.
- The original question is prepended unchanged (Cyrillic, punctuation, line
  breaks) up to Telegram's query/result limits, with the answer truncated — not
  the question.
- No placeholder (“Open the private chat”) is used for a rich rejection.
- Code-block content, HTML special characters, long answers and missing
  `sourceText` are all tested.

## Diagnostics (temporary, content-free)

Every inline/guest surface log now includes:

- `errorCode` (`telegram_400`, …) and sanitized `errorDescription`;
- `payloadKind` (`rich_message` / `text`);
- `fallback`;
- `backendDurationMs` and `deliveryDurationMs`;
- `queryExpired`;
- `richRejectionCode` / `richRejectionDescription` when a fallback was used.

Sanitization removes bot tokens, raw token-shaped strings, URLs, e-mails,
usernames, long numeric ids, long hex strings and long opaque ids. Short quoted
technical tokens such as `"blockquote"` are kept so a parse error is actionable;
any other quoted fragment is redacted because it may echo user text. Logs never
contain the inline query, answer text, sender id, chat id or inline query id.
Correlation ids are random per request, not hashes of a Telegram id.

The old logs contained only `telegram_400`; the exact historical API description
was discarded before it reached storage and cannot be reconstructed. Future 400s
will carry the sanitized description, which is why this task closes only after
the deployed diagnostic line is read on production.

## Schema drift: `telegram_update_leases`

Production reported `PGRST205` for `public.telegram_update_leases` while
`lib/pierrot/telegram/lifecycle.ts` queried it. The table exists only inside
`migrations/2026-12-17_pierrot_telegram_multiuser.sql`, which is explicitly
review-only and must not be applied wholesale for this hotfix.

Two safe changes:

1. `migrations/2026-12-20_pierrot_telegram_update_leases.sql` is a focused,
   additive, review-only migration containing **only** the lease table, index,
   RLS and service-role grant. It does not create profiles, messages or memories.
   The migration is not auto-applied by the Supabase integration because it is
   not under `supabase/`; it must be reviewed and applied manually with a
   version greater than the production maximum.
2. The runtime now degrades gracefully while the table is absent: a missing
   table is cached for 60 seconds, the failing INSERT is skipped, `PGRST205` is
   no longer logged on every update, and the existing legacy ingest-log claim is
   used. When the migration is applied, leases are picked up within a minute.

The retry/backoff migration `2026-12-16_pierrot_dev_execution_retry.sql` was not
assumed; this hotfix does not depend on its fields.

## Tests added or strengthened

- rich success;
- rich rejection → full text fallback with the original question;
- Telegram 400 on both rich and text fallback;
- expired and invalid query ids (`QUERY_ID_INVALID`, `query_id_invalid`, old
  query, response timeout), with no pointless retry;
- slow backend stopping before the query window closes;
- HTML special characters and Cyrillic;
- preserved line breaks;
- long question + answer;
- missing `sourceText`;
- identifiers with underscores and link targets preserved in fallback;
- headings/lists converted from rich HTML;
- valid `start_parameter` button serialization;
- cache-hit path without a second backend call;
- external-media rich HTML using the text channel;
- guest rich rejection preserving the answer, not a placeholder;
- control characters and lone surrogates;
- sanitized diagnostics (technical tag kept, quoted user fragment redacted);
- lifecycle lease: missing table degrades silently, missing state is cached,
  claim/duplicate/in-progress/reclaim paths;
- focused lease migration is additive and contains only the lease table.

## Commands run in this attempt

```bash
pnpm exec jest lib/pierrot/telegram --runInBand
pnpm typecheck
pnpm exec eslint <touched files>
```

Each command exited 0; the Telegram suite reports 84 passing tests.

## Production confirmation still required

Unit tests cannot prove production delivery, and this environment has no
`PIERROT_BOT_TOKEN`, Vercel token or production log access. GitHub Deployments
reports the current Production deployment as successful at `ee01a12` (main),
which predates this branch; the hotfix itself is therefore **not deployed**.
Before closing the task the deployed commit must be confirmed:

1. Apply the focused lease migration after review (or confirm the graceful
   degradation line is absent and the legacy claim path is used).
2. Send an ordinary `@PierrotAi_bot <question>` inline query from a non-owner
   account and select the result; confirm the question and full answer arrive.
3. Repeat with a one-character query and an owner-only archive query; the
   switch-to-PM button must render (no 400).
4. Read `[Pierrot TG surface]` logs:
   - success: `stage=completed`, a `payloadKind`, `fallback=false`, non-null
     backend/delivery durations;
   - forced rich rejection: `fallback=true`, `richRejectionDescription` with the
     sanitized API text, and the same answer delivered as text;
   - expired id: `queryExpired=true` and no retry.
5. If a 400 still appears, `errorDescription` now identifies the exact Bot API
   message without exposing user data. Do not close the task until that line and
   an actual Telegram inline answer are confirmed.

`verification_report.verification_status` remains `not_verified` until steps 1–4
are performed on the deployed commit.
