# Pierrot Actions executor — failure handling and the four affected tasks

Status: implemented and locally verified. No production migration was applied.
Date: 2026-11-29.
Scope: executor failure diagnostics, partial-result handling, PR verification and
the bounded execution-retry migration/state machine.

## 1. What was wrong

The previous executor already refused to call `complete` for a non-zero OpenCode
exit and already attempted to preserve changed files. It still had four defects:

1. **The exact failure cause was not durable.** Stdout and stderr were joined and
   only one `log_excerpt` was sent. The structured OpenCode JSON error/tool events
   were not extracted, so an exit code 1 could not be attributed later to a
   provider error, a failed shell command or a plain stderr fatal error.
2. **Failure diagnostics were not a first-class record.** There was no
   `worker.opencode_failure` journal event and no structured diagnostics in the
   attempt verification payload. Diagnostics could disappear if the combined
   excerpt was truncated by a large stdout stream.
3. **The server trusted a self-reported head SHA.** `completeAttempt` would move a
   task to review and reconcile a pull request from the executor's SHA without
   asking GitHub whether that commit was actually the head of the attempt
   branch. A preserved partial commit could also be used as a retry base without
   independent confirmation.
4. **The server did not reject a non-zero completion at the API boundary.** The
   worker checked the exit code, but a stale/out-of-order `complete` call with a
   non-zero exit could still be recorded as a successful review.

The retry migration `migrations/2026-12-16_pierrot_dev_execution_retry.sql`
was present, but it was not covered by a check that later migrations preserve
its claim predicates. The later FIFO migration
`2026-12-18_pierrot_dev_queue_fifo_alignment.sql` does preserve the retry
predicate and the `retry_after_at = NULL` reset, so no migration rewrite was
needed.

## 2. Historical diagnosis of the four affected tasks

The public Actions run pages show the worker exiting with code 4 and the generic
annotation "Execution failed; the attempt and diagnostics are in Supabase". The
old worker did not retain the stderr/tool-failure portion separately, so the
provider/tool message that produced OpenCode exit 1 is not recoverable from the
repository or the public run summary. This loss of the raw cause is itself the
failure-handling defect repaired here.

The preserved branch heads were independently re-checked in a detached
worktree (no branch was modified, reset, rebased or pushed):

| Task                                   | Preserved branch                                     | Latest attempt       | Local verification of the preserved commit       |
| -------------------------------------- | ---------------------------------------------------- | -------------------- | ------------------------------------------------ |
| `d855cff8-6540-426a-abbe-039ab0723260` | `pierrot/dev/d855cff8-6540-426a-abbe-039ab0723260/2` | 2, commit `39e7582c` | focused Jest: 70/70 passed; `tsc --noEmit` clean |
| `ec431cdd-d3bc-4458-a701-ad5eceafbb86` | `pierrot/dev/ec431cdd-d3bc-4458-a701-ad5eceafbb86/2` | 2, commit `869a24bf` | focused Jest: 32/32 passed; `tsc --noEmit` clean |
| `636e060c-7159-4ee5-bcf4-d3b5deb8fdeb` | `pierrot/dev/636e060c-7159-4ee5-bcf4-d3b5deb8fdeb/1` | 1, commit `61c4312a` | focused Jest: 41/41 passed; `tsc --noEmit` clean |
| `d97eca54-5aac-4b78-8dab-ddd4fc24e584` | `pierrot/dev/d97eca54-5aac-4b78-8dab-ddd4fc24e584/1` | 1, commit `3738a511` | focused Jest: 29/29 passed; `tsc --noEmit` clean |

Known failed Actions runs for the retried tasks:

- `d855cff8…` attempt 2: run `46266586842` (`#283`), started 13:16, failed after
  12m37s, worker exit 4.
- `ec431cdd…` attempt 2: run `46267685419` (`#284`), started 13:29, failed after
  9m58s, worker exit 4.

Because the product code on every preserved commit passes its own tests and
typecheck, the four failures were executor/CLI-level aborts, not broken product
changes. The exact provider/tool message for those historical runs remains
unverified until the attempt records can be read; future failures now retain it.

## 3. What is now persisted

On a non-zero OpenCode exit the worker builds a bounded structure and persists it
twice:

- as the attempt `verification.diagnostics` field through the existing `fail`
  action;
- as a `worker.opencode_failure` journal event with a deduplicated key.

The structure contains:

```json
{
  "version": 1,
  "success": false,
  "exitCode": 1,
  "signal": null,
  "timedOut": false,
  "cancelled": false,
  "cause": { "code": "OPENCODE_TOOL_FAILURE", "summary": "bash (pnpm test): ..." },
  "stderrTail": "...",
  "stderrErrorLines": ["..."],
  "toolFailures": [{ "tool": "bash", "command": "...", "message": "...", "outputTail": "..." }],
  "errorEvents": [{ "type": "error", "name": "...", "message": "..." }],
  "counts": { "stderrLines": 4, "toolFailures": 1, "errorEvents": 1 }
}
```

All strings pass through the worker's environment-secret redaction and a generic
credential-pattern redactor before being logged or sent to the API. The
`log_excerpt` now reserves a separate stderr tail so a large stdout event stream
cannot push the fatal message out.

`success` is false for every non-zero exit, timeout or cancellation. The server
also rejects `complete` when `exitCode !== 0` (`DEV_NON_ZERO_EXIT`), so a racing
or stale completion cannot turn a failure into a review/PR.

## 4. Partial-result path

A failed attempt still commits and pushes useful changes to the per-attempt
branch with a `wip(dev): ...` commit. The failure payload records:

- `headSha` and `changedFiles`;
- `verification.partialResult`, including whether GitHub independently confirms
  that SHA as the branch head;
- `preserved`, `verified`, `reason` and the observed branch head.

The next bounded retry resumes from the preserved commit **only** when the
server's GitHub branch-head check succeeded. An unverified partial result is
still preserved for the owner, but it is never used as an automatic retry base.
No pull request is created for a failed/partial attempt.

## 5. Pull-request gate

`ensurePullRequest` now performs an independent GitHub branch-head check before
creating or updating any PR. The attempt's self-reported `headSha` must equal the
actual head of `pierrot/dev/<task>/<attempt>`. If the branch is missing, the SHA
does not match, or GitHub is unavailable, the server records
`pull_request.verification_failed` and creates/updates no PR. This is independent
of the executor's self-report and keeps the PR review path honest.

## 6. Retry state machine

The migration and the in-code policy are now both verified:

- at most 3 automatic attempts per task;
- exponential backoff starting at 60 seconds, capped at 15 minutes;
- only `EXECUTION_TIMEOUT`, `OPENCODE_FAILED`, `OPENCODE_INTERRUPTED` and
  `OPENCODE_REPORT_MISSING` retry automatically;
- permanent failures (cancel, security, file limit, commit/push/branch) never
  retry;
- after the budget the task moves to `manual_review`, not another loop;
- duplicate `fail` deliveries are idempotent because terminal attempts return
  their existing row;
- without the additive migration the policy degrades to a terminal `failed`
  task and records `task.retry_unavailable`.

Manual application order (owner action, never automatic, never in this task):

1. `migrations/2026-12-16_pierrot_dev_execution_retry.sql`
2. `migrations/2026-12-18_pierrot_dev_queue_fifo_alignment.sql` (already contains
   the retry predicate; apply it only after 12-16 so the column exists)

Before applying anything, run the read-only preflight in
`sql/audit/pierrot_dev_execution_retry.sql` (Part A). It prints the managed
history rows, the existing `pierrot_dev_prompts_status_check` definition, every
row whose status would fail the widened constraint, and the current claim
functions. Part A is safe before the migration exists. Part B is post-apply and
checks the nullable `retry_after_at` column, the partial index, both claim
predicates and the apply order. Every statement is a `SELECT`; the file never
writes data or secrets.

**Do not apply 12-16 after 12-18.** The retry migration replaces
`pierrot_dev_claim_next_task` with the claim order that existed before the FIFO
alignment migration. If Part A1 shows `20261218000000` already recorded but
`20261216000000` missing, stop and let the owner reconcile the history; the
`retry_after_at` column already exists in that schema and 12-18 is the
authoritative claim definition. The supported order is 12-16 then 12-18.

The migration is additive and idempotent:

- `ADD COLUMN IF NOT EXISTS retry_after_at TIMESTAMPTZ` (nullable, so every
  existing row is immediately eligible);
- `CREATE INDEX IF NOT EXISTS pierrot_dev_prompts_retry_after_idx`;
- `DROP CONSTRAINT IF EXISTS` followed by re-adding the same status constraint
  with every previous value plus `manual_review`;
- `CREATE OR REPLACE FUNCTION` for both claim RPCs with the backoff predicate
  and the atomic `retry_after_at = NULL` reset.

`lib/pierrot/dev/workbench/__tests__/executionRetryMigration.test.ts` verifies
that the widening keeps the whole previous vocabulary, that no earlier
migration references `retry_after_at`, that later migrations preserve both the
predicate and `manual_review`, and that the version sorts after the documented
production floor (`20261213000000`). The executor still degrades to a terminal
`failed` task when `isExecutionRetrySchemaReady()` reports the column missing,
so code and schema can be deployed in either order.

Verification after applying:

```sql
SELECT status, retry_after_at FROM public.pierrot_dev_prompts WHERE status = 'queued';
SELECT pg_get_functiondef('public.pierrot_dev_claim_next_task(text,integer)'::regprocedure);
SELECT pg_get_functiondef('public.pierrot_dev_claim_task(uuid,text,integer)'::regprocedure);
```

Both function definitions must contain
`(p.retry_after_at IS NULL OR p.retry_after_at <= NOW())` and
`retry_after_at = NULL`. A future `retry_after_at` must make both claim
functions return NULL.

## 7. Next steps for the four preserved tasks

Do not retry, rebase, rewrite or force-push these branches as part of this
change. They were intentionally left untouched.

1. **`d855cff8…`** — review `pierrot/dev/…/2` (`39e7582c`). The Financial Times
   URL parsing changes and tests pass. If accepted, queue a new attempt that
   resumes from this verified commit; otherwise ask the owner which behaviour to
   change before retrying.
2. **`ec431cdd…`** — review `pierrot/dev/…/2` (`869a24bf`). The YouTube
   channel-analytics changes and tests pass. The prior attempt exhausted its
   automatic retry budget; a fresh attempt requires an explicit owner decision.
3. **`636e060c…`** — review `pierrot/dev/…/1` (`61c4312a`). The Facebook page
   connection and migration changes pass focused tests and typecheck. The
   additive migration `2026-12-18_facebook_page_connection.sql` still needs an
   owner review and must not be applied automatically.
4. **`d97eca54…`** — review `pierrot/dev/…/1` (`3738a511`). The Telegram inline
   surfaces changes pass focused tests. A fresh attempt is needed to produce a
   structured final report and a verified PR; the old branch is the resume base.

No task branch was pushed, reset, rebased, deleted or overwritten by this work.
