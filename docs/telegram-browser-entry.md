# Telegram browser entry

A Telegram user can open a normal browser, follow a one-time `/heart` link from
the Heart & Angel bot and receive the same signed `temple_session` cookie used
by the Telegram Mini App. No Google login, registration or account linking is
involved.

## Flow

1. The user sends `/heart` to the Temple bot in a private chat.
2. `POST /api/temple/bot` (webhook secured by `TEMPLE_BOT_WEBHOOK_SECRET`):
   - updates `temple_users.username` / `first_name` as display metadata;
   - inserts one random nonce with a 24-hour expiry;
   - signs `tg_<telegram_id>.<issued_at>.<nonce>.<signature>` with HMAC-SHA256.
3. The bot replies with `https://<site>/tg/enter#<token>`. The token is in the
   URL fragment, so browsers do not send it to the web server in access logs.
4. `/tg/enter` posts the token to `POST /api/tg/session`.
5. The route verifies the signature in constant time, checks the 24-hour TTL,
   consumes the nonce with one conditional `UPDATE`, and mints the existing
   30-day `temple_session` HttpOnly cookie.
6. The browser is redirected to `/you/tg-<telegram_id>`.

The numeric Telegram id is the only owner key. Username and first name are
display metadata and are never used to resolve an account.

## Required configuration

```bash
TEMPLE_BOT_TOKEN=...              # existing Heart & Angel bot
TEMPLE_BOT_WEBHOOK_SECRET=...     # Telegram secret_token for /api/temple/bot
TG_BROWSER_ENTRY_SECRET=...       # >=32 chars; dedicated HMAC secret
```

`TG_BROWSER_ENTRY_SECRET` falls back to a strong `NEXT_JWT_SECRET` /
`NEXTAUTH_SECRET`, but a dedicated value is preferred so browser-entry links can
be rotated independently from `temple_session`.

Register the webhook with the same secret:

```text
https://api.telegram.org/bot<TEMPLE_BOT_TOKEN>/setWebhook
  ?url=https://www.merkurov.love/api/temple/bot
  &secret_token=<TEMPLE_BOT_WEBHOOK_SECRET>
  &allowed_updates=["message"]
```

The route fails closed with `503` when the webhook secret or bot token is
missing. It only answers `/heart` in a private chat and ignores bots, groups and
all other commands.

## Schema

`migrations/2026-12-24_tg_browser_entry_nonces.sql` adds the private
`tg_browser_entry_nonces` table:

- `telegram_id bigint` is the owner key;
- `nonce` is unique;
- `expires_at` is `created_at + 24h`;
- `used_at` is set by the atomic consume;
- RLS is enabled and only the service role has access.

The migration is additive and is not applied to production by this change.

## Security properties

- HMAC-SHA256 over the versioned token body; signature compare uses
  `timingSafeEqual`.
- One-time nonce consumption is enforced by the database, not the signature.
- A token signed for another Telegram id cannot consume the nonce because the
  conditional update also filters by `telegram_id`.
- `/api/tg/session` is rate limited per IP; `/heart` link creation is rate
  limited per Telegram id.
- The browser entry mints the same `temple_session` contract as
  `/api/temple/auth`; Mini App initData verification is unchanged.
- The `tg-` username prefix is reserved in profile updates and admin username
  updates so a web account cannot shadow `/you/tg-<id>`.

## Tests

- `lib/tg/__tests__/browserToken.test.ts` — signature, TTL, future timestamp,
  canonical numeric id.
- `lib/tg/__tests__/browserEntry.server.test.ts` — nonce allocation, atomic
  consume, replay, foreign id, expiry.
- `app/api/tg/session/__tests__/route.test.ts` — exchange, cookie flags,
  replay/expiry, store failure.
- `lib/__tests__/sessionCookie.test.ts` — shared cookie contract.
- `app/api/temple/auth/__tests__/route.test.ts` — old Mini App login
  compatibility.
- `app/api/temple/bot/__tests__/route.test.ts` — webhook secret, command,
  private-chat restriction, rate limit.
- `hooks/__tests__/useTempleIdentity.test.tsx` — browser-entry session restore
  without a Telegram shell.
