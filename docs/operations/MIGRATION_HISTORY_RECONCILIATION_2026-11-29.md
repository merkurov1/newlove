# Supabase migration history reconciliation — 2026-11-29

Read-only reconciliation of `migrations/*.sql` with the managed
`supabase_migrations.schema_migrations` history. No production credentials were
available in this execution environment, so no remote row was changed and no SQL
was applied. The authoritative repeatable check is the read-only script and SQL
audit linked below.

## Scope and safety

- No `DELETE`, `TRUNCATE`, `UPDATE` or `INSERT` was run against migration
  history.
- No applied version was renamed, renumbered or removed.
- No table, constraint, policy, grant or data row was changed.
- No service key, database URL or other credential is recorded here.
- The only executable change is the committed source copy of the already applied
  production-only migration.

```bash
# Read-only. Prints matched, source-only, production-only and ordering results.
DATABASE_URL=postgres://... node scripts/audit-migration-history.mjs

# Same checks for the Supabase SQL editor (all statements are SELECTs).
# sql/audit/migration_history_and_telegram_drift.sql
```

The script reports the documented versions below as `known_exception` and fails
only for a new ordering anomaly, missing Telegram object, unvalidated identity
constraint, unexpected client grant or duplicate production name.

## Production-only migration committed to source

The production history contains:

| Version          | Name                                             | Repository source                                                          |
| ---------------- | ------------------------------------------------ | -------------------------------------------------------------------------- |
| `20261129104454` | `validate_existing_pierrot_identity_constraints` | `migrations/2026-11-29_validate_existing_pierrot_identity_constraints.sql` |

The SQL was applied after `migrations/2026-11-12_pierrot_identity_attribution.sql`.
That earlier migration deliberately created four checks with `NOT VALID`; the
production-only migration validates them without rewriting data:

- `pierrot_conversations_identity_type_check`
- `pierrot_conversations_visitor_id_check`
- `pierrot_conversations_identity_source_check`
- `pierrot_conversations_identity_consistency_check`

The repository file is the historical source record. It must not be inserted as
a second version or re-run automatically. Re-running it is only a validation
scan of the same predicates; it does not create or replace the constraints.

## Future-dated versions: decision

The following versions are already recorded in production but their numeric
prefixes are later than the production audit date (2026-11-29):

| Version          | Production name            | Repository source                                    |
| ---------------- | -------------------------- | ---------------------------------------------------- |
| `20261202000000` | `public_presence_bluesky`  | `migrations/2026-12-02_public_presence_bluesky.sql`  |
| `20261212000000` | `pierrot_actions_executor` | `migrations/2026-12-12_pierrot_actions_executor.sql` |
| `20261213000000` | `pierrot_actions_routing`  | `migrations/2026-12-13_pierrot_actions_routing.sql`  |

Renaming the repository files alone would not normalize anything: the remote
version is a separate primary key. Normalizing the remote versions would rewrite
applied history, and there is no Supabase project/config directory in this
repository that could be changed in the same coordinated deployment. The
repository also cannot prove that no external consumer or dashboard depends on
those version strings. Therefore the version IDs and source filenames are
**preserved**. New work must move forward above the current maximum, never
backwards into the already allocated range.

This is not a licence to keep creating arbitrary future dates. The exact rule is
in `migrations/README.md`: allocate the next version strictly above
`max(schema_migrations.version)`, use that same value as the filename date
prefix, and treat the filename date as a logical sequence marker rather than a
wall-clock claim. The three versions above now form part of that floor.

## Backdated version 20261120024031

Version `20261120024031` sorts before the future-dated versions above, but its
source SQL header says `2026-12-14`. The production row name is not part of the
repository, so the exact source cannot be proven from the checkout alone. The
files whose SQL header is exactly `2026-12-14` are:

| Repository file                                               | Introduced in repository | Dependency note                                                                                                        |
| ------------------------------------------------------------- | ------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `migrations/2026-12-14_pierrot_actions_dispatch_recovery.sql` | 2026-11-19               | Depends on `assigned_executor` / `actions_dispatch_requested_at` from routing and on the executor claim function.      |
| `migrations/2026-12-14_pierrot_personal_assistant.sql`        | 2026-11-19               | Isolated additive tables; no dependency on the Actions migrations.                                                     |
| `migrations/2026-12-14_youtube_management.sql`                | 2026-11-22               | Added after the `20261120024031` timestamp, so it is the least likely match unless the version was manually backdated. |

The mismatch is a documentation/ordering mismatch, not evidence that the applied
SQL should be deleted. The production row remains immutable. If the row is the
Actions dispatch recovery file, a naive local replay by numeric version would
try to run it before the executor/routing migrations it depends on. For replay of
already applied history, use the production `inserted_at` apply order, not
numeric version order, and verify with the audit script. For new migrations, use
the forward-only rule above so the ambiguity is never extended.

If the owner supplies the production row name, record it in this table without
changing the version.

## Telegram Stage 1/2 drift inventory

The checks below are read-only. A missing object is reported as drift; it is not
created by this task.

### Stage 1

Expected table: `public.telegram_channels`.

Expected checks and indexes:

- constraint `telegram_channels_identity_present`
- constraint `telegram_channels_chat_id_unique`
- RLS enabled and no `anon` / `authenticated` table privileges
- `service_role` access retained
- only the proven `main` row is seeded; UNFRAMED and Heart & Angel numeric ids
  remain unresolved until an owner read-only check proves them

Source: `migrations/2026-11-28_telegram_channel_registry.sql`.

### Stage 2

Expected tables:

- `public.telegram_editorial_events`
- `public.telegram_editorial_drafts`
- `public.telegram_editorial_journal`
- `public.telegram_editorial_manual_covered`
- `public.telegram_editorial_settings`

Expected indexes include
`telegram_editorial_events_channel_time_idx`,
`telegram_editorial_drafts_channel_status_idx`,
`telegram_editorial_drafts_channel_fingerprint_idx`,
`telegram_editorial_journal_draft_idx` and
`telegram_editorial_journal_channel_time_idx`.

All five tables must have RLS enabled, no `anon` / `authenticated` policies, and
no table grants to `anon` or `authenticated`. `service_role` retains access; the
journal is limited to `select, insert`.

Source: `migrations/2026-11-28_telegram_editorial_stage2.sql`.

### Pierrot identity validation

The four `pierrot_conversations` identity constraints listed above must exist and
`pg_constraint.convalidated` must be true after version `20261129104454`. The
audit script prints each constraint's validation state; it does not add or
validate anything.

## Result

| Item                           | Result                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------- |
| Production-only SQL committed  | satisfied: `migrations/2026-11-29_validate_existing_pierrot_identity_constraints.sql` |
| Applied history rewritten      | no                                                                                    |
| Future-dated versions          | preserved; ordering rule documented                                                   |
| Backdated `20261120024031`     | preserved; source candidates recorded                                                 |
| Telegram Stage 1/2 schema      | read-only checks added; live state not verified without credentials                   |
| Validated identity constraints | read-only check added; live state not verified without credentials                    |

The remaining verification blocker is the absence of a production `DATABASE_URL`
or Supabase CLI link in this environment. Run the audit script from an authorized
owner session and attach its JSON output to the release ticket before declaring
the live schema drift-free.
