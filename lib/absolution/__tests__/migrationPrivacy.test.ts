/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';

const migration = fs.readFileSync(
  path.join(
    process.cwd(),
    'migrations/2026-12-24_absolution_private_records.sql'
  ),
  'utf8'
);

describe('Absolution private records migration', () => {
  it('creates a service-role-only table with RLS enabled', () => {
    expect(migration).toContain(
      'create table if not exists public.temple_absolution_records'
    );
    expect(migration).toContain(
      'alter table public.temple_absolution_records enable row level security'
    );
    expect(migration).toContain(
      'revoke all on table public.temple_absolution_records\n  from public, anon, authenticated'
    );
    expect(migration).toContain(
      'grant select, insert on table public.temple_absolution_records\n  to service_role'
    );
    expect(migration).not.toMatch(
      /grant [^;]*on table public\.temple_absolution_records[^;]*to (anon|authenticated)/i
    );
  });

  it('enforces per-identity idempotency and an allowlisted burden key', () => {
    expect(migration).toContain(
      'unique (identity_key, completion_key)'
    );
    expect(migration).toContain('burden_key in (');
    expect(migration).toContain("'doomscroll'");
    expect(migration).toContain("'lust'");
    expect(migration).toContain('identity_source in (\'telegram\', \'supabase\')');
  });

  it('adds only a nullable idempotency key to the public log', () => {
    expect(migration).toContain(
      'add column if not exists signal_key text'
    );
    expect(migration).toContain(
      'where signal_key is not null'
    );
    expect(migration).not.toMatch(/update public\.temple_log/i);
    expect(migration).not.toMatch(/delete from public\.temple_log/i);
  });
});
