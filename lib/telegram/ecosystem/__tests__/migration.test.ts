/** @jest-environment node */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATION = join(process.cwd(), 'migrations/2026-11-28_telegram_channel_registry.sql');
const ROLLBACK = join(
  process.cwd(),
  'migrations/rollback/2026-11-28_telegram_channel_registry.rollback.sql'
);

describe('channel registry migration', () => {
  it('is additive, RLS-enabled and service-role only', () => {
    const sql = readFileSync(MIGRATION, 'utf8').toLowerCase();

    expect(sql).toContain('create table if not exists public.telegram_channels');
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('revoke all on table public.telegram_channels');
    expect(sql).toContain('grant all on table public.telegram_channels to service_role');
    expect(sql).not.toContain('alter table public.items');
    expect(sql).not.toContain('alter table public.distributions');
    expect(sql).not.toContain('alter table public.temple_');
    expect(sql).not.toContain('alter table public.vigil_');
    expect(sql).not.toContain('drop table');
  });

  it('does not seed unproven numeric ids or token values', () => {
    const sql = readFileSync(MIGRATION, 'utf8');

    expect(sql).not.toMatch(/bot\d{6,}:/);
    expect(sql).toContain("('main', null, 'merkurov_am'");
    expect(sql).not.toContain("('unframed'");
    expect(sql).not.toContain("('heart_and_angel'");
  });

  it('has a matching rollback file', () => {
    expect(existsSync(ROLLBACK)).toBe(true);

    const rollback = readFileSync(ROLLBACK, 'utf8').toLowerCase();

    expect(rollback).toContain('drop table if exists public.telegram_channels');
  });
});
