#!/usr/bin/env node
/**
 * Read-only reconciliation of repository migrations with the managed
 * supabase_migrations.schema_migrations history.
 *
 * Usage:
 *   DATABASE_URL=postgres://... node scripts/audit-migration-history.mjs
 *   AUDIT_TODAY=2026-11-29 DATABASE_URL=... node scripts/audit-migration-history.mjs
 *   MIGRATION_AUDIT_NO_SSL=1 DATABASE_URL=postgres://localhost/... node ...
 *
 * The script never applies SQL, never writes to the database and never prints
 * secrets. It reports:
 *   - matched, source-only and production-only migration versions;
 *   - future-dated versions, header/version mismatches and apply-order inversions;
 *   - Telegram Stage 1/2 tables, indexes, RLS and client grants;
 *   - the validation state of the Pierrot identity constraints.
 */

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Client } = pg;

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIGRATIONS = path.join(ROOT, 'migrations');

const FILE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})_(.+)\.sql$/;
const HEADER_DATE_PATTERN = /^\s*--\s*Date:\s*(\d{4}-\d{2}-\d{2})\s*$/im;

export const KNOWN_ORDERING_EXCEPTION_VERSIONS = new Set([
  '20261202000000',
  '20261212000000',
  '20261213000000',
  '20261120024031',
]);

export const IDENTITY_CONSTRAINTS = [
  'pierrot_conversations_identity_type_check',
  'pierrot_conversations_visitor_id_check',
  'pierrot_conversations_identity_source_check',
  'pierrot_conversations_identity_consistency_check',
];

export const TELEGRAM_STAGE_1_TABLES = ['telegram_channels'];

export const TELEGRAM_STAGE_2_TABLES = [
  'telegram_editorial_events',
  'telegram_editorial_drafts',
  'telegram_editorial_journal',
  'telegram_editorial_manual_covered',
  'telegram_editorial_settings',
];

export const TELEGRAM_TABLES = [...TELEGRAM_STAGE_1_TABLES, ...TELEGRAM_STAGE_2_TABLES];

/**
 * Minimal webhook idempotency table (see
 * migrations/2026-11-29_pierrot_telegram_update_leases.sql). It is reported
 * separately so a missing lease table is never confused with editorial tables.
 */
export const TELEGRAM_UPDATE_LEASE_TABLES = ['telegram_update_leases'];
export const TELEGRAM_UPDATE_LEASE_INDEXES = ['telegram_update_leases_state_expiry_idx'];

export const TELEGRAM_CONSTRAINTS = [
  'telegram_channels_identity_present',
  'telegram_channels_chat_id_unique',
];

export const TELEGRAM_INDEXES = [
  'telegram_editorial_events_channel_time_idx',
  'telegram_editorial_drafts_channel_status_idx',
  'telegram_editorial_drafts_channel_fingerprint_idx',
  'telegram_editorial_journal_draft_idx',
  'telegram_editorial_journal_channel_time_idx',
];

export function normalize(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/\.sql$/, '')
    .replace(/[^a-z0-9]+/g, '');
}

export function isoDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

export function versionDate(version) {
  const value = String(version || '');
  if (!/^\d{8}/.test(value)) return null;
  return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}`;
}

export function parseRepoMigrations(directory = MIGRATIONS) {
  return readdirSync(directory, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.sql'))
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const match = name.match(FILE_PATTERN);
      const sql = readFileSync(path.join(directory, name), 'utf8');
      const header = sql.match(HEADER_DATE_PATTERN);
      const fileDate = match ? `${match[1]}-${match[2]}-${match[3]}` : null;
      const base = match ? match[4] : name.replace(/\.sql$/, '');

      return {
        file: `migrations/${name}`,
        name,
        date: fileDate,
        versionDate: fileDate ? fileDate.replaceAll('-', '') : null,
        base,
        normalized: normalize(base),
        headerDate: header ? header[1] : null,
      };
    });
}

export function classifyMigrationHistory(repo, production) {
  const matched = [];
  const sourceOnly = [];
  const productionOnly = [];
  const productionUsed = new Set();

  for (const file of repo) {
    const candidates = production.filter((row) => {
      if (normalize(row.name) === file.normalized) return true;

      const productionKey = normalize(`${row.version}_${row.name}`);
      const repoKey = normalize(`${file.date || ''}_${file.base}`);

      return Boolean(file.date) && productionKey.includes(repoKey);
    });

    const hit = candidates.find((row) => !productionUsed.has(row.version));

    if (hit) {
      productionUsed.add(hit.version);
      matched.push({ file, production: hit });
    } else {
      sourceOnly.push(file);
    }
  }

  for (const row of production) {
    if (!productionUsed.has(row.version)) {
      productionOnly.push(row);
    }
  }

  return { matched, sourceOnly, productionOnly };
}

export function findOrderingIssues(matched, production, today) {
  const futureVersions = production
    .filter((row) => {
      const date = versionDate(row.version);
      return date !== null && date > today;
    })
    .map((row) => ({
      version: row.version,
      name: row.name,
      version_date: versionDate(row.version),
      inserted_at: row.inserted_at,
      known_exception: KNOWN_ORDERING_EXCEPTION_VERSIONS.has(row.version),
    }));

  const headerMismatches = [];
  const versionAheadOfInsertion = [];

  for (const entry of matched) {
    const row = entry.production;
    const file = entry.file;
    const vDate = versionDate(row.version);
    const insertedDate = isoDate(row.inserted_at);

    if (file.headerDate && vDate && file.headerDate > vDate) {
      headerMismatches.push({
        version: row.version,
        name: row.name,
        file: file.file,
        version_date: vDate,
        header_date: file.headerDate,
        known_exception: KNOWN_ORDERING_EXCEPTION_VERSIONS.has(row.version),
      });
    }

    if (vDate && insertedDate && vDate > insertedDate) {
      versionAheadOfInsertion.push({
        version: row.version,
        name: row.name,
        file: file.file,
        version_date: vDate,
        inserted_at: row.inserted_at,
      });
    }
  }

  const byInsertedAt = [...production].sort((a, b) =>
    String(a.inserted_at).localeCompare(String(b.inserted_at))
  );
  const applyOrderInversions = [];

  for (let index = 1; index < byInsertedAt.length; index += 1) {
    const previous = byInsertedAt[index - 1];
    const current = byInsertedAt[index];

    if (String(current.version) < String(previous.version)) {
      applyOrderInversions.push({
        previous_version: previous.version,
        previous_name: previous.name,
        previous_inserted_at: previous.inserted_at,
        version: current.version,
        name: current.name,
        inserted_at: current.inserted_at,
        known_exception: KNOWN_ORDERING_EXCEPTION_VERSIONS.has(current.version),
      });
    }
  }

  return {
    futureVersions,
    headerMismatches,
    versionAheadOfInsertion,
    applyOrderInversions,
  };
}

function missingFrom(expected, actual) {
  return expected.filter((value) => !actual.has(value));
}

async function main() {
  const connectionString =
    process.env.DATABASE_URL || process.env.DIRECT_URL || process.env.POSTGRES_URL;

  if (!connectionString) {
    console.error('DATABASE_URL, DIRECT_URL or POSTGRES_URL is required.');
    process.exit(1);
  }

  const today = process.env.AUDIT_TODAY || new Date().toISOString().slice(0, 10);
  const localConnection =
    /(^|@)(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(connectionString) ||
    /host=\/tmp\//.test(connectionString);
  const useSsl =
    process.env.MIGRATION_AUDIT_NO_SSL !== '1' &&
    process.env.PGSSLMODE !== 'disable' &&
    !localConnection;
  const client = new Client({
    connectionString,
    ...(useSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });
  await client.connect();

  try {
    const { rows: production } = await client.query(
      `select version, name, inserted_at
       from supabase_migrations.schema_migrations
       order by version`
    );

    const repo = parseRepoMigrations();
    const classified = classifyMigrationHistory(repo, production);
    const ordering = findOrderingIssues(classified.matched, production, today);

    const { rows: tableRows } = await client.query(
      `select c.relname as table_name, c.relrowsecurity as rls_enabled
       from pg_class c
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')
         and c.relname = any($1::text[])`,
      [[...TELEGRAM_TABLES, ...TELEGRAM_UPDATE_LEASE_TABLES]]
    );

    const { rows: indexRows } = await client.query(
      `select indexname
       from pg_indexes
       where schemaname = 'public' and indexname = any($1::text[])`,
      [[...TELEGRAM_INDEXES, ...TELEGRAM_UPDATE_LEASE_INDEXES]]
    );

    const { rows: constraintRows } = await client.query(
      `select con.conname,
              con.convalidated,
              con.contype,
              cls.relname as table_name
       from pg_constraint con
       join pg_class cls on cls.oid = con.conrelid
       join pg_namespace n on n.oid = cls.relnamespace
       where n.nspname = 'public'
         and con.conname = any($1::text[])
       order by con.conname`,
      [[...IDENTITY_CONSTRAINTS, ...TELEGRAM_CONSTRAINTS]]
    );

    const { rows: grantRows } = await client.query(
      `select grantee, table_name, privilege_type
       from information_schema.role_table_grants
       where table_schema = 'public'
         and table_name = any($1::text[])
         and grantee in ('anon', 'authenticated', 'service_role')
       order by table_name, grantee, privilege_type`,
      [[...TELEGRAM_TABLES, ...TELEGRAM_UPDATE_LEASE_TABLES]]
    );

    const tables = new Map(tableRows.map((row) => [row.table_name, row]));
    const indexes = new Set(indexRows.map((row) => row.indexname));
    const constraints = new Map(constraintRows.map((row) => [row.conname, row]));

    const identityConstraints = IDENTITY_CONSTRAINTS.map((name) => {
      const row = constraints.get(name);
      return {
        name,
        exists: Boolean(row),
        convalidated: row ? row.convalidated : null,
      };
    });

    const telegram = {
      missingTables: missingFrom(TELEGRAM_TABLES, new Set(tables.keys())),
      tables: TELEGRAM_TABLES.map((name) => {
        const row = tables.get(name);
        return { name, exists: Boolean(row), rls_enabled: row ? row.rls_enabled : null };
      }),
      missingIndexes: missingFrom(TELEGRAM_INDEXES, indexes),
      missingConstraints: missingFrom(TELEGRAM_CONSTRAINTS, new Set(constraints.keys())),
      unexpectedClientGrants: grantRows.filter((row) => row.grantee !== 'service_role'),
      serviceRoleGrants: grantRows.filter((row) => row.grantee === 'service_role'),
    };

    const telegramUpdateLease = {
      missingTables: missingFrom(
        TELEGRAM_UPDATE_LEASE_TABLES,
        new Set(tables.keys())
      ),
      tables: TELEGRAM_UPDATE_LEASE_TABLES.map((name) => {
        const row = tables.get(name);
        return { name, exists: Boolean(row), rls_enabled: row ? row.rls_enabled : null };
      }),
      missingIndexes: missingFrom(TELEGRAM_UPDATE_LEASE_INDEXES, indexes),
      unexpectedClientGrants: grantRows.filter(
        (row) =>
          row.grantee !== 'service_role' &&
          TELEGRAM_UPDATE_LEASE_TABLES.includes(row.table_name)
      ),
      serviceRoleGrants: grantRows.filter(
        (row) =>
          row.grantee === 'service_role' &&
          TELEGRAM_UPDATE_LEASE_TABLES.includes(row.table_name)
      ),
    };

    const duplicateProductionNames = production
      .map((row) => normalize(row.name))
      .filter((name, index, all) => all.indexOf(name) !== index);

    const unexpectedOrderingIssues = [
      ...ordering.futureVersions.filter((item) => !item.known_exception),
      ...ordering.headerMismatches.filter((item) => !item.known_exception),
      ...ordering.applyOrderInversions.filter((item) => !item.known_exception),
    ];

    const drift = {
      missingTelegramTables: telegram.missingTables.length > 0,
      missingTelegramIndexes: telegram.missingIndexes.length > 0,
      missingTelegramConstraints: telegram.missingConstraints.length > 0,
      unexpectedTelegramClientGrants: telegram.unexpectedClientGrants.length > 0,
      missingTelegramUpdateLease:
        telegramUpdateLease.missingTables.length > 0 ||
        telegramUpdateLease.missingIndexes.length > 0,
      unexpectedTelegramUpdateLeaseClientGrants:
        telegramUpdateLease.unexpectedClientGrants.length > 0,
      missingIdentityConstraints: identityConstraints.some((item) => !item.exists),
      unvalidatedIdentityConstraints: identityConstraints.some(
        (item) => item.exists && !item.convalidated
      ),
      duplicateProductionNames: duplicateProductionNames.length > 0,
      orderingIssues: unexpectedOrderingIssues.length > 0,
    };

    const report = {
      generatedAt: new Date().toISOString(),
      auditToday: today,
      counts: {
        repoFiles: repo.length,
        productionVersions: production.length,
        matched: classified.matched.length,
        sourceOnly: classified.sourceOnly.length,
        productionOnly: classified.productionOnly.length,
      },
      matched: classified.matched.map(({ file, production: row }) => ({
        file: file.file,
        version: row.version,
        name: row.name,
        versionDate: versionDate(row.version),
        headerDate: file.headerDate,
        inserted_at: row.inserted_at,
      })),
      sourceOnly: classified.sourceOnly.map((file) => file.file),
      productionOnly: classified.productionOnly.map((row) => ({
        version: row.version,
        name: row.name,
        inserted_at: row.inserted_at,
      })),
      ordering,
      unexpectedOrderingIssues,
      identityConstraints,
      telegram,
      telegramUpdateLease,
      drift,
    };

    console.log(JSON.stringify(report, null, 2));

    if (Object.values(drift).some(Boolean)) {
      process.exitCode = 1;
    }
  } finally {
    await client.end();
  }
}

const invokedPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error('Migration history audit failed:', error.message);
    process.exit(1);
  });
}
