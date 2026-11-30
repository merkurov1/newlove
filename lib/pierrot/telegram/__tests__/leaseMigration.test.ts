/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';

const leaseSql = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-11-29_pierrot_telegram_update_leases.sql'),
  'utf8'
);

const routeSource = fs.readFileSync(
  path.join(process.cwd(), 'app', 'api', 'pierrot', 'route.ts'),
  'utf8'
);

describe('minimal Telegram lease migration', () => {
  it('creates only the update lease table', () => {
    expect(leaseSql).toContain('create table if not exists public.telegram_update_leases');
    expect(leaseSql).toContain('update_id text primary key');
    expect(leaseSql).toContain("state in ('processing', 'completed', 'failed')");
    expect(leaseSql).not.toContain('pierrot_tg_profiles');
    expect(leaseSql).not.toContain('pierrot_tg_messages');
    expect(leaseSql).not.toContain('pierrot_tg_memories');
  });

  it('is additive and review-only', () => {
    expect(leaseSql.trim().startsWith('--')).toBe(true);
    expect(leaseSql).toContain('begin;');
    expect(leaseSql).toContain('commit;');
    // A commented rollback note is allowed; executable DDL is not.
    expect(leaseSql).not.toMatch(/^\s*drop\s+table/im);
    expect(leaseSql).not.toMatch(/^\s*drop\s+column/im);
  });

  it('enables RLS and grants access only to the service role', () => {
    expect(leaseSql).toContain(
      'alter table public.telegram_update_leases enable row level security'
    );
    expect(leaseSql).toContain(
      'revoke all on table public.telegram_update_leases from public, anon, authenticated'
    );
    expect(leaseSql).toContain(
      'grant all on table public.telegram_update_leases to service_role'
    );
    expect(leaseSql).toContain("notify pgrst, 'reload schema'");
    expect(leaseSql.toLowerCase()).not.toContain('create policy');

    // A later, broader multiuser migration exists, but it is explicitly a
    // manual-review feature and is not required for webhook idempotency.
    const multiuser = fs.readFileSync(
      path.join(process.cwd(), 'migrations', '2026-12-17_pierrot_telegram_multiuser.sql'),
      'utf8'
    );
    expect(multiuser).toContain('STATUS: prepared for manual review');
  });
});

describe('webhook route regression guards', () => {
  it('does not use grammY webhookCallback with its 10 second timeout', () => {
    expect(routeSource).not.toContain('webhookCallback(');
    expect(routeSource).toContain('bot.handleUpdate');
  });

  it('runs every update through the exactly-once boundary', () => {
    expect(routeSource).toContain('processTelegramUpdate(');
    expect(routeSource).toContain('isTelegramOwnerRequestVerified(');
    expect(routeSource).toContain('isOwnerTelegramUser(');
  });
});
