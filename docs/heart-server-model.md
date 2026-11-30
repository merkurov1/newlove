# Heart server model — migration and award engine

| Field         | Value                                                            |
| ------------- | ---------------------------------------------------------------- |
| Task ID       | `98c79a18-1baa-42b9-9193-f68ed94b2436`                           |
| Status        | SQL migration and server model implemented. Not applied to prod. |
| Date          | 2026-11-30                                                       |
| Specification | [`heart-profile-spec.md`](./heart-profile-spec.md)               |
| Plan          | [`heart-implementation-plan.md`](./heart-implementation-plan.md) |

## 1. Scope

This phase adds only the profile-heart persistence and award engine:

- additive SQL migration;
- HMAC seed derivation;
- lazy, atomic heart creation;
- transactional/idempotent `awardFragments(owner, source, eventId)`;
- public-safe aggregate read helpers;
- tests and a read-only production audit.

It does not rewrite `/temple`, Vigil, Cast, `temple_log`, `vigil_hearts`,
roles, `temple_session` or the Cast AI flow. No production migration was
applied and no anonymous event was backfilled.

## 2. Table adaptation

The proposed table names were mapped to the real repository schema:

| Proposed            | Implemented                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| `hearts`            | New private `public.hearts`, one lazily created row per canonical owner.                                   |
| `heart_fragments`   | New append-only award journal + `public.heart_fragment_slots` for the 100 occupied cells.                  |
| `telegram_profiles` | Compatibility view over the existing private `public.temple_users`; `telegram_id` remains `text`.          |
| `profile_sections`  | Compatibility view over canonical `public.users`; `id` remains `text` and `role` is upper-cased for ADMIN. |

The compatibility views are created only when those names are absent. Existing
objects are not replaced.

## 3. Security model

- `hearts`, `heart_fragments`, `heart_fragment_slots`: RLS enabled, no
  `anon`/`authenticated` policies, raw grants revoked, `service_role` only.
- `heart_public_summaries`: public aggregate by username; exposes only
  `username`, `fragments` (0..100), `total = 100`, `state`, `completed_at`.
- `award_heart_fragments`: `SECURITY DEFINER`, empty `search_path`, execute only
  for `service_role`.
- No raw hearts/fragments are added to `supabase_realtime`.
- No Cast `answers`, `analysis`, `scores`, `archetype` or `captureToken` is read
  or stored.

## 4. Award rules

- `source_event_id` is globally unique; retries return the duplicate result.
- Each owner heart is locked with `SELECT ... FOR UPDATE` inside the RPC.
- `MAX_FRAGMENTS_PER_24H = 3` counts fragments in a rolling 24h window.
- Vigil requests 1 fragment; Cast requests 2.
- Remaining daily allowance makes Cast award `2`, `1` or `0`.
- Cast has no positive award for 7 rolling days after the previous positive Cast.
- Total is capped at 100; `completed_at` is set exactly when the 100th cell is
  filled.
- Cell order is derived from the server seed + source + event id; no
  `Math.random` and no client value.
- Cast cells are non-adjacent to existing Cast cells and to each other, using
  the deterministic layout adjacency.
- Anonymous owners and anonymous events are rejected.

## 4.1. Ritual integration

Only the two existing trusted server completions call `awardFragments`:

| Ritual | Successful handler      | Source         | Event id                               |
| ------ | ----------------------- | -------------- | -------------------------------------- |
| Vigil  | `POST /api/vigil/claim` | `VIGIL_SPARK`  | `vigil:${identity.key}:${lastSparkAt}` |
| Cast   | `POST /api/cast`        | `CAST`         | `cast:${record.id}`                    |

- The caller resolves the verified `TempleIdentity` first and maps it through
  `resolveHeartOwner`, so Telegram and Supabase owners keep their own
  namespace (and an explicit `temple_identity_links` pair keeps its canonical
  `link` owner). Guest/anonymous completions never reach the award RPC.
- Vigil awards after `claimVigilSpark` returns `allowed: true`; the 24h spark
  cooldown is unchanged and a second request is rejected before any award.
- Cast awards after the `casts` row and its `temple_log` trace are committed.
  The trace is written before the award, so a missing heart migration or award
  error cannot remove the public Cast event from the chronicle.
- Both event ids are server-derived and unique, making a repeated award call a
  `duplicate` result. Neither handler retries the ritual or the paid AI call
  when the heart ledger is unavailable.
- The award call is best-effort and never changes the existing response shape,
  Cast limits, AI guardrails, `temple_log` rows or `/temple` heart mechanics.
- Award failures log only the source and a hashed event reference; the raw
  event id (which contains the identity namespace) never reaches logs.

## 5. Seed

`deriveHeartSeed(ownerType, ownerId, secret)` returns the first 8 bytes of
`HMAC-SHA256(secret, "${ownerType}:${ownerId}")` as 16 lowercase hex characters.
The server reads `HEART_SEED_SECRET`, falling back to `NEXTAUTH_SECRET` or
`NEXT_JWT_SECRET`; production fails closed when no secret is configured.

## 6. Verification evidence

Local PostgreSQL 18 replay of the migration (not production):

| Check                                                                   | Result                                  |
| ----------------------------------------------------------------------- | --------------------------------------- |
| `psql -f migrations/2026-12-21_heart_profile_server_model.sql`          | applied successfully                    |
| Re-apply the same migration                                             | idempotent, no errors                   |
| Duplicate event retries                                                 | one award, all later calls `duplicate`  |
| Mixed Vigil + Cast in one day                                           | `1 + 2 = 3`, further events 0           |
| Cast next day                                                           | `cast_cooldown`, 0                      |
| Cast after 7 days                                                       | awards 2                                |
| 100 Vigil awards with advancing 25h windows                             | `fragments_count = 100`, `completed_at` |
| 101st award                                                             | 0, reason `complete`                    |
| 20 parallel duplicate RPCs                                              | exactly 1 award                         |
| 20 parallel distinct RPCs                                               | 3 fragments total, 17 `daily_limit`     |
| `has_table_privilege('anon', 'public.hearts', 'select')`                | `false`                                 |
| `has_function_privilege('anon', award_heart_fragments(...), 'execute')` | `false`                                 |
| `service_role` heart select / award execute                             | `true`                                  |

Jest:

```bash
pnpm test --runInBand lib/heart
pnpm test --runInBand app/api/vigil/claim/__tests__/route.test.ts app/api/cast/__tests__/route.test.ts
pnpm typecheck
pnpm exec eslint lib/heart --max-warnings=0
```

The migration is additive and is **not** applied to production by this task.
`sql/audit/heart_profile_schema.sql` is the read-only production verification.
