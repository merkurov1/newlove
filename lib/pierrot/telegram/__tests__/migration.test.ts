/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';

const sql = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-12-17_pierrot_telegram_multiuser.sql'),
  'utf8'
);

const leaseSql = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-12-20_pierrot_telegram_update_leases.sql'),
  'utf8'
);

describe('multi-user Telegram migration', () => {
  it('creates profile-scoped tables and the update lease table', () => {
    for (const table of [
      'pierrot_tg_profiles',
      'pierrot_tg_messages',
      'pierrot_tg_memories',
      'telegram_update_leases',
    ]) {
      expect(sql).toContain(`create table if not exists public.${table}`);
    }
  });

  it('keys profiles by Telegram user id and context scope', () => {
    expect(sql).toContain('unique (telegram_user_id, scope_key)');
    expect(sql).toContain('check (telegram_user_id > 0)');
    expect(sql).toContain('memory_enabled boolean not null default true');
    expect(sql).toContain('history_enabled boolean not null default true');
  });

  it('enables RLS and grants access only to the service role', () => {
    for (const table of [
      'pierrot_tg_profiles',
      'pierrot_tg_messages',
      'pierrot_tg_memories',
      'telegram_update_leases',
    ]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toContain(`revoke all on table public.${table} from public, anon, authenticated`);
      expect(sql).toContain(`grant all on table public.${table} to service_role`);
    }
  });

  it('keeps an additive, review-only transaction', () => {
    expect(sql.trim().startsWith('--')).toBe(true);
    expect(sql).toContain('begin;');
    expect(sql).toContain('commit;');
    expect(sql.toLowerCase()).not.toContain('drop table');
    expect(sql.toLowerCase()).not.toContain('drop column');
  });
});

describe('focused Telegram update lease migration', () => {
  it('creates only the lease table the lifecycle code queries', () => {
    expect(leaseSql).toContain('create table if not exists public.telegram_update_leases');
    expect(leaseSql).not.toContain('pierrot_tg_profiles');
    expect(leaseSql).not.toContain('pierrot_tg_messages');
    expect(leaseSql).not.toContain('pierrot_tg_memories');
    for (const column of [
      'update_id text primary key',
      'state text not null',
      'attempts integer not null',
      'lease_owner text',
      'lease_expires_at timestamptz',
      'error_code text',
      'completed_at timestamptz',
      'updated_at timestamptz',
    ]) {
      expect(leaseSql).toContain(column);
    }
  });

  it('locks the table down to the service role and stays additive', () => {
    expect(leaseSql).toContain(
      'alter table public.telegram_update_leases enable row level security'
    );
    expect(leaseSql).toContain(
      'revoke all on table public.telegram_update_leases from public, anon, authenticated'
    );
    expect(leaseSql).toContain(
      'grant all on table public.telegram_update_leases to service_role'
    );
    expect(leaseSql.trim().startsWith('--')).toBe(true);
    expect(leaseSql).toContain('begin;');
    expect(leaseSql).toContain('commit;');
    expect(leaseSql.toLowerCase()).not.toContain('drop table');
    expect(leaseSql.toLowerCase()).not.toContain('drop column');
  });
});
