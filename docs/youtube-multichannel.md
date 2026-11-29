# YouTube multi-channel integration

Status: additive migration `20261126140616` (youtube_multichannel_connections_and_bindings)
is already present in production and is the source of truth for the live schema.
The task's production audit reports `owner_id` as `uuid`, RLS enabled and the
expected indexes present; re-run the read-only verifier below to confirm the
live state. This branch does not create, re-apply or modify a production
migration and does not perform real metadata writes. Production OAuth consent
still requires the owner to sign in interactively; the verification procedure
below records that step separately.

Reference only: PR #166 and task `5ae80438-6927-488f-b86b-49b36e62e7e5` are not
merged or updated by this branch. The owner closes PR #166 manually after the
production result is accepted.

Audit finding (2026-11-28): current `main` already contains the multi-account /
multi-channel implementation and its tests, merged from later attempts. This
branch does not re-import the stale PR #166 head. It adds the missing production
verification, safer reconnect/disconnect UI states and migration guardrails.

## What already existed (audit)

The repository already had a working single-channel YouTube stack:

- Google OAuth consent + signed `state` + nonce cookie in
  `/api/admin/youtube/management/connect` and
  `/api/auth/youtube-management/callback`.
- AES-256-GCM sealing for refresh tokens (`lib/analytics/website/tokenCrypto.ts`).
- One shared row in `analytics_connections` (`provider = 'youtube'`) for the
  Pierrot + UNFRAMED channel, with a separate management refresh token.
- Analytics reports (`lib/youtube/service.ts`, `lib/youtube/api.ts`), quota
  error classification, bounded upload pagination and an in-process TTL cache.
- Write operations for videos, playlists, comments and captions
  (`lib/youtube/management.ts`) with an explicit confirmation token for writes
  and an append-only audit table (`youtube_management_audit`).
- A legacy shared-channel manager, no longer mounted on the analytics page.

Two callback URIs already existed and remain separate:

| Flow                                         | Callback                                       | Default                                  |
| -------------------------------------------- | ---------------------------------------------- | ---------------------------------------- |
| Analytics/Google (GA4, GSC, legacy YouTube)  | `/api/auth/google-analytics/callback`          | `ANALYTICS_GOOGLE_REDIRECT_URI`          |
| Incremental YouTube management               | `/api/auth/youtube-management/callback`        | `YOUTUBE_MANAGEMENT_GOOGLE_REDIRECT_URI` |
| New multi-channel OAuth (default)            | reuses `/api/auth/youtube-management/callback` | same as management                       |
| New multi-channel OAuth (optional dedicated) | `/api/auth/youtube-channels/callback`          | `YOUTUBE_CHANNELS_GOOGLE_REDIRECT_URI`   |

The legacy analytics flow actually uses the first URI unless overridden. The
new multi-channel flow reuses the already-registered management callback by
default, so a live connection does not require registering a new URI. The
dedicated `/api/auth/youtube-channels/callback` route exists as an optional
override and never changes the two existing grants.

## What changed

### Entities

Reference file `migrations/2026-12-15_youtube_multichannel.sql` (additive,
prepared only):

> **Do not apply this file to production.** Production already has migration
> `20261126140616` (`youtube_multichannel_connections_and_bindings`), which is
> the source of truth. The dated file is retained only for a fresh
> non-production environment and is not authoritative for the live schema.

It describes:

- `youtube_oauth_connections` — one Google OAuth grant per owner/account.
  Sealed refresh token columns only. RLS on, anon/authenticated revoked.
- `youtube_channels` — every channel visible to a grant. Supports several
  channels on one Google account and Brand Accounts.
- `youtube_project_bindings` — active project → channel binding. One active
  channel per project; the same channel may be active in several projects
  (for example `@unframed-tv` for both UNFRAMED and Pierrot).
- `youtube_management_audit.changed_fields` and `result_summary` — field names
  and a short result only; never descriptions, comment text or tokens.

The existing `analytics_connections` YouTube row is untouched and remains a
read-only fallback for historical analytics. Rollback:
`migrations/rollback/2026-12-15_youtube_multichannel_rollback.sql`.

### OAuth flow

1. Owner opens `/admin/pierrot/youtube?project=<slug>`.
2. `GET /api/admin/youtube/channels/connect` requires an ADMIN session, signs
   `{uid, purpose, project, nonce, exp}` and sets an httpOnly nonce cookie for
   `/api/auth` so the management callback can receive it.
3. Google consent requests only:
   `openid email`, `youtube.readonly`, `yt-analytics.readonly`, and
   `youtube.force-ssl`. `youtube.force-ssl` is Google's narrowest supported
   scope for `videos.update` (title/description/tags). It also technically
   covers comments and captions, which this workspace does not edit. No upload
   capability is requested by this flow, so `youtube.upload` is absent: it does
   not authorise `videos.update`.
4. The callback handler verifies signature, uid, expiry and cookie nonce,
   exchanges the code with the redirect URI that was actually used, seals the
   refresh token and calls `channels.list?mine=true` with pagination.
5. All returned channels are stored. The owner explicitly selects one and
   binds it to a project. Nothing is auto-bound.

PKCE is not used by this flow. It is a confidential server-side OAuth client
(client secret held only on the server) protected by a signed `state`, an
httpOnly nonce cookie, a ten-minute expiry, and a callback that re-checks the
admin session and `state.uid`. The nonce cookie is cleared after the callback.
If PKCE is added later, it must be implemented in the shared OAuth helper and
proved with a real production callback; a unit test alone is not enough.

Refresh tokens are opened only inside `lib/youtube/channels.ts`. Access tokens
are cached in-process until shortly before expiry. Rotated refresh tokens are
re-sealed and stored. Disconnect revokes the Google grant (best effort), clears
the sealed token, marks channels disconnected and deactivates bindings.

### Analytics

`GET /api/admin/youtube/channels/analytics?project=&start=&end=&fresh=1`

- Resolves the project binding first, then loads that channel's token.
- Channel totals: views, watch minutes, average view duration/percentage,
  subscribers gained/lost, likes, comments, shares.
- Channel totals are requested as one group. A `400` that rejects an
  incompatible metric is split into smaller compatible groups so one bad metric
  cannot hide the rest; permission/quota errors are not split.
- Impressions and CTR are queried separately and use the same compatibility
  fallback. If one thumbnail metric is unsupported, the other is still kept. If
  the channel/period/API does not support them, values stay `null` with an
  explicit reason — never `0`.
- Before Analytics runs, `channels.list(mine=true)` verifies that the active
  Google token owns the bound channel. A complete list without that channel
  fails closed with `account_channel_mismatch`; a truncated/failed ownership
  check is reported as a limitation and never silently selects another channel.
- `project_slug`, `channel_record_id`, `channel_id` and `connection_id` are all
  checked before any upstream request. Database/schema read failures are
  surfaced as errors, not as a false "project not connected" state.
- Top videos (25) and a daily series come from bounded Analytics queries.
- One Data API title lookup per report; the number of Analytics queries depends
  on whether a metric group needs a compatibility fallback.
- Every response includes token-free `diagnostics` per group: status, HTTP
  status, Google reason/message, stage, row count, column headers and an
  allowlisted set of response headers. Diagnostics never include tokens,
  cookies, ciphertext, request headers or account emails. The report's
  owner-facing connection block still shows the connected account email so the
  owner can verify which Google grant is bound; it is not part of diagnostics.
- The stored connection should expose `yt-analytics.readonly`. If the API
  rejects the request with a permission error and the stored scope list lacks
  that scope, every metric stays `null` and its reason names the missing scope.
  A stale binding (`channel_record_id` / `channel_id` / `connection_id`
  mismatch) fails closed instead of querying another channel.
- In-process cache keyed by owner, project, active binding, channel record,
  connection and period. Rebinding a project therefore cannot serve another
  channel's cached report. Default TTL 300 seconds
  (`YOUTUBE_ANALYTICS_CACHE_TTL_SECONDS`); `fresh=1` bypasses it.
- The response includes period, timezone, fetched-at timestamp, API sources,
  reporting-delay note and limitations.

### Video catalog and metadata editor

- `GET /api/admin/youtube/channels/videos?project=&pageToken=&pageSize=`
  returns one page of the uploads playlist plus full `videos.list` details.
  Page tokens are YouTube's opaque tokens; the UI supports next/previous.
- `GET /api/admin/youtube/channels/videos/<id>?project=` returns full snippet
  and status plus a deterministic analysis. It refuses videos that do not
  belong to the project's bound channel.
- `POST ...?project=` actions:
  - `analyze` — read-only issues/suggestions.
  - `preview` — returns a «было / станет» diff, no write.
  - `update` without `confirmationToken` — returns HTTP 409 with a signed
    confirmation token, expiry and diff. No write.
  - `update` with `confirmationToken` — verifies owner/action/project/params,
    refuses stale metadata (fingerprint mismatch), fetches the current video,
    re-sends every untouched writable snippet field, then calls
    `videos.update?part=snippet`.
- Only `title`, `description` and `tags` can be changed. `categoryId`,
  `defaultLanguage`, `defaultAudioLanguage` and existing tags are preserved.
  `snippet.localized` is read-only and is not sent. `status` is never sent, so
  privacy/visibility is untouched.
- Suggestions are deterministic and grounded in existing metadata. If the
  description is too thin, the analysis asks for a transcript/summary instead
  of inventing facts. No links or promises are fabricated.
- Audit writes record actor, project, channel id, video id, action, status,
  changed field names and a short result. Values are not stored.

### UI

`/admin/pierrot/youtube?project=art-engine|unframed|pierrot|heart-and-angel`
now shows, per project:

- connected Google accounts and all discovered channels;
- bind / unbind / reselect channel, refresh channels, disconnect;
- shared-channel usage across projects;
- analytics panel with period selection, metrics, impressions/CTR, top videos,
  daily series, cache/provenance/limitations;
- paginated video catalog;
- metadata analysis, diff, explicit confirmation and apply.

`/admin/pierrot/analytics` keeps read-only YouTube source health and analytics
only. The old shared-channel manager is not mounted there; all channel
connections, discovery and project bindings stay in the dedicated workspace.

## Current production OAuth blocker (2026-11-28)

Production OAuth E2E has **not** been completed. The Vercel project `newlove`
has `GOOGLE_API_KEY` and `YOUTUBE_API_KEY`, but the Production target has no
`GOOGLE_CLIENT_ID` and no `GOOGLE_CLIENT_SECRET`. Without those two names the
multi-channel connect route correctly returns `google_oauth_not_configured`
and the UI disables the connect button instead of pretending the integration
works. This attempt could not call the Vercel management API (the execution
rules forbid it); the Vercel target/name audit above is the owner-supplied
production finding, and the app now surfaces the same names read-only through
`config.missingEnv` without any values.

These are the only OAuth client variables the server reads; there is no
`GOOGLE_OAUTH_CLIENT_ID`-style alias and no application-managed fallback. A
Google provider configured inside Supabase Auth is not available to this route
(it cannot be read or used server-side), so it cannot be reused safely. The
Google Cloud OAuth 2.0 Web client for this project will be usable only after
the owner supplies its id and secret to Vercel and registers the redirect URI
below. This is an owner-interactive blocker; no code change can resolve it.

Owner action required (interactive; do not paste secrets into a task, chat or
commit):

1. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to Vercel project
   `newlove`, environment `Production` (and `Preview` if preview OAuth is
   wanted). Use the existing Google Cloud OAuth 2.0 Web client.
2. Register the exact redirect URI shown by the workspace:
   `https://www.merkurov.love/api/auth/youtube-management/callback`.
   If `YOUTUBE_CHANNELS_GOOGLE_REDIRECT_URI` is set, register that value
   instead and keep it identical in Vercel and Google Cloud.
3. On the OAuth consent screen, allow `openid`, `email`, `youtube.readonly`,
   `yt-analytics.readonly`, `youtube.force-ssl`. While the app is unverified,
   add each owner Google account as a test user.
4. Redeploy, then run the manual acceptance sequence below with two distinct
   Google accounts. Keep the output of the read-only verifier as evidence.

`GET /api/admin/youtube/channels?project=art-engine` now returns
`config.oauthConfigured` and `config.missingEnv` (names only) so the owner can
confirm the blocker without reading secret values.

## Google Cloud checklist

1. Same OAuth client used by `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`.
2. Enable YouTube Data API v3 and YouTube Analytics API.
3. No new redirect URI is required by default: the existing
   `/api/auth/youtube-management/callback` is reused. If you explicitly set
   `YOUTUBE_CHANNELS_GOOGLE_REDIRECT_URI`, register that URI as well.
4. Consent screen scopes: `openid`, `email`, `youtube.readonly`,
   `yt-analytics.readonly`, `youtube.force-ssl`. Do not add `youtube.upload`
   for this flow: Google rejects it for `videos.update`.
5. Add the owner Google account as a test user while the app is unverified.
6. Production already has migration `20261126140616` and UUID `owner_id`
   columns; do not re-apply it. For a fresh non-production environment only,
   the dated reference `2026-12-15_youtube_multichannel.sql` may be used. Never
   apply that dated file to production.

Optional environment overrides:

```text
YOUTUBE_CHANNELS_GOOGLE_REDIRECT_URI=
YOUTUBE_ANALYTICS_CACHE_TTL_SECONDS=300
YOUTUBE_ANALYTICS_TIMEZONE=Europe/London
```

## Production verification (read-only)

`scripts/youtube/verify-multichannel-production.mjs` inspects the live schema
and state without selecting any token column. It prints masked account emails
and `token_ciphertext IS NOT NULL` booleans only.

Prerequisites: a Postgres connection string in `DATABASE_URL` (or
`POSTGRES_URL` / `SUPABASE_DB_URL`), supplied through an untracked env file.
Never commit it and never paste its value into a PR, report or chat.

```bash
node --env-file=.env.production.local scripts/youtube/verify-multichannel-production.mjs
node --env-file=.env.production.local scripts/youtube/verify-multichannel-production.mjs --json
node scripts/youtube/verify-multichannel-production.mjs --self-test
```

It checks:

- the four tables and every required column;
- `owner_id` is `uuid` on connections, channels and bindings;
- unique keys and the partial `WHERE is_active` binding index;
- RLS is enabled and `anon` / `authenticated` keep no table privileges;
- connection, channel and active-binding rows, with masked emails and token
  presence booleans only;
- the required mapping `art-engine → @merkurov-art`,
  `unframed → @unframed-tv`, `pierrot → @unframed-tv`,
  `heart-and-angel → @heartandangel`;
- at least two independent connections, all healthy and with a refresh token.

Exit code `0` means schema and state accepted, `1` means a check failed, `2`
means the database URL is missing or the connection failed. `--self-test` runs
the pure checks without a database and is safe in CI. Override the expected
mapping with
`--expect=art-engine:@merkurov-art,unframed:@unframed-tv,pierrot:@unframed-tv,heart-and-angel:@heartandangel`.

The equivalent owner-only HTTP state is
`GET /api/admin/youtube/channels?project=art-engine`. It returns
`hasRefreshToken: true|false` per connection and never returns token values,
cookies or OAuth state.

For a fresh analytics response, use the owner-only smoke script. It first
verifies the active project binding and that the connected Google account owns
the expected channel, then prints metric values, per-group HTTP/Google
diagnostics and row counts only; the admin session is read from an environment
variable and never printed:

```bash
YOUTUBE_ANALYTICS_SMOKE_BEARER="<admin session>" \
  node scripts/youtube/smoke-analytics-production.mjs
node scripts/youtube/smoke-analytics-production.mjs --self-test
```

Optional overrides: `YOUTUBE_ANALYTICS_SMOKE_PROJECT` (default `unframed`),
`YOUTUBE_ANALYTICS_SMOKE_EXPECT_HANDLE` (default `@unframed-tv`), start/end
dates, and `YOUTUBE_ANALYTICS_SMOKE_BASE_URL`.

The smoke check fails before analytics if the active binding, channel_id,
connection_id or expected @unframed-tv handle does not match. It then accepts
either real base metric values or a precise totals API error (HTTP
status/Google reason). It fails if an unavailable metric is rendered as `0`, if
any of the four groups lacks a diagnostic, or if any token, cookie or
ciphertext field appears in the response.

## Manual acceptance sequence (production, no metadata writes)

1. Production migration is already applied; do not apply the dated reference
   file.
2. Sign in as the owner, open `/admin/pierrot/youtube?project=art-engine`, click
   «Подключить Google-аккаунт».
3. Choose the Merkurov Gmail account, grant the scopes, verify every returned
   channel is listed, and bind `@merkurov-art` to Art Engine.
4. Open the UNFRAMED, Pierrot and Heart & Angel project tabs. Connect the
   second Google account (not the Merkurov one). Verify `@unframed-tv` and
   `@heartandangel` are discovered, including every page Google returns. Brand
   Accounts are listed only when the grant exposes them; the API call uses
   `channels.list(mine=true)` and does not promise a complete Brand Account
   inventory. Bind `@unframed-tv` to UNFRAMED and Pierrot, and
   `@heartandangel` to Heart & Angel.
5. Run the read-only verifier and keep its output as evidence. Do not replace
   masked emails with real addresses in the report.
6. Reconnect only the second account; verify the first account's connection
   status and bindings do not change.
7. Only with owner approval: disconnect the second account, verify Art Engine
   remains bound, then reconnect and restore the second account's bindings. Do
   not revoke a grant the owner still needs.
8. Compare analytics with YouTube Studio, allowing the 2-day API delay; check
   period, timezone, fetched-at and source are visible.
9. Page through the full video catalog. Open a test video and use analysis and
   preview only. Do **not** press the final write button; this acceptance
   performs no metadata writes.
10. Confirm `youtube_management_audit` gained no write rows from this
    acceptance run.

## Automated tests added

- `lib/youtube/__tests__/multichannelAccounts.test.ts` — stateful two-account
  integration in both connection orders, all channels, three required project
  bindings, shared channel across two projects, refresh-token retention,
  owner isolation and disconnect isolation.
- `lib/youtube/__tests__/multichannelApi.test.ts` — several channels on one
  Google account across pages, including Brand Accounts; bounded truncation,
  zero-channel response and a transient 5xx retry.
- `lib/youtube/__tests__/multichannelChannels.test.ts` — owner isolation,
  refresh rotation, retry after transient error, zero-channel connection
  refresh, refresh-token retention, reauthorization, revoke failure and the
  `canEdit` projection (force-ssl yes, youtube.upload no).
- `app/api/admin/youtube/channels/connect/__tests__/route.test.ts` — owner-only
  connect, signed state cookie, least-privilege scopes, migration gate.
- `app/api/admin/youtube/channels/__tests__/route.test.ts` — owner-only API,
  no token leakage, binding one channel to two projects, discovery retry from
  an empty connection, disconnect.
- `lib/youtube/__tests__/channelAnalytics.test.ts` — real metrics, unavailable
  impressions without zeros, cache/fresh behaviour, rebound-channel cache
  isolation, unbound project.
- `lib/youtube/__tests__/channelsCallback.test.ts` — signed state/nonce,
  scope validation (including broader-scope aliases and an RFC 6749 omitted
  `scope`), identity failure and discovery failure diagnostics without token
  leakage.
- `lib/analytics/website/__tests__/tokenCrypto.test.ts` — key rotation and
  legacy token compatibility without exposing plaintext.
- `lib/youtube/__tests__/videoCatalog.test.ts` — page tokens and snippet
  preservation for `videos.update`.
- `lib/youtube/__tests__/metadata.test.ts` — analysis, no invented facts,
  diff and allow-list sanitisation.
- `app/api/admin/youtube/channels/videos/[videoId]/__tests__/route.test.ts` —
  diff preview writes nothing; real update requires explicit confirmation.
- `lib/youtube/__tests__/managementAudit.test.ts` — audit field names only and
  failure isolation.
- `components/youtube/__tests__/YouTubeProjectWorkspace.test.tsx` — two-account
  state, reconnect only for the failing account, explicit disconnect
  confirmation, disconnect isolation, reconnect when no refresh token is
  stored, project switching from `payload.active`, explicit unbound state,
  channel list filtered by the selected Google account, per-connection refresh
  error display, zero-channel honest state, in-place rebind reloading
  analytics/catalog, stale analytics and status response protection, and the
  missing-OAuth-env blocker.
- `scripts/youtube/verify-multichannel-production.mjs --self-test` — schema and
  state evaluators, email masking and the three-project mapping, with no
  database and no secrets.

## Out of scope (unchanged)

Video upload/publication, Shorts upload, scheduling, comments and live streams
are not part of this task. The legacy management component still contains older
upload/comment/caption forms; it is not mounted in analytics, is not used by the
new project workspace and no new upload flow was added.
