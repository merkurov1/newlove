# Migration naming and ordering

`supabase_migrations.schema_migrations.version` is the authoritative ordering
key for an applied migration. A repository filename is a human-readable source
label; it is not a request to rewrite production history.

## Immutable history

- Never update, delete or renumber an existing `schema_migrations` row.
- Never rename or delete a repository migration that has already been applied
  just to make its filename match a production version. Renaming the file does
  not change the production row and makes the source/history match worse.
- Keep the executed SQL for a production-only migration in `migrations/` with a
  header that records its production version, as with
  `2026-11-29_validate_existing_pierrot_identity_constraints.sql` and version
  `20261129104454`.

## Exact rule for the next migration version

1. Read the current production maximum before allocating a version:
   `select max(version) from supabase_migrations.schema_migrations;`.
2. Allocate a new 14-digit UTC version that is **strictly greater** than that
   maximum and strictly greater than every version already allocated in the
   repository.
3. Use the same 14-digit value as the filename's date prefix:
   `YYYY-MM-DD_<descriptive_snake_case>.sql`.
4. If the wall clock is behind the current maximum (legacy future-dated
   versions already exist), keep increasing above the maximum. The date prefix
   is the migration's logical version date, not a claim about the wall clock.
   Do not backdate a new file below the maximum.
5. If two migrations share a date, keep them distinct and ordered with the
   time component or a monotonically increasing suffix. Never reuse a version.
6. Treat the `-- Date:` header as documentation only. Never derive an applied
   version from that header after the migration has been recorded.

## Legacy ordering exceptions

Production versions `20261202000000`, `20261212000000` and `20261213000000`
are already applied even though their version dates are ahead of the date on
which this rule was introduced. They remain immutable and define the current
floor for new versions. Version `20261120024031` is a backdated production row
whose source file header is dated later; do not renumber it. For a local replay
of existing history, use the production `inserted_at` apply order rather than
numeric version order when an exception is present. See
`docs/operations/MIGRATION_HISTORY_RECONCILIATION_2026-11-29.md` for the audit
and the full exception table.

## Verification

The read-only audit is:

```bash
DATABASE_URL=postgres://... node scripts/audit-migration-history.mjs
```

It never applies SQL, never writes to the database and never prints secrets. The
documented legacy exceptions are reported as `known_exception`; a new anomaly
still fails the audit. The same checks are available for the Supabase SQL editor
in `sql/audit/migration_history_and_telegram_drift.sql`.
