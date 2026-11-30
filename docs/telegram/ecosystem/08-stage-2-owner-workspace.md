# 08 — Telegram Editorial owner workspace

Status: **implemented in the repository, not deployed**. Stage 3 publishing
remains a separate gated step. This note describes the owner-facing surface
added on top of the Stage 2 review-only pipeline.

## 1. One section, one source of truth

The owner opens `/admin/pierrot/editorial` from **DASH → Telegram Editorial**
or from the legacy admin navigation. The page is inside the existing Pierrot
workspace shell and uses the same paper/ink/serif/mono tokens. There is no
second editorial panel and no public page.

The page is server-rendered from persisted rows only. The client never invents
default settings:

| Surface         | Read                                             | Write                                                          |
| --------------- | ------------------------------------------------ | -------------------------------------------------------------- |
| Cycle settings  | `GET /api/telegram/ecosystem/editorial/settings` | `POST …/settings` with only `editorial_enabled` / `manual_day` |
| Status snapshot | `GET /api/telegram/ecosystem/editorial/status`   | read-only                                                      |
| Preview         | `GET /api/telegram/ecosystem/editorial`          | read-only, `dryRun: true`                                      |
| Compose run     | —                                                | `POST /api/telegram/ecosystem/editorial`                       |
| Draft decisions | status snapshot                                  | `POST …/drafts/<uuid>` with `approve/edit/skip/delay`          |

Every handler repeats the owner check on the server. The page itself also
rejects a verified Telegram admin who is not the configured owner. The admin
role alone is not treated as owner identity when a Telegram id is present.

## 2. What the owner sees

1. **Cycle state** — two real switches backed by
   `telegram_editorial_settings`; the page explains that turning them off stops
   generation without a deploy.
2. **Last run** — the latest run record (started/finished, draft/blocked/skipped
   counts, private-Telegram delivery count and per-source booleans). The record
   lives in the existing settings table under `last_run`, so no new migration
   is required. The append-only decision journal remains the detailed audit.
3. **Sources** — Flow, Journal and Temple with stored-event counts for 14 days,
   the latest event time and whether the last run actually found events.
4. **Formats** — all six formats with their fixed gate description, current
   readiness and a translated skip/block reason. There are deliberately **no
   per-format or per-source switches** because the backend has no such settings.
5. **Run controls** — one primary POST button and one clearly labelled
   `Предпросмотр (GET)` button. The preview states that nothing was created,
   saved or sent.
6. **Drafts** — format, status, creation time, source keys, source-event count,
   full final text, private-Telegram destination and the last audit entries.
   Actions are `approve`, `edit`, `skip` and `delay`; edit text is validated
   again by the existing server-side deterministic validator.
7. **Empty states** — "Черновиков пока нет" and "Генераций ещё не было"
   instead of an unexplained blank panel.

The workspace exposes two clearly separate operations: **Обновить статус**
(`POST /api/telegram/ecosystem/editorial/refresh`) and **Создать черновик**
(`POST /api/telegram/ecosystem/editorial`). The first refreshes sources and the
snapshot; the second only composes from stored events. There is no duplicate
preview/recalculate button.

The `RU | EN` toggle is a `?lang=ru|en` query on the same page. Russian is the
default to match the rest of the admin.

## 3. Run safety

- The run button is disabled when the cycle is off, manual day is on, or a
  fresh run lock exists. The client also ignores a second click while a request
  is pending.
- The server takes a durable lock in the existing settings table
  (`run_lock`). Acquisition is an atomic conditional update plus an insert
  conflict tie-break; a crashed run releases the UI after the 300-second TTL.
- A second concurrent POST receives `409 run_in_progress` before source
  refresh, generation, persistence or Telegram delivery.
- Sequential runs keep the Stage 2 protections: stable event identity,
  manual-covered exclusion, 14-day source dedupe, format cadence, text
  fingerprint and validation.
- Refresh and generation are separate records: `last_refresh` stores per-source
  diagnostics and `last_run` stores generation counts. One failed source does
  not stop the other two and never empties its previously stored events.
- The generation route has no Telegram recipient at all. Review delivery is an
  explicit owner action; draft generation cannot send or publish.
- `approve` records an approval and journal row. It does not publish, enqueue
  an outbox row or call a channel API.

## 4. Draft actions and audit

`POST /api/telegram/ecosystem/editorial/drafts/<uuid>` accepts exactly:

```json
{ "action": "approve" }
{ "action": "edit", "body": "new text" }
{ "action": "skip", "reason": "optional" }
{ "action": "delay", "delayedUntil": "optional ISO date" }
```

Unknown actions, empty edits, non-ISO delays, invalid transitions and failed
validation return 4xx with a stable code. `validation_failed` also returns the
violations, and the body is not saved. Every successful decision returns the
new draft plus the journal entry appended by `reviewStoredDraft`; the journal
grant remains `select, insert` only.

## 5. Responsive layout

- Two columns above 900px for state/sources/formats.
- One column on iPad portrait and mobile; switches, source status and draft
  actions stack vertically.
- Draft text uses `pre-wrap`, a scrollable max height and full-width controls
  (44px minimum) for touch.
- The page scrolls inside the existing `.pw-page` surface, so the workspace
  topbar and safe-area behaviour are unchanged.

## 6. Verification performed

```bash
pnpm typecheck
pnpm lint
pnpm test --runInBand
pnpm build   # with dummy Supabase env values; no production calls
```

Relevant tests:

- owner and non-owner access for page, settings, status, refresh and draft actions;
- refresh reports success/empty/error per source, partial success, and keeps
  stored events when a source fails;
- refresh never creates drafts, journals or Telegram messages;
- POST generation uses stored events only, never re-ingests and never sends;
- GET preview never persists or sends; POST returns drafts/blocked/skipped;
- concurrent POST returns 409 without refresh, ingest, persist or send;
- lock release on success and failure; expired lock is ignored by the UI;
- settings read/write through the persisted service, no fake controls;
- edit validation failures return 422 and violations;
- empty draft/journal/last-run states; RU/EN copy; mobile-safe markup.

## 7. Unverified production prerequisites

- The Stage 2 migration
  `migrations/2026-11-28_telegram_editorial_stage2.sql` must already be applied
  in the target Supabase project. This task did not query production.
- `PIERROT_OWNER_TELEGRAM_ID` (or the existing fallback owner env) must be set;
  otherwise the run returns a clear 503 and no draft is sent.
- The Telegram bot webhook must already be registered for the existing Stage 2
  callbacks. This task did not re-register or modify it.
- The owner browser session must resolve to an ADMIN profile; a Telegram
  profile id, when present, must equal the configured owner.
- No screenshot is committed from this headless environment. The route and
  component tests exercise the rendered copy and action wiring; a visual check
  on production hardware remains an owner step.
