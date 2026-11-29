# Pierrot Dev — incremental execution and explicit release pipeline

Status: implemented, not released.
Date: 2026-11-29.
Scope: the Pierrot Dev task queue only. Product behaviour, URLs and the existing
Temple redesign run are untouched.

## 1. Audit summary (what existed before this change)

| Concern        | Existing implementation                                                                                                                    | Decision                                                                |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| Queue          | `public.pierrot_dev_prompts`, strict FIFO by `queue_position`, `queued_at`, `created_at`, `id`; one active attempt system-wide             | Preserved unchanged                                                     |
| Dispatch       | `dispatchNextQueuedTask` + atomic `pierrot_dev_reserve_actions_dispatch` RPC, one workflow per task                                        | Preserved; a completion/failure/release triggers the next eligible task |
| Executor       | Ephemeral GitHub Actions runner (`pierrot-actions-executor.yml`) running `scripts/pierrot/dev-worker.mjs`; Codespace is the manual reserve | Preserved                                                               |
| Commit/branch  | Worker pushes `pierrot/dev/<task>/<attempt>`; server creates one authoritative PR after completion                                         | Kept only for `legacy` tasks                                            |
| Verification   | PR CI on the exact head; finalizer merges only green PRs and verifies production                                                           | Kept only for `legacy` tasks                                            |
| Release        | `getReleaseOverview` was read-only; `PIERROT_DEV_RELEASE_URL` could link to an external console                                            | Replaced by the owner-triggered `Pierrot Release` workflow              |
| Vercel         | `vercel.json` already disables Git deployments for every branch except `main`                                                              | Preserved; integration commits cannot create a Preview                  |
| Schema history | Additive migrations; claim functions last replaced by `2026-12-16` and `2026-12-18`                                                        | New additive migration only                                             |

## 2. Execution modes

Every task has a durable `execution_mode`:

- `incremental` — the default for newly queued tasks. The worker commits to the
  single shared branch `pierrot/dev/integration`; the server independently
  verifies the commit head, persists the baseline report and marks the task
  `verified`. No pull request, no per-task Preview, no per-task full CI/build.
- `legacy` — unchanged isolated branch
  `pierrot/dev/<task>/<attempt>` → PR → full CI → Preview → finalizer merge →
  production verification. Only grandfathered tasks use this.

The only grandfathered task is the running Temple redesign
`bb0af8a7-2930-4870-a7cf-cc7f6f855826`. It is not interrupted, rebased or
re-dispatched by this change. The Temple text replacement task
`6bf167ed-62d2-4732-9ae6-39ebe28e1dfd` is explicitly incremental and must run
after this pipeline task.

The SQL claim functions derive the branch and base ref from the persisted mode,
so a client cannot accidentally send incremental work to a per-attempt branch.

## 3. Per-task baseline vs release verification

Incremental execution is split into two different gates:

1. **Per task (cheap, fast).** The executor reports the commands it actually ran.
   A failed command, or an incremental task with no passing command, blocks the
   commit locally and is rejected again by the server. The attempt is failed,
   the task is `blocked`, and the reason is persisted. The full suite and build
   are never run per task.
2. **Release (full, once).** The owner-triggered workflow pauses the queue,
   refuses while any task is active, runs the full test suite and one production
   build, then fast-forwards `main` to the recorded integration commit.

## 4. Owner release procedure

Workflow: **Pierrot Release** (`.github/workflows/pierrot-release.yml`).

1. Open **Actions → Pierrot Release → Run workflow** on `main`.
2. Set `confirm` to exactly `release`.
3. Optionally set `runner_label` to the existing self-hosted Codespaces runner
   label. The default is `ubuntu-latest`; using an existing runner avoids
   provisioning a new environment. Do not create a per-release Codespace.
4. The workflow:
   - acquires the durable `release:lock` and calls `release_begin`;
   - pauses the queue and refuses if an attempt or `in_progress` task exists;
   - records `integration_branch`, target SHA, main SHA and commit range;
   - installs dependencies and runs full `typecheck`, `lint`, Jest and `build`;
   - re-checks that the integration head is still the recorded SHA;
   - fast-forwards `main` only (`git merge-base --is-ancestor` guard, no force);
   - verifies `origin/main` and calls `release_complete`.
5. Vercel's existing Git integration deploys `main`. This workflow never calls a
   Vercel API or `vercel --prod`.

On failure the `always`-style failure step calls `release_fail` with the failing
stage, the recorded commit range and a recovery path. The queue is resumed only
when this release paused it, and `main` is not moved. On success the queue is
also resumed: later task commits accumulate on the integration branch until the
next explicit release.

Re-running is idempotent: the target SHA is fixed at preflight, a moved head is
refused, and `release_complete` refuses unless `origin/main` equals the promoted
SHA. A stale lock older than six hours is reclaimed explicitly.

## 5. Migration state

Additive migration: `migrations/2026-12-20_pierrot_dev_execution_modes.sql`.

- adds `execution_mode` (`legacy | incremental`, default `incremental`),
  `baseline_verification`, `integration_commit_sha`, `released_at`;
- sets `bb0af8a7-…` to `legacy` and `6bf167ed-…` to `incremental`;
- replaces both claim functions to derive the branch/base ref from the mode;
- preserves the advisory lock, one-active-attempt guard, FIFO order and retry
  backoff.

It must be applied manually; **do not apply it to production as part of this
task**. Until it is applied, the application treats every task as `legacy`, so
no task is silently moved onto the shared branch.

Rollback:
`migrations/rollback/2026-12-20_pierrot_dev_execution_modes_rollback.sql`
(manual, additive columns only). Re-apply `2026-12-18` and `2026-12-16` to
restore the previous claim functions if a full revert is required.

## 6. Failure, retry and serialization guarantees

- Claims are serialized by `pg_advisory_xact_lock(7340219)` and a partial unique
  index allowing one active attempt. Only one task can edit the integration
  branch at a time. The release gate `pierrot_dev_release_begin()` takes the
  same advisory lock, so a release cannot race a claim.
- A failed task is recorded as `failed`/`blocked`; the dispatcher skips it and
  continues with the next eligible task. It does not block unrelated work.
- A failed incremental baseline is never presented as a successful commit: the
  worker refuses to push, and the server rejects a completion that reports a
  failed or missing baseline.
- Partial work is preserved only on the legacy per-attempt branch. Incremental
  failures persist changed-file and diagnostic evidence instead of committing
  broken work to the shared branch.
- The dispatch watchdog, retry backoff and queue-head reservation are unchanged.

## 7. Verification evidence for this implementation

- `pnpm typecheck`
- focused Jest suites for execution modes, the migration, release gate and the
  existing release overview
- Node tests for the worker baseline gate, allowed branches, release control
  helpers and static assertions on the release workflow and `vercel.json`
- existing executor, finalization, actions and queue-FIFO suites

No release was triggered and no deployment was performed while implementing
this pipeline.
