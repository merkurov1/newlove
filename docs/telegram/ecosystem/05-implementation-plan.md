# 05 — Staged implementation plan

Status: proposal. Nothing in this document is applied, deployed or queued.

## 0. Record status

This task is an **Inbox / draft** record. The specification requires that it
must not enter the execution queue until the owner approves a later stage.

What this work did:

- read the repository and public Telegram previews;
- wrote this documentation package;
- changed no application code, migration, environment or integration.

What this work did **not** do, by design:

- no row was inserted or updated in `pierrot_dev_prompts`,
  `pierrot_dev_batches` or `pierrot_dev_batch_items`;
- no `pierrot_dev_claim_next_task` call;
- no queue, worker, cron or publish action.

Verification is owner-only and read-only: open the Workbench Inbox and confirm
the record is still `draft`, and that no batch contains it. The repository cannot
prove the production row state. `[U]`

## 1. Stage overview

| Stage | Name                                 | Produces                                         | Publishes? | Gate                         |
| ----- | ------------------------------------ | ------------------------------------------------ | ---------- | ---------------------------- |
| 0     | Audit and design (this package)      | technical map, metrics, editorial + group design | no         | owner reads and approves     |
| 1     | Read-only metrics + channel registry | registry, metric service, dry-run digest         | no         | D1, D2, D8 approved          |
| 2     | Draft composer + approval workflow   | drafts in owner DM, journal, no auto publish     | no         | Stage 1 green + 2-week soak  |
| 3     | Autonomous main-channel publishing   | capped automated posts, kill switch, journal     | yes        | explicit owner approval      |
| 4     | Group participation tiers            | Tier 1/2 in one allowlisted group                | group only | Stage 3 stable + 2-week soak |
| 5     | Discussion Group decision (optional) | decision + moderation plan                       | no         | separate owner decision (D7) |
| 6     | Review and retirement                | keep/retire formats, remove dead paths           | —          | quarterly review             |

Each stage is a separate task. Do not merge stages to save time; the soak
periods are the safety mechanism.

## 2. Stage 1 — read-only metrics and channel registry

**Goal:** make the facts in [02-metrics-inventory.md](./02-metrics-inventory.md)
computable in code, with no publishing.

Deliverables:

1. **Channel registry** (additive table, section 8) that pins:
   - `unframed` → the numeric chat id currently configured for Flow;
   - `heart_and_angel` → the numeric chat id used by the Vigil post;
   - `main` → @merkurov_am.

   The registry stores ids and the _name_ of the token env var, never a token.

2. **Pure metric modules** for Flow and Temple with the exact definitions,
   windows and null handling from document 02. Unit tests cover:
   - missing table/source → `null`, never `0`;
   - `reliableSince` inside the window → no delta;
   - `uncertain` crosspost excluded from success;
   - sparks counted once from the analytics source.
3. **Dry-run digest:** a private DM to the owner with the metrics that _would_
   be used by a Daily Summary. No channel post. Label every number with source
   and window.
4. **Channel identity check:** read the configured Flow channel id and the
   registry; report a mismatch loudly instead of silently relabelling.

Explicit non-goals: no `sendMessage` to @merkurov_am, no cron, no editorial
text generation, no changes to Flow or Temple.

Exit criteria:

- tests pass;
- dry-run digest arrives in the owner DM for 7 consecutive days;
- every number in the digest matches a read-only SQL check;
- owner confirms the channel mapping is correct.

## 3. Stage 2 — draft composer and approval workflow

**Goal:** produce channel-quality drafts, but require explicit owner approval.

Deliverables:

1. **Event normalization:** one row per source event in
   `telegram_editorial_events` with a stable `(source, source_id)` identity.
2. **Selection and scoring** exactly as in document 03, as pure functions.
3. **Composer** for the six formats, with deterministic post-checks:
   - every number appears in the input payload;
   - links restricted to an allowlist of hosts;
   - length and formatting limits;
   - forbidden-content pattern scan;
   - signature present;
   - fingerprint not seen in the last 14 days.
4. **Approval UI in Telegram DM:** `Approve`, `Edit`, `Skip`, `Delay`.
   Callback data carries only a draft UUID; authorization is the owner check,
   never callback data. `[R]` pattern already exists.
5. **Publication journal** even for skipped drafts (reason recorded).
6. **Owner "already covered" control:** the owner can mark an event as manually
   covered so automation will not repeat it. This is the only reliable way to
   handle manual posts, because the Bot API does not expose channel history.

Soak: 2 weeks or 20 drafts, whichever is longer. Track edit rate and skips.

Exit criteria:

- ≥ 80% of drafts approved with no or cosmetic edits;
- zero duplicates;
- zero unverifiable numbers;
- owner can pause the pipeline instantly.

## 4. Stage 3 — autonomous main-channel publishing

**Goal:** publish approved formats under hard caps, with a complete audit trail.

Preconditions:

- Stage 2 exit criteria met;
- the Pierrot bot is an administrator of @merkurov_am with post rights (owner
  action, verified once with a test post that is then deleted);
- kill switch tested;
- outbox tested with a forced Telegram failure and recovery.

Rules:

- only formats the owner explicitly marked `auto`;
- 3 posts per rolling 24 hours, 14 per rolling 7 days, 90-minute minimum
  interval, quiet hours;
- `manual_day` suppresses all automation for 24 hours; manual posts are never
  limited or delayed by it;
- every post goes through the durable outbox, never a direct fire-and-forget
  `sendMessage`;
- one conditional claim per draft, so a retry cannot double-post;
- publication journal records `draft_id`, `telegram_message_id`, `content_hash`,
  `mode`, `approved_by`, timestamps;
- a delivery failure is retried with backoff and never re-published as a new
  draft;
- `uncertain` delivery is surfaced to the owner, never auto-retried.

Kill switches, in order of speed:

1. DB setting `editorial_enabled=false` (no deploy);
2. env `PIERROT_EDITORIAL_AUTOPUBLISH=0` + redeploy;
3. disable the cron route.

Anton's manual posting is unaffected by all three.

## 5. Stage 4 — group participation

**Goal:** make Pierrot a good participant in one allowlisted group without
turning it into a feed.

Order of work:

1. **Tier 0 hardening:** silence logging, rate limits, value-test classifier,
   explicit `SILENT` outcome. No behaviour change yet.
2. **Tier 1 (optional):** one reaction per user per day, off by default.
3. **Tier 2:** initiative in @merkurov_art only, with all conditions from
   document 04, off by default, enabled for a 2-week soak.
4. **Tier 3:** moderation reporting only; deletion requires explicit owner
   permission.

Group allowlist is an operational setting, not a code constant: the database
setting is authoritative and the env variable is a bootstrap fallback. A group
not in the allowlist behaves exactly as today.

Exit criteria:

- no more than 1 initiative per 6 hours and 2 per day in the soak;
- ≥ 70% of Pierrot messages are direct answers to addressed questions;
- zero privacy incidents in manual review;
- owner can disable initiative without a deploy.

## 6. Stage 5 — Discussion Group decision

Only after Stage 4. Produce a short decision memo:

- moderation workload estimate;
- privacy expectations for existing members;
- whether comment replies are handled by a human, by Pierrot, or not at all;
- rollback (unlink) procedure.

Recommendation from this audit: keep @merkurov_art independent for now. `[P]`

## 7. Stage 6 — review and retirement

Quarterly:

- compare published vs skipped, edit rate, duplicate rejections, delivery
  failures;
- retire formats that consistently need heavy editing;
- remove unused env vars and tables only through a reviewed migration;
- never delete the publication journal.

## 8. Proposed additive schema (not applied)

Sketch only. It follows the existing patterns: RLS enabled, no policies, no
`anon`/`authenticated` grants, `service_role` only, no `SECURITY DEFINER`.
Column names may change during review. `pgcrypto` is already enabled by the
existing migrations (`sql/001_items_core.sql`, `migrations/2026-11-22_pierrot_dev_workbench.sql`),
so `gen_random_uuid()` is available.

```sql
-- 1. Channel registry: identity is data, not an env guess.
create table if not exists public.telegram_channels (
  channel_key text primary key check (channel_key ~ '^[a-z][a-z0-9_]{1,40}$'),
  telegram_chat_id bigint not null unique,
  username text,
  role text not null check (role in ('main', 'unframed', 'heart_and_angel', 'group')),
  bot_token_env text not null default 'PIERROT_BOT_TOKEN',
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Normalized source events (one row per real event).
create table if not exists public.telegram_editorial_events (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null references public.telegram_channels(channel_key) on delete cascade,
  source text not null check (source in ('flow', 'journal', 'temple', 'vigil', 'owner')),
  source_id text not null,
  event_kind text not null,
  occurred_at timestamptz not null,
  fingerprint text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (channel_key, source, source_id)
);

-- 3. Drafts, including skipped ones.
create table if not exists public.telegram_editorial_drafts (
  id uuid primary key default gen_random_uuid(),
  channel_key text not null references public.telegram_channels(channel_key) on delete cascade,
  format text not null check (format in (
    'daily_summary', 'project_update', 'flow_selection',
    'temple_report', 'personal_activity', 'pierrot_note'
  )),
  status text not null default 'draft' check (status in (
    'draft', 'approved', 'rejected', 'skipped', 'publishing',
    'published', 'failed', 'cancelled'
  )),
  body text not null,
  body_hash text not null,
  source_event_ids uuid[] not null default '{}',
  mode text not null default 'review' check (mode in ('review', 'auto')),
  reason text,
  approved_by bigint,
  approved_at timestamptz,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists telegram_editorial_drafts_channel_status_idx
  on public.telegram_editorial_drafts (channel_key, status, created_at desc);

-- 4. Publication journal (append-only in practice).
create table if not exists public.telegram_publications (
  id uuid primary key default gen_random_uuid(),
  draft_id uuid not null references public.telegram_editorial_drafts(id) on delete restrict,
  channel_key text not null references public.telegram_channels(channel_key) on delete restrict,
  telegram_message_id bigint,
  content_hash text not null,
  mode text not null check (mode in ('review', 'auto', 'manual')),
  status text not null check (status in ('sent', 'failed', 'uncertain')),
  error_code text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (draft_id)
);

-- 5. Operational flags.
create table if not exists public.telegram_editorial_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

insert into public.telegram_editorial_settings (key, value)
values ('editorial_enabled', 'false'::jsonb)
on conflict (key) do nothing;
```

Access pattern for every table above:

```sql
alter table public.<table> enable row level security;
revoke all on table public.<table> from public, anon, authenticated;
grant all on table public.<table> to service_role;
```

Hard rules for the migration:

- additive only; no `ALTER` of `items`, `distributions`, `temple_*`, `vigil_*`;
- not applied automatically;
- applied manually only after owner approval;
- a matching rollback file under `migrations/rollback/` is written but not
  executed;
- no secrets stored, only the **name** of the token env var.

## 9. Proposed environment variables (names only)

| Variable                                 | Default | Purpose                                  |
| ---------------------------------------- | ------- | ---------------------------------------- |
| `PIERROT_MAIN_CHANNEL_ID`                | unset   | main channel target, e.g. `@merkurov_am` |
| `PIERROT_EDITORIAL_AUTOPUBLISH`          | `0`     | global publish switch                    |
| `PIERROT_EDITORIAL_DRY_RUN`              | `1`     | compute only, send digest to owner       |
| `PIERROT_EDITORIAL_ROLLING_CAP`          | `3`     | hard cap per rolling 24 hours            |
| `PIERROT_EDITORIAL_MIN_INTERVAL_MINUTES` | `90`    | minimum gap between automated posts      |
| `PIERROT_EDITORIAL_QUIET_START`          | `00:30` | quiet hours start, owner timezone        |
| `PIERROT_EDITORIAL_QUIET_END`            | `08:00` | quiet hours end                          |
| `PIERROT_GROUP_ALLOWLIST`                | unset   | comma-separated group chat ids           |
| `PIERROT_GROUP_INITIATIVE`               | `0`     | Tier 2 switch                            |
| `PIERROT_GROUP_REACTIONS`                | `0`     | Tier 1 switch                            |
| `PIERROT_GROUP_MODERATION`               | `0`     | Tier 3 switch (report only)              |

Do not rename, repurpose or remove `TELEGRAM_CHANNEL_ID`,
`PIERROT_CHANNEL_ID`, `OSIRIS_CHANNEL_ID`, `TEMPLE_CHANNEL_ID`,
`HEART_AND_ANGEL_CHANNEL_ID`. The Flow and Vigil integrations keep their current
contract.

## 10. Proposed module layout (new code only)

```text
lib/telegram/ecosystem/
  channels.ts          registry read, cache, validation
  events.ts            normalize source events, stable identity
  metrics/flow.ts      FLOW-* and UNF-* definitions
  metrics/temple.ts    TPL-* definitions
  editorial/score.ts   deterministic significance score
  editorial/select.ts  dedupe + merge + selection
  editorial/compose.ts model call + strict template
  editorial/verify.ts  numbers, links, length, forbidden patterns
  editorial/frequency.ts caps, intervals, quiet hours
  editorial/fingerprint.ts text normalization + similarity
  publish/outbox.ts    durable claim + deliver + retry
  group/policy.ts      pure gates: addressed, value, caps, privacy
  group/react.ts       Tier 1 reactions
```

Minimal touches to existing files (Stage 2–4, each with tests):

- `app/api/pierrot/route.ts`: register approval callbacks;
- `app/api/pierrot/route.ts` group path: call the pure policy module before the
  existing AI call;
- a new cron route, e.g. `app/api/cron/telegram-editorial/route.ts`.

**Do not touch:**

- `lib/flow/crosspost.ts`, `lib/flow/telegram.ts`, `lib/flow/publish.ts`;
- `lib/vigil/*`, `lib/temple/*` delivery and analytics writes;
- `lib/telegram/notifications.ts` semantics;
- existing webhook registrations;
- existing migrations.

## 11. Publication safeguards checklist

- [ ] Independent on/off switch that does not affect Anton's manual posting.
- [ ] Frequency caps and minimum interval enforced before generation, not after.
- [ ] Source-event dedupe (14 days) and text fingerprint dedupe.
- [ ] Publication journal for published, failed, skipped and rejected.
- [ ] Durable outbox with a conditional claim (one message per draft).
- [ ] Retry with backoff; `uncertain` surfaced, never auto-retried.
- [ ] Missing source → block omitted or post skipped; never zero-filled.
- [ ] Every number traceable to a payload field and a source window.
- [ ] Link allowlist; no shorteners, no affiliate links.
- [ ] Signature and explicit authorship on every automated post.
- [ ] Owner approval in review mode; callback data is never authorization.
- [ ] No reading of `pierrot_tg_*` or group transcripts by the editorial job.
- [ ] Dry-run that writes nothing to the channel.

## 12. Test plan

### Unit (fast, pure)

- significance score boundaries and duplicate penalty;
- format selection and merge within 6 hours;
- frequency: cap, interval, quiet hours, consecutive-format limit;
- fingerprint similarity and 14-day rejection;
- metric mapping: Flow counts, crosspost states, sparks, rituals, deltas;
- null handling: missing table, `reliableSince` inside window, zero vs absent;
- forbidden-content scan;
- link allowlist and number verification;
- group value test: addressed/unaddressed, bot sender, social message,
  sensitive message, already answered;
- rate limits and cooldowns.

### Integration (mocked network and DB)

- outbox claim/deliver/retry/failure/uncertain;
- duplicate webhook and duplicate cron;
- approval callback authorization (non-owner rejected);
- kill switch stops all sends;
- channel registry mismatch is reported, not silently used.

### Security

- a static test that the editorial module does not import any
  `lib/pierrot/telegram/store` or `pierrot_tg_*` accessor;
- a test that no callback data can select owner mode;
- a test that no token or chat id is written to logs.

### Manual

- 7-day dry-run digest;
- 2-week review-mode drafts;
- one test post to the main channel, then delete it, to prove admin rights;
- one forced Telegram failure to prove retry and no duplicate.

## 13. Rollback

1. Set `editorial_enabled=false` (DB) — stops generation and publishing.
2. Set `PIERROT_EDITORIAL_AUTOPUBLISH=0` and redeploy — stops publishing.
3. Disable the cron route — stops scheduling.
4. Revert application code — additive tables remain harmless.
5. Do not drop tables during an incident. A rollback SQL file is prepared in
   advance, reviewed, and executed only with explicit approval.

Anton's manual posting and the existing Flow/Vigil integrations are never part
of a rollback.

## 14. Risk register

| Risk                                                  | Likelihood | Impact   | Mitigation                                          |
| ----------------------------------------------------- | ---------- | -------- | --------------------------------------------------- |
| Bot lacks admin rights in @merkurov_am                | medium     | high     | verify with one test post before Stage 3            |
| `TELEGRAM_CHANNEL_ID` points at an unexpected channel | medium     | high     | registry + startup mismatch report                  |
| Automated post duplicates a manual one                | high       | medium   | owner "already covered" + source dedupe             |
| Metric is misread as reach                            | medium     | high     | labels, editorial rule, forbidden wording           |
| Model invents a fact                                  | medium     | high     | payload-constrained generation + number/link checks |
| Group becomes noisy                                   | medium     | medium   | Tier 2 off by default, caps, silence logging        |
| Private/group leak into channel                       | low        | critical | separate stores, no read path, static test          |
| Cron/outbox duplicate                                 | medium     | medium   | conditional claim, unique draft_id, tests           |
| Telegram rate limit                                   | low        | medium   | conservative intervals, one message per draft       |
| Owner loses control                                   | low        | high     | two independent kill switches, journal              |

## 15. Acceptance mapping

| Task acceptance criterion                                        | Where it is addressed                           |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| Technical map of integrations and confirmed production behaviour | 01, sections 1–11                               |
| Metrics have source, meaning, period and limits                  | 02, sections 3–5                                |
| Dedupe method for Flow/UNFRAMED and Temple/Heart & Angel         | 02, section 6                                   |
| Main channel designed as authored media, 1–3/day not a quota     | 03, sections 1, 4, 7                            |
| Editorial formats and Anton/Pierrot authorship rules             | 03, sections 2, 4                               |
| Pierrot roles in channel and group, silence/initiative/privacy   | 04, sections 1–9                                |
| Flow → UNFRAMED and Temple → Heart & Angel preserved             | 01, sections 6–7; 05, section 10 (do-not-touch) |
| Group is not a mirrored feed, no artificial activity             | 03 section 8; 04 sections 3, 7, 11              |
| Work split into audit then separate implementation approval      | 05, sections 1–6                                |
| Record stays in Inbox as draft and is not queued                 | 05, section 0 (owner verification required)     |

## 16. Explicitly out of scope for this task

- any code or migration;
- any production environment change;
- any webhook re-registration;
- any new bot;
- any change to Flow → UNFRAMED or Temple → Heart & Angel;
- linking the Discussion Group;
- enabling autonomous publishing;
- adding the record to the execution queue.
