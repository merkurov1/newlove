# Telegram Inline hotfix — 2026-11-29

## Context

PR #216 added the user's original question as a quote block in inline results. Its
verification status was `not_run`; a READY Vercel deployment is not proof of a
working Telegram answer. Production logged:

```text
[Pierrot TG surface] stage=delivery errorCode=telegram_400
```

The same error class existed before PR #216. The quote is **supported** by the
Rich Message and HTML formatting rules, so it was not assumed to be the cause.
The log line alone (`telegram_400`) does not include the API description; the
sections below document the deterministic 400s reachable from this code path,
and the new diagnostics record the exact sanitized description on the next
production request.

## Root causes

### 1. Invalid `InlineQueryResultsButton` object (pre-existing)

`answerInlineQuery` accepts `button` only when it has `text` and exactly one of
`start_parameter` or `web_app`. The old code sent the inline-keyboard shape:

```json
{ "text": "Open @PierrotAi_bot", "type": "switch_pm", "parameter": "inline" }
```

The Bot API rejects that before any result is shown, with the exact description:

```text
Bad Request: InlineQueryResultsButton must have exactly one optional field
```

This fires on empty/short queries, owner-only archive results and error results —
i.e. while a user is still typing and before any quote can exist. The fixed
shape is:

```json
{ "text": "Open @PierrotAi_bot", "start_parameter": "inline" }
```

### 2. Backend wait outliving the inline query id

`answerInlineQuery` uses a short-lived `inline_query_id`. If the backend wait
plus delivery exceeds that window, Telegram returns:

```text
Bad Request: query is too old and response timeout expired or query ID is invalid
```

The old handler waited up to 12 seconds and then attempted delivery. The handler
now has a 6 second backend cap, a 3 second delivery cap, and a hard 9 second
handler deadline. Time is reserved for `answerInlineQuery`, and the backend is
not called at all when less than one second remains. A rich 400 whose description
matches an expired/invalid query id is **not** retried as a rich-content
rejection, because no payload can succeed once the id is gone.

### 3. Rich inline content with external media

`InputRichMessageContent` allows only files that were already uploaded to
Telegram. A `rich_message.html` containing `<img>`, `<video>`, `<audio>`,
`<tg-collage>`, `<tg-slideshow>`, `<tg-document>` or `<tg-map>` with an external
URL is rejected (`Invalid inline message content specified`). The inline builder
now detects those blocks and uses the full text fallback instead of sending a
payload Telegram cannot accept.

### 4. The quote itself

The quote is not a cause of the 400. Both payload kinds are valid:

- rich: `<blockquote>question<br>line 2</blockquote>` followed by the answer HTML;
- text fallback: `<blockquote>question\nline 2</blockquote>` with `parse_mode=HTML`.

The text fallback uses literal line breaks because the legacy HTML parser does
not support `<br>`; only the Rich Message HTML parser does.

## Fix summary

- `InlineQueryResultsButton` uses `start_parameter` and never the
  inline-keyboard `switch_pm` shape.
- Inline requests have a total deadline; backend and delivery timeouts are
  derived from the remaining budget.
- Any 400 indicating an expired/invalid query id is not retried as a rich
  rejection. Detection also covers `QUERY_ID_INVALID`, `query_id_invalid`,
  `query is too old`, `response timeout expired` and `BOT_RESPONSE_TIMEOUT`.
- The rich result carries an internal text fallback built from the same answer
  and the same preserved question (Cyrillic, line breaks, code block content,
  HTML special characters). The fallback is stripped before the Bot API request
  and used only after a non-expiry rich rejection.
- Media-bearing rich HTML is not sent inline; the same answer is sent as text.
- Model output is normalized before length/entity calculations: lone surrogates
  become valid Unicode and control characters that Telegram rejects are removed.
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
- expired and invalid query ids, including raw `QUERY_ID_INVALID`, with no
  pointless retry;
- slow backend stopping before Telegram's query window closes;
- HTML special characters and Cyrillic;
- preserved line breaks;
- long question + answer;
- missing `sourceText`;
- valid button serialization;
- cache-hit path without a second backend call;
- external-media rich HTML using the text channel;
- control characters and lone surrogates;
- sanitized diagnostics with no user content, ids or tokens.

## Production confirmation status

Unit tests cannot prove production delivery, and this sandbox has no access to
the production bot token, Vercel runtime logs or the Telegram client. The
deployment must still be confirmed manually:

1. Send an ordinary `@PierrotAi_bot <question>` inline query from a non-owner
   account and select the result; confirm the question and full answer arrive.
2. Repeat with a query that starts with one character and with an owner-only
   archive query; the switch-to-PM button must render (no 400).
3. Read the deployment log for `[Pierrot TG surface]`:
   - success: `stage=completed`, `payloadKind=rich_message` or `text`,
     `fallback=false`, non-null backend and delivery durations;
   - forced rich rejection: `fallback=true` and the same answer in text;
   - expired id: `queryExpired=true` and **no** retry.
4. If a 400 still appears, the `errorDescription` field identifies the exact
   Bot API message without exposing user data. Do not close the task until that
   line and an actual Telegram inline answer are confirmed.

`verification_report.verification_status` for this attempt is
`not_verified` until steps 1–3 are performed on the deployed commit.
