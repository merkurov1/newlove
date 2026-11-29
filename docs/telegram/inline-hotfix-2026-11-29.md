# Telegram Inline hotfix — 2026-11-29

## Context

PR #216 added the user's original question as a blockquote in inline results. Its
verification status was `not_run`; a READY Vercel deployment was not treated as
proof. Production logged:

```text
[Pierrot TG surface] stage=delivery errorCode=telegram_400
```

The same error class existed before PR #216, so the quote was not assumed to be
the cause.

## Root causes found

1. **Invalid `InlineQueryResultsButton` shape.** `answerInlineQuery` requires the
   button object to contain `text` plus exactly one of `start_parameter` or
   `web_app`. The old code sent `{ text, type: 'switch_pm', parameter }`, which the
   Bot API rejects with a 400 before any result is shown. This affected empty,
   short, owner-only and error inline results, i.e. it reproduced on every query
   while the user was still typing.
2. **Backend wait longer than the inline-query window.** The handler waited up to
   12 seconds for the backend, then spent up to 10 more seconds on delivery. When
   the combined time exceeded Telegram's inline query lifetime, the rich request
   and the retry both failed with `QUERY_ID_INVALID` (`query is too old and
   response timeout expired or query ID is invalid`).
3. **Unusable rich fallback.** A rejected rich payload was replaced by
   `Open the private chat to view this answer.`, losing both the answer and the
   original question.

## Fix

- `InlineQueryResultsButton` now uses `start_parameter` (`inline` or
  `owner_archive`) and never sends the inline-keyboard `switch_pm` shape.
- Inline backend timeout is 6 seconds and delivery timeout is 3 seconds, leaving
  room for the webhook hop inside Telegram's query lifetime.
- Any 400 that indicates an expired/invalid query id is no longer retried as a
  rich-content rejection. It is logged with `queryExpired=true`.
- The rich result carries an internal text fallback built from the same answer
  and the same preserved question (Cyrillic, line breaks, code block content).
  The fallback is stripped before the Bot API request and used only after a
  non-expiry rich rejection.
- Diagnostics now include:
  - `errorCode` (`telegram_400`, etc.);
  - sanitized `errorDescription` (no tokens, URLs, usernames, long ids or user
    text);
  - `payloadKind` (`rich_message` / `text`);
  - `fallback`;
  - `backendDurationMs`;
  - `deliveryDurationMs`;
  - `queryExpired`;
  - `richRejectionCode` / `richRejectionDescription` for a successful fallback,
    so the reason the rich message was rejected is not lost.
- Diagnostics never include the inline query text, answer text, sender id, chat
  id, inline query id or bot token.

## Verification performed in the repository

```bash
pnpm exec jest lib/pierrot/telegram --runInBand
pnpm typecheck
pnpm exec eslint lib/pierrot/telegram/inline.ts \
  lib/pierrot/telegram/botApi.ts \
  lib/pierrot/telegram/surfaces.ts \
  lib/pierrot/telegram/__tests__/inline.test.ts \
  lib/pierrot/telegram/__tests__/surfaces.test.ts \
  lib/pierrot/telegram/__tests__/botApi.test.ts
```

Covered cases:

- rich success;
- rich rejection → full text fallback with the original question;
- Telegram 400 on both the rich attempt and the text fallback;
- expired and invalid query ids, with no pointless retry;
- slow backend stopping before Telegram's query window closes;
- HTML special characters and Cyrillic;
- preserved line breaks;
- long question + answer;
- missing `sourceText`;
- valid button serialization;
- cache-hit path without a second backend call;
- sanitized diagnostics with no user content, ids or tokens.

## Production confirmation required after deploy

Unit tests cannot prove production delivery. After the runner deploys the PR:

1. Send an ordinary `@PierrotAi_bot <question>` inline query from a non-owner
   account and select the result; confirm the question and full answer arrive.
2. Repeat with a query that starts with one character and with an owner-only
   archive query; the switch-to-PM button must render (no 400).
3. Read the deployment log for `[Pierrot TG surface]`:
   - success: `stage=completed`, `payloadKind=rich_message` or `text`,
     `fallback=false`, non-null backend and delivery durations;
   - forced rich rejection: `fallback=true` and the same answer in text.
4. If a 400 still appears, the new `errorDescription` field identifies the exact
   Bot API message without exposing user data. Do not close the task until that
   line and an actual Telegram inline answer are confirmed.
