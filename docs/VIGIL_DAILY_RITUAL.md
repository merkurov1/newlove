# Vigil daily ritual — implementation audit and analytics

Task: turn the existing ordinary Vigil into the Temple's daily ritual without
inventing a second Vigil, a second notification channel, or mandatory login.

## What already worked

- **One identity policy.** `lib/temple/identity.ts` verifies a signed
  `temple_session` cookie/bearer token (Telegram) or a Supabase access token.
  Cooldown keys are namespaced `tg:<id>` / `sb:<uuid>`; a display name can
  never become an identity key.
- **Atomic 24h cooldown.** `lib/vigil/claim.ts` upserts one private
  `vigil_spark_claims` row per identity and then performs a conditional
  `UPDATE ... WHERE last_spark_at <= now - 24h`. PostgreSQL serialises
  concurrent writers on that row; only the first update consumes the window.
- **One shared flame clock.** `vigil_hearts.last_lit_at` drives the shared
  flame; a visitor's personal cooldown lives separately in
  `vigil_spark_claims`. The home page and `/vigil` both read
  `/api/vigil/state` through `useVigilSupporters` and render the same
  `resolveVigilFlame` calculation.
- **Guest route preserved.** An anonymous tap follows the existing `/vigil`
  anchor. The ritual then uses the existing sign-in / Telegram Mini App
  identity flow; no new guest identity or mandatory registration was added.
- **Telegram announcement preserved and made durable.** A successful claim
  creates one deterministic outbox event and calls the existing
  `publishVigilChannelPost` once. A Telegram failure leaves the event pending
  for retry instead of losing it; a cooldown, auth failure or validation error
  never creates an event. The post stays anonymous and cannot undo a spark.
- **One Vigil only.** The separate Shared/group Vigil was removed: there is no
  `SharedVigil` UI, `/api/telegram/group-vigil` route, `groupVigil` /
  `groupContextHint` module, group table or join/leave/status concept. Telegram
  `initData`, `chat_instance`/`chat_type` parsing and Mini App routing remain
  for authentication and presentation only; they never scope the Vigil.

## Defects fixed

1. **Home-page spark required a long press.** A verified visitor now lights
   the heart with a single click/tap (and with a short Enter/Space), staying on
   `/temple`. The long-press path remains as an alternative, and a guest click
   still opens `/vigil`.
2. **No home-page cooldown state.** The home heart now reads the same
   `/api/vigil/claim` GET status as `/vigil`, mirrors the remaining window and
   blocks a second same-session POST. The server remains authoritative.
3. **No lifetime counter or participant analytics.** `/api/vigil/state` now
   exposes aggregate `lifetimeTotal`, `uniqueParticipants`,
   `returningParticipants`, `repeatRate`, namespace counts and
   `analyticsSince`. The home and ritual both show the lifetime total next to
   the rolling 24h supporter count.
4. **Weak success feedback in the ritual scene.** A confirmed server response
   now renders “Spark received · added to the shared heart”; the animation
   remains only after confirmation.
5. **Duplicated/silent double-click risk on the home heart.** `sendingRef` plus
   the mirrored cooldown prevent a second same-session request; the server
   conditional update remains the final guard for concurrent requests.

## Metrics and honest limitations

- **lifetimeTotal** — a private counter seeded once from all-time canonical
  `VIGIL` / `VIGIL_SPARK` rows, then advanced in the same transaction as each
  successful claim. It never resets with the 24h window. Historical rows that
  predate the signed claim route may exist; the seed is log-based and is not a
  cryptographic proof of the source of every legacy row.
- **uniqueParticipants** — distinct stable identity keys with
  `spark_count > 0` in `vigil_spark_claims`. This is a count of identities, not
  verified people. One person with two accounts is two identities.
- **returningParticipants** — identity keys with `spark_count > 1`. Because
  the server enforces 24h between successful sparks, a second spark is
  necessarily in a different 24h window. Historical identities were
  backfilled with one known spark, so repeated sparks before this migration
  are undercounted rather than guessed.
- **repeatRate** — `returningParticipants / uniqueParticipants`, or `null`
  when there are no participants. It is a rate over identities, not people.
- **telegramParticipants / supabaseParticipants** — stable namespaces kept
  separate; they are never merged by name or email.
- **analyticsSince** — earliest tracked identity row. Identity analytics begin
  when `vigil_spark_claims` exists (2026-11-16 migration); older anonymous
  history has no stable identity and is not reconstructed.

`analyticsAvailable` is `false` and the lifetime row is hidden if the additive
view has not been applied yet. The shared flame keeps working during deploy
ordering.

## Migration

`migrations/2026-11-26_vigil_lifetime_metrics.sql` is additive and was not
recorded in production at the 2026-11-27 audit. The reviewed, idempotent
managed forward migration is
`migrations/2026-11-27_vigil_spark_metrics_reconcile.sql`; it creates the same
missing objects and is safe to run before or after the historical source file:

- adds `spark_count` / `first_spark_at` to the existing private claim table;
- backfills existing rows with one known spark (no invented history);
- adds a private singleton `vigil_spark_stats` counter seeded from the
  historical VIGIL/VIGIL_SPARK log;
- adds a trigger that advances both the identity counter and the lifetime
  counter only when the claim update advances `last_spark_at` through the 24h
  window, in the same transaction as the spark;
- adds the service-role-only aggregate view `vigil_spark_metrics`, granted to
  no anon/authenticated role.

No table or historical row is deleted, and `temple_log` is not rewritten.

Two further additive migrations support this change:

- `migrations/2026-11-28_vigil_channel_outbox.sql` — the private announcement
  outbox described above;
- `migrations/2026-11-28_temple_identity_links.sql` — explicit verified identity
  links plus the cooldown-carry helper. It redefines the existing claim trigger
  only to skip lifetime increments during a cooldown carry; normal claims are
  unchanged.

The unapplied Shared Vigil migration
`2026-11-24_telegram_group_vigil.sql` was deleted from the repository and was
never applied.

## One canonical heart

`lib/vigil/heart.ts` defines `VIGIL_CANONICAL_HEART_ID = 1`. The claim endpoint
accepts a legacy `id` field for compatibility but never uses its value to pick a
heart: every accepted spark updates row `id = 1`. The Temple home heart, `/vigil`
and the Telegram Mini App all read the same `/api/vigil/state` and post the same
canonical id, so there are no per-entry, group-scoped or per-chat counters.

Legacy `vigil_hearts` rows (including the original five seeded rows) are data,
not a product cap. They are preserved and never deleted by this change. The
obsolete five-heart cap remains removed by
`migrations/2026-11-27_temple_privacy_hardening.sql`, while the per-identity
24h cooldown and per-IP limiter remain in force. A regression test asserts that
a caller-supplied id `6` still updates only heart `1`.

## Explicit identity linking

Telegram (`tg:<id>`) and Supabase (`sb:<uuid>`) identities stay separate unless
the person explicitly links them. `POST /api/temple/identity/link` requires
`confirm: true`, fresh HMAC-signed Telegram `initData` (5-minute window) and a
valid Supabase Auth access token **in the same request**. The server derives both
provider ids from those proofs; body-supplied ids, usernames, display names and
emails are ignored.

An active link uses the canonical cooldown key `lnk:<link id>`. On link, the
canonical row inherits the later of the two legacy `last_spark_at` values; on
unlink, the additive `carry_vigil_cooldown` function copies it back to both
legacy keys before revoking the link. Linking, unlinking and relinking therefore
cannot grant an extra spark. Historical claims, hearts and log rows are never
merged or rewritten. If the linking migration is absent, the endpoint is
unavailable and the legacy namespaced behaviour continues unchanged.

Private columns (`owner_id`, `intention`) are no longer readable by public
clients: the migration grants only `id, owner_name, last_lit_at, is_locked,
created_at, updated_at` to `anon`/`authenticated` and removes the raw heart row
from the public Realtime publication. The public-safe
`temple_chronicle_signals` stream remains the realtime hint.

## Telegram channel outbox

`migrations/2026-11-28_vigil_channel_outbox.sql` adds a private, service-role
table keyed by one deterministic `event_key` per accepted spark. Delivery
claims the row with `status = 'pending' -> 'sending'`; a second worker or retry
therefore cannot send a duplicate. Success records the Telegram message id; a
Telegram failure returns the row to `pending` with backoff. A spark is already
committed before the outbox is touched, so no Telegram failure rolls it back.

`/api/cron/vigil-outbox` (scheduled every five minutes) retries due events. If
the outbox migration has not been applied yet, the claim route deliberately
keeps the previous single best-effort `publishVigilChannelPost` call. The
existing channel id and anonymous copy are preserved. The announcement now
includes the authoritative live total on a second line:

```
Зажгли ещё одно сердечко. ❤️
Всего сейчас — {TOTAL}
```

`TOTAL` is read immediately before the Telegram call from
`vigil_spark_metrics.lifetime_total`, falling back to the singleton
`vigil_spark_stats.lifetime_total` and then to the committed canonical
`VIGIL`/`VIGIL_SPARK` log count before the additive metrics migration exists.
The browser never supplies it. If no authoritative source is readable the
event stays pending; the code never invents a number.

The `Открыть храм` link is the Direct Mini App form
`https://t.me/Love_Temple_bot/temple?startapp=temple`. The `/temple` segment is
the BotFather direct-link short name and `startapp=temple` is resolved by the
same allowlist in `lib/telegram/miniAppRoutes.ts` that the Mini App shell uses,
so the Temple screen opens directly if the named app launches.

The public `t.me` landing page must **not** be used as proof that the short
name exists. It renders **Open App** and a
`tg://resolve?domain=...&appname=<segment>` URL for any segment, including a
deliberately bogus `definitelynotreal`. A previous version of this document
treated **Open App** as proof; that inference was wrong. Whether `temple` is the
registered, active short name for `@Love_Temple_bot`, and whether a mobile tap
launches the app, can only be confirmed in BotFather and on a real Telegram
client. See `docs/TEMPLE_MINI_APP_LINK_BLOCKER_2026-11-29.md`.

The link is built by `buildTelegramMiniAppDirectUrl`, which rejects an unsafe
bot username, short name or path and falls back to the fixed documented route
rather than the bot chat. That only validates the string; it does not verify
the BotFather configuration.

The unit tests cover:

- one event key and one channel message per accepted spark;
- no message for an unauthenticated or cooldown claim;
- retry after Telegram failure with no duplicate after success;
- a thrown Telegram error still returns a successful Vigil;
- fallback behaviour when the outbox migration is absent.

## Production E2E status

The public preview `https://t.me/s/heartandangel` was checked again on
2026-11-29 without a bot token. The deployed publisher now uses the fixed copy
and direct link: message `heartandangel/4347` (2026-11-29T07:05:55Z) contains
`Всего сейчас — 70` and
`https://t.me/Love_Temple_bot/temple?startapp=temple`. Newer messages
`/4348` (2026-11-29T14:51:30Z) and `/4349` (2026-11-29T15:35:13Z) were published
after PR #224 merged and contain the same link. Historical posts `/4331` and
`/4334`–`/4346` still retain the old `?profile` or bare bot link; the corrected
output first appears in `/4347`.

The public preview renders `Открыть храм` as an anchor with the T.me href, which
is the `text_link` shape. The Bot API entity enum cannot be read back without a
token, so this is inferred from the rendered message, not from `getUpdates`.

The direct link's public page resolves to the same generic
`tg://resolve?domain=Love_Temple_bot&appname=temple&startapp=temple` for
`temple` and for a bogus segment such as `definitelynotreal`; it therefore does
not prove that the short name is registered or that the mobile client launches
the app. The previous claim that it did was incorrect. The repository source
that builds this link is commit `07f41634` (2026-11-28 17:49 UTC), an ancestor
of the current `main` (`0d19c5e`), but the real mobile launch remains
unverified and is currently blocked on BotFather/device access. See
`docs/TEMPLE_MINI_APP_LINK_BLOCKER_2026-11-29.md`.

The repository work verifies the code paths with unit/integration tests and a
production build. A real production E2E run on a phone was **not** executed in
this environment: it requires owner-interactive Telegram and Supabase sessions,
and the execution contract forbids production auth/management calls and handling
production credentials. The following therefore remain explicitly partial and
must be run by the owner after deployment:

1. guest Send Spark → registration → safe return to `/vigil`;
2. registered web spark and the 24h cooldown;
3. Telegram Mini App guest and registered auth through signed `initData`;
4. Sign in and the same rolling cooldown across both surfaces;
5. one-tap Temple heart on `/temple` without leaving the page.

PR #174's merge commit (`5908c1cf`) is an ancestor of the current `main`
(verified with `git merge-base --is-ancestor`); this is repository evidence, not
production deployment evidence.

Read-only production checks on 2026-11-28 (no credentials, no mutation):

- `/temple`, `/vigil`, `/api/vigil/state` and anonymous `GET /api/vigil/claim`
  respond;
- `/api/vigil/state` reports `analyticsAvailable: false`, so the metrics
  migration is still not live in production;
- `/api/telegram/group-vigil` still answers (HTTP 405 to GET), which means the
  deployed build predates this removal. Production will only reflect the
  Shared Vigil removal after the normal deployment of this PR.

These observations prove reachability only. They are **not** the required
guest/registered/Telegram/cooldown production E2E.

## Verification

Local results for this change:

```bash
pnpm typecheck                 # passed
pnpm lint                      # passed (0 errors; pre-existing warnings)
pnpm test --runInBand          # 636 suites / 4825 tests passed, 1 suite skipped
NEXT_PUBLIC_SUPABASE_URL=https://example.supabase.co \
  NEXT_PUBLIC_SUPABASE_ANON_KEY=test-anon-key \
  SUPABASE_SERVICE_ROLE_KEY=test-service-role-key \
  TEMPLE_BOT_TOKEN=123456:test pnpm build   # passed with dummy build-only env
```

A plain `pnpm build` without Supabase environment variables fails while
collecting `/api/cast/capture` (`supabaseUrl is required`); the same pre-existing
environment requirement is unrelated to the Vigil changes.

The dedicated delivery regression test exercises the real outbox → publisher →
Telegram payload path (no publisher mock):

```bash
pnpm test --runInBand lib/vigil/__tests__/channelDelivery.integration.test.ts
# 1 passed
```

Focused Playwright checks (Chromium against the local dev server and Supabase
stub):

```bash
npx playwright test --config=tests/pierrot.playwright.config.ts \
  temple-sanctuary.spec.ts -g "anonymous heart tap|authenticated single tap|authenticated hold"
# 3 passed

npx playwright test --config=tests/pierrot.playwright.config.ts \
  temple-sanctuary.spec.ts -g "renders without clipping|Telegram WebView stays light|heart keeps the 5s heartbeat"
# 5 passed
```

`tests/temple-sanctuary.spec.ts` covers the authenticated single tap, the
held spark, the anonymous route, desktop/tablet/mobile overflow and the
Telegram WebView shell. One unrelated
`telegram-navigation.spec.ts` sheet-safe-area assertion still times out after
the sheet has already been shown; it does not touch the Vigil claim, heart or
analytics code and is noted as a remaining test risk.
