# Heart profile — implementation

| Field         | Value                                                                         |
| ------------- | ----------------------------------------------------------------------------- |
| Task ID       | `11f68575-8b53-4a9d-9e1e-7289fa55832d`                                        |
| Status        | Implemented on `pierrot/dev/integration`. Not deployed, not merged to `main`. |
| Date          | 2026-11-30                                                                    |
| Route         | `/you/[username]` only — there is no separate `/heart-profile` route.         |
| Specification | [`heart-profile-spec.md`](./heart-profile-spec.md)                            |
| Plan          | [`heart-implementation-plan.md`](./heart-implementation-plan.md)              |
| Server model  | [`heart-server-model.md`](./heart-server-model.md)                            |
| Layout engine | [`heart-layout-engine.md`](./heart-layout-engine.md)                          |

## 1. What this phase delivers

`/you/[username]` is now the single public profile for both site accounts and
Telegram browser profiles. It renders:

- the deterministic 100-fragment heart and the current aggregate;
- a progress ring and the latest awarded fragment highlight;
- the Vigil and Cast doors, with a disabled Cast door and “next in N days”
  when the owner is cooling down;
- Flow entries (public projection only);
- the Temple chronicle (already redacted by `redactPublicTempleTrace`);
- role/section chips;
- owner controls for the authenticated owner and a strictly read-only visitor
  state for everyone else;
- EN / RU / DE / FR / ES copy selected by `?lang=` or `Accept-Language` while
  keeping the same URL.

The existing `/temple` sanctuary, its shared Vigil heart, Vigil cooldown,
`vigil_hearts.id = 1`, Cast AI flow and `temple_log` projection were not
redesigned or moved.

## 2. Night Nave visual system

The specification ships a Night Nave palette and the Cormorant Garamond / Inter
type pair. They are implemented as module-scoped tokens in
`components/profile/HeartProfile.module.css` (not global CSS), so `/temple` and
the rest of the site keep their existing tokens:

```css
--nave-night: #080817;
--nave-surface: #100e24;
--nave-stone: #161236;
--nave-stone-light: #1b1640;
--nave-ink: #f1e7d2;
--nave-ink-soft: #d8cbb0;
--nave-muted: #9d9280;
--nave-gold: #c7a25e;
--nave-gold-bright: #ebd29a;
--nave-oxblood: #d27b78;
--nave-coral: #ff9d8a;
--nave-line: rgba(199, 162, 94, 0.24);
--nave-font-display: var(--font-cormorant), 'Cormorant Garamond', Georgia, serif;
--nave-font-label: var(--font-inter), system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
```

Desktop is a two-column nave: an identity/ring/controls rail plus the heart,
doors, Temple and chronicle. At `max-width: 900px` the rail stacks; at
`max-width: 620px` the profile becomes one column capped to `390px` content
width for Telegram WebView, with no nested scroll container and no horizontal
overflow.

`prefers-reduced-motion: reduce` disables the latest-fragment pulse, ring
transition and door/link transitions. The heart `<svg role="img">` always has
an `aria-label` with the exact fragment count, and the ring has its own
`role="img"` label.

## 3. Sections (`profile_sections`)

The section policy lives in `lib/profile/sections.ts` and is re-exported as
`lib/heart/profileSections.ts`:

- `heart` and `doors` are the profile spine and always enabled;
- `temple` is enabled by default for the `TEMPLE` role (and therefore for
  `ADMIN`), and is preserved when the profile already has Temple activity;
- `flow` and `chronicle` stay visible when the owner already has public content,
  so this phase never hides an existing Flow entry or chronicle event;
- `ADMIN` keeps every existing right and receives every section;
- an anonymous visitor cannot enable a section from the client.

The additive migration keeps `public.profile_sections` as a service-role
compatibility read model over `public.users`; no new writable section table,
policy or public grant was added in this phase. The section policy is evaluated
server-side in `/you/[username]` and `/profile`.

## 4. Heart lifecycle and public contract

Public shape (`lib/heart/state.ts`):

```ts
type HeartSummary = {
  fragments: number; // clamped 0..100
  total: 100;
  state: 'empty' | 'partial' | 'complete';
};
```

- `0` → `empty`, `1..99` → `partial`, `100` → `complete`.
- `3` and `38` are visual control points, not separate thresholds.
- An unavailable ledger returns `available: false`; the UI shows a neutral
  message and never reports `0` as if it were real progress.
- Fragments are written only by the service-role `award_heart_fragments` RPC
  after a successful Vigil spark or Cast record. The profile reads an aggregate
  and occupied cell indices only.

### Lazy creation

When the authenticated owner opens their own profile (or `/profile`), the page
calls `ensureHeart` for the canonical `supabase` or `telegram` owner. This
creates one empty heart row with an atomic upsert. It never creates an award,
never runs for a public visitor and never runs for an ADMIN viewing someone
else.

## 5. APIs

### `GET /api/heart/[owner]`

Public, read-only aggregate. `owner` accepts:

- a Supabase username (`anton`);
- a Supabase UUID;
- the reserved Telegram browser key (`tg-123456789`).

Response:

```json
{
  "ok": true,
  "available": true,
  "owner": { "handle": "anton", "source": "site" },
  "heart": { "fragments": 38, "total": 100, "state": "partial" }
}
```

It never returns owner ids, seeds, event ids, source splits, Cast answers,
archetypes, analysis, scores or capture tokens. Missing profiles return `404`;
an unavailable ledger returns `available: false` without a fake count.

### `GET /api/heart/limits`

Owner-only. Accepts the existing verified Supabase session or signed
`temple_session`; anonymous callers receive `401`. Response:

```json
{
  "ok": true,
  "available": true,
  "limits": {
    "fragments": 38,
    "total": 100,
    "state": "partial",
    "daily": { "used": 2, "remaining": 1, "max": 3, "windowHours": 24, "resetsAt": null },
    "vigil": {
      "source": "VIGIL_SPARK",
      "fragments": 1,
      "available": true,
      "reason": "available",
      "nextAt": null,
      "nextInDays": null
    },
    "cast": {
      "source": "CAST",
      "fragments": 2,
      "available": false,
      "reason": "cast_cooldown",
      "nextAt": "2026-12-05T12:00:00.000Z",
      "nextInDays": 5
    }
  }
}
```

The RPC remains the enforcement point. The API only describes the remaining
allowance; it cannot be used to award fragments, bypass the 3/24h budget, the
7-day Cast cooldown, the 100 cap or the Cast AI guardrails.

## 6. Doors and limits

- **Vigil** links to the localized `/vigil` route and uses the shared Temple
  flame. It never renders or mutates `vigil_hearts` from the profile.
- **Cast** links to the localized `/cast` route for visitors and owners who are
  available. When the owner’s limits report `cast_cooldown`, `daily_limit` or
  `complete`, the door is a non-interactive `aria-disabled="true"` element
  showing `Cast opens in N days` (or the next timestamp).
- The profile never calls the Cast AI endpoint and never reads `casts.answers`,
  `casts.archetype`, `analysis` or `captureToken`.

## 7. Chronicle/Flow privacy

Chronicle rows are the existing public projection of `temple_log`
(`redactPublicTempleTrace`, normalized event types, last 10). Flow rows are the
existing published `metadata.flow.author_id` projection. Neither source exposes
the private ritual log, Cast answers or archetypes. The public API tests assert
that the serialized payload cannot contain those fields.

## 8. i18n

`lib/i18n/heart.ts` ships `HEART_LANGUAGES = ['en','ru','de','fr','es']` with:

- labels for heart, fragments, states, doors, chronicle, Flow, Temple, owner
  controls, read-only state, role and sections;
- `castLocked(days)`, `castLockedAt(date)`, `dailyRemaining(...)`;
- `heartAria(fragments, total)`.

Language is a presentation choice only: `?lang=de` wins, then the first
supported `Accept-Language` tag, then English. The URL remains
`/you/[username]`; no locale route or hreflang change was introduced.
Translation tests live in `lib/i18n/__tests__/heart.test.ts`.

## 9. Security and RLS

Verified locally against the additive migration:

| Check                                                               | Result                             |
| ------------------------------------------------------------------- | ---------------------------------- |
| `hearts` / `heart_fragments` / `heart_fragment_slots` RLS           | on                                 |
| `anon` SELECT on `hearts`                                           | false                              |
| `anon` EXECUTE on `award_heart_fragments(...)`                      | false                              |
| `service_role` SELECT/EXECUTE                                       | true                               |
| `heart_public_summaries` SELECT to `anon`/`authenticated`/`service` | only                               |
| `profile_sections` / `telegram_profiles` grants                     | service role only                  |
| Public payload fields                                               | `fragments`, `total`, `state` only |

Fragments are never awarded from the client, `/api/temple_logs`, the Telegram
bot, the profile page or the sections UI. ADMIN has no bypass on awards, caps
or RLS. `temple_session` and Supabase Auth remain the only identity proofs.

## 10. Migration and actual schema verification

The additive migration from the previous phase
(`migrations/2026-12-24_heart_profile_server_model.sql`) was replayed on a
throwaway local PostgreSQL 18 cluster (not production):

```text
initdb + createdb heart_test
psql -f migrations/2026-12-24_heart_profile_server_model.sql   → exit 0
re-apply the same migration                                  → exit 0 (idempotent)
```

Observed schema:

```text
hearts                  table  RLS on
heart_fragments         table  RLS on
heart_fragment_slots    table  RLS on
heart_public_summaries  view
profile_sections        view   (service-role compatibility view)
telegram_profiles       view   (service-role compatibility view)
```

Observed grants: `service_role` has the raw table privileges; `anon` and
`authenticated` appear only on `heart_public_summaries`; `profile_sections` and
`telegram_profiles` are service-role only.

RPC replay:

```text
100 accepted Vigil awards over 25h-spaced windows
  → hearts.fragments_count = 100, completed_at set
101st event
  → reason "complete", awarded 0
replay of event "evt-99"
  → duplicate, awarded 0
heart_public_summaries
  → username "anton", fragments 100, total 100, state "complete"
```

The read-only audit remains
[`sql/audit/heart_profile_schema.sql`](../sql/audit/heart_profile_schema.sql).
The migration is **not** applied to production by this task.

## 11. Demo and visual evidence

```bash
pnpm demo:heart        # generates artifacts/heart-profile/{heart-0,3,38,100}.svg + index.html
pnpm evidence:heart    # Chromium captures desktop 1440×900 and Telegram 390×844
```

The demo uses the real `generateHeartLayout` / `renderHeartSvg` engine and the
four required states. Latest output:

```text
fragments=0   state=empty    filled=0   latest=none
fragments=3   state=partial  filled=3   latest=#53
fragments=38  state=partial  filled=38  latest=#32
fragments=100 state=complete filled=100 latest=#56
```

Screenshots and manifest:

```text
artifacts/heart-profile/screenshots/profile-desktop-1440x900.png
artifacts/heart-profile/screenshots/profile-telegram-390x844.png
artifacts/heart-profile/screenshots/state-0-desktop-1440x900.png
artifacts/heart-profile/screenshots/state-0-telegram-390x844.png
artifacts/heart-profile/screenshots/state-3-*.png
artifacts/heart-profile/screenshots/state-38-*.png
artifacts/heart-profile/screenshots/state-100-*.png
artifacts/heart-profile/manifest.json
```

Each state reports `overflow=0` at both widths and the exact filled count.

## 12. Tests

New/updated suites:

```text
lib/heart/__tests__/limits.test.ts                    — daily budget, Cast cooldown, next-in-N-days, cap
lib/heart/__tests__/svg.test.ts                       — 0/3/38/100, occupied cells, latest highlight
lib/profile/__tests__/sections.test.ts                — profile_sections role policy
lib/i18n/__tests__/heart.test.ts                      — five languages, language resolution
components/profile/__tests__/HeartProfile.test.tsx    — owner/visitor, doors, sections, privacy, i18n
app/api/heart/[owner]/__tests__/route.test.ts         — public aggregate, Telegram key, 404, unavailable
app/api/heart/limits/__tests__/route.test.ts          — owner-only limits, 401, unavailable
```

Recorded results:

| Command                                                                  | Result                         |
| ------------------------------------------------------------------------ | ------------------------------ |
| `pnpm typecheck`                                                         | passed, exit 0                 |
| `pnpm lint`                                                              | passed, exit 0 (warnings only) |
| focused Jest (`lib/heart`, `app/api/heart`, profile, i18n, Temple/Vigil) | 25 suites / 249 tests passed   |
| full Jest `pnpm test --runInBand`                                        | 761 suites / 5988 tests passed |
| `pnpm build` with local stub Supabase env                                | passed, exit 0                 |
| `pnpm demo:heart`                                                        | passed                         |
| `pnpm evidence:heart`                                                    | passed, 10 screenshots         |
| Playwright `heart-profile.spec.ts` (desktop + 390px + reduced motion)    | 3 tests passed                 |
| local PostgreSQL migration replay + RPC checks                           | passed                         |

`pnpm build` without any Supabase env fails in the pre-existing
`app/api/cast/capture` module (`supabaseUrl is required`), not in the heart
changes. The recorded build was run with the same non-production stub values
used by the Playwright server.

## 13. Limitations and assumptions

1. **No external design ZIP.** The Night Nave tokens above are the implemented
   canonical palette and type pair. A later approved mock can replace the token
   block without touching layout or the heart engine.
2. **Section toggles are not persisted per owner.** `profile_sections` remains
   the existing service-role compatibility view plus the server-side policy.
   There is no new writable table or public grant.
3. **No historical backfill.** Only future Vigil/Cast completions award
   fragments.
4. **Telegram profile chronicle** remains empty until a Telegram identity has
   an explicit Supabase link; the heart itself is created lazily for the
   Telegram owner on first visit.
5. **Visual evidence is static** (real engine, static gallery), not a full
   authenticated Supabase/Telegram E2E run.
6. **Production state is unknown.** RLS/grants were verified on a local
   PostgreSQL replay; the migration is not applied to production.
7. **No release.** No production deploy, no merge to `main`, no Preview and no
   Vercel/Supabase management call was performed.

## 14. Release readiness

The feature is ready for the single owner-triggered release after the runner
commits this phase to `pierrot/dev/integration`. The release workflow is the
only step allowed to run the full suite/build and fast-forward `main`.
