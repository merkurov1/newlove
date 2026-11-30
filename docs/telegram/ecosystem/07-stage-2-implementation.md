# 07 — Stage 2 implementation notes (review-only draft composer)

Status: **implemented in code, not applied, deployed or published**. This note
covers only Stage 2 from [05-implementation-plan.md](./05-implementation-plan.md).
Stage 3 autonomous publishing and Stage 4 group participation are untouched.

## 0. Gate record before code changes

| Gate item                                                       | Evidence in this repository                                                                                         | Status                                                                |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Stage 1 PR #201 merged                                          | Merge commit `6ea92f12` is in `main` history                                                                        | satisfied                                                             |
| Registry migration reviewed/applied                             | Additive file `migrations/2026-11-28_telegram_channel_registry.sql` with paired rollback exists                     | repository artifact present; production application is owner-attested |
| UNFRAMED and Heart & Angel numeric ids reconciled               | Stage 1 code deliberately refuses to guess; the owner-approved task records reconciliation                          | owner-attested; not independently verifiable from the repository      |
| 7-day owner dry-run digest soak                                 | The task acceptance records an explicit owner waiver; the soak continues in parallel as a release-verification item | owner-waived                                                          |
| Stage 1 marked verified with deployment/reconciliation evidence | Deployment and production SQL are runner/owner-owned                                                                | owner-attested                                                        |

This task does not query production, apply migrations, call Vercel/Supabase
management APIs or re-register webhooks. The repository can prove the code and
migration artifacts; it cannot prove production deployment state.

## 1. What Stage 2 adds

New code lives under `lib/telegram/ecosystem/editorial/`:

| Module                                               | Responsibility                                                                                                                       |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `types.ts`                                           | Formats, sources, draft/journal/status types; review-only mode                                                                       |
| `events.ts`                                          | Normalization with stable `(channelKey, source, sourceId)` identity; rejects private/group payloads                                  |
| `score.ts`                                           | Fixed significance weights and threshold 55; duplicate/unverified/promotional/private penalties                                      |
| `select.ts`                                          | 6-hour merge for related events, deterministic ranking, format gates and cadence                                                     |
| `compose.ts`                                         | Strict templates for the six formats; no model call; Pierrot signature; third-person Anton                                           |
| `verify.ts`                                          | Number provenance, URL allowlist, length/label/signature, forbidden patterns, provenance, manual-covered and 14-day duplicate checks |
| `fingerprint.ts`                                     | Deterministic text fingerprint and Jaccard similarity                                                                                |
| `pipeline.ts`                                        | Pure normalize → select → compose → validate pipeline; no send/publish                                                               |
| `review.ts`                                          | Owner authorization, callback parsing, Approve/Edit/Skip/Delay, manual-covered control, journal entries                              |
| `reviewMessage.ts`                                   | Private owner-DM review text and four-button keyboard                                                                                |
| `repository.ts`, `memoryStore.ts`, `store.server.ts` | Storage boundary, deterministic test adapter, service-role Supabase adapter                                                          |
| `service.server.ts`                                  | Server orchestration; no send/publication path                                                                                       |
| `ingest.server.ts`                                   | Read-only ingestion from approved public sources (`items`, `letters`, Stage 1 Temple metrics)                                        |
| `telegramReview.server.ts`                           | Owner DM callback and `/editorial_edit` command handlers                                                                             |

New owner-only routes:

- `GET/POST /api/telegram/ecosystem/editorial` — preview/generate; POST sends
  drafts only to the server-derived owner DM.
- `POST /api/telegram/ecosystem/editorial/covered` — owner "already covered"
  control.
- `POST /api/telegram/ecosystem/editorial/settings` — `editorial_enabled` and
  `manual_day` pause switches.

The only touch to an existing application file is `app/api/pierrot/route.ts`:
one `ed:(approve|edit|skip|delay):<uuid>` callback registration and one
`/editorial_edit` command. Both delegate to the owner-checked handler.

## 2. Six formats

| Format              | Gate                                                                                 | Length   |
| ------------------- | ------------------------------------------------------------------------------------ | -------- |
| `daily_summary`     | ≥ 1 event ≥ 55 with a verified source; at most once per 24h                          | 550–1500 |
| `project_update`    | named milestone/release/visible change with a concrete fact; one per project per 48h | 400–1200 |
| `flow_selection`    | ≥ 2 eligible Flow items; at most once per 24h                                        | 300–1200 |
| `temple_report`     | reliable 7-day window; at most once per 7 days                                       | 600–1400 |
| `personal_activity` | verified own item/Journal issue explicitly standalone; at most once per 24h          | 300–1000 |
| `pierrot_note`      | real trigger event; 3 per 7 days; never consecutive days                             | 500–1500 |

The composer is a template, not a generative model. Every printed number is
validated against the concatenated source payload. Missing facts throw
`ComposeError`, which the pipeline records as a blocked draft.

`personal_activity` and `pierrot_note` require an explicit `source='owner'` event
(`standalone=true` or `pierrotNoteTrigger=true`). Stage 2 does not infer an
owner milestone, personal post or note from a database row alone.

Selection also stores the draft `topic_keys`: the Daily Summary avoids repeating
the previous day's headline topic, and Project Update is capped per project for
48 hours. Source-event identity and text fingerprint remain hard 14-day
dedupe rules.

## 3. Owner workflow

1. Apply the Stage 2 migration manually after review. It is not applied by the
   application.
2. Set `editorial_enabled=true` (DB/owner route) when the owner is ready.
3. POST `/api/telegram/ecosystem/editorial/refresh` — one owner-only operation
   reads Flow, Journal and Temple independently, diagnoses each source
   (`success` / `empty` / `error`), persists only successful normalized events
   and recalculates the room snapshot. A failed source keeps its previously
   stored events. This route never creates drafts or sends Telegram messages.
4. POST `/api/telegram/ecosystem/editorial` — generates drafts only from the
   events already stored in `telegram_editorial_events`. It does not re-ingest
   sources, does not send review messages and does not publish. The response
   returns created drafts, blocked formats with violations and skipped formats
   with reasons.
5. Owner presses `Одобрить` / `Изменить` / `Пропустить` / `Отложить`.
   - Callback data is exactly `ed:<action>:<draft-uuid>`; it contains no user,
     chat or owner id.
   - The handler compares `ctx.from.id` with the server-configured owner id.
   - Edit opens `/editorial_edit <uuid> <new text>`; the edited body is validated
     again before it is saved.
5. Approve records `status=approved`, `approved_by`, `approved_at` and a journal
   row. It does **not** publish or enqueue a public channel post. Approval may
   deliver the exact final preview to the owner DM, but that is an explicit
   owner action, not an automatic side effect of draft generation.
6. The admin draft card has an explicit `🧪 Тест в личный чат` action. It calls
   `POST /api/telegram/ecosystem/editorial/drafts/<uuid>/test-send`, renders the
   current stored body through the same Telegram renderer, adds a clear test
   banner and sends it only to the server-derived owner DM. The request body is
   not read, no review keyboard is attached, and no draft/journal row is
   changed. Repeating the test or editing first always uses the latest stored
   body.
7. `editorial_enabled=false` or `manual_day=true` stops generation without a
   deploy.

Temple metrics are not a standalone format or draft. The Daily Summary carries
a short «Сегодня в Храме» block for the current UTC day, with one daily metrics
line (sparks, stable identities, sessions). Per-ritual completions and
lifetime/cumulative totals are not rendered, including from older stored
payloads. A missing source is omitted; a verified zero stays zero. The legacy
`temple_report` format key is kept only so already-stored drafts remain
readable, and format selection never creates a new one.

## 4. Data and privacy boundaries

- Ingested sources: published public `items`, published Journal `letters`, and
  Stage 1 Temple metrics derived from `temple_analytics_events` / sessions.
- Never ingested: private chats, DMs, group transcripts, `pierrot_tg_*`, Cast
  answers, Absolution identities, Whispers.
- Normalization rejects payload keys or values that look like transcripts.
- No Flow/Vigil delivery path, webhook registration, bot token, `items`,
  `distributions`, `temple_*` or `vigil_*` table is changed.
- Every numeric metric is printed with its source and UTC window; missing data
  omits the block instead of writing zero.

## 5. Migration

`migrations/2026-11-28_telegram_editorial_stage2.sql` adds:

- `telegram_editorial_events`
- `telegram_editorial_drafts`
- `telegram_editorial_journal`
- `telegram_editorial_manual_covered`
- `telegram_editorial_settings`

All tables have RLS enabled. No policy is created and no grant is given to
`public`, `anon` or `authenticated`. `service_role` receives access; the journal
receives only `select, insert`, so outcomes cannot be rewritten. `mode` is
constrained to `review`; there is no publication/outbox table and no `auto`
status. The paired rollback drops only these additive tables.

## 6. Verification

Focused commands used for this area:

```bash
pnpm typecheck
pnpm exec eslint lib/telegram/ecosystem/editorial app/api/telegram/ecosystem/editorial app/api/pierrot/route.ts
pnpm jest lib/telegram/ecosystem/editorial app/api/telegram/ecosystem/editorial --runInBand
```

Covered tests:

- score weights, threshold boundary and duplicate penalty;
- 6-hour merge and deterministic selection;
- all six formats and length/label/signature checks;
- number provenance, URL allowlist, forbidden patterns and 14-day rejection;
- callback tampering, non-owner rejection, approve/edit/skip/delay and
  invalid-draft blocking;
- journal completeness, duplicate events, manual-covered events;
- migration additivity, RLS/service-role-only grants and paired rollback;
- static guard against private/group stores and public/cron publishing paths;
- route test proving the owner DM recipient is server-derived and no public
  send happens.

## 7. Explicit non-goals

- No autonomous or scheduled publishing.
- No Stage 3 outbox, caps, quiet hours or kill-switch publishing.
- No Stage 4 group participation.
- No production migration application, deployment or webhook change.
- No new provider, model call or external news ingestion.
