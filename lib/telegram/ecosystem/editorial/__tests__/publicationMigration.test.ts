/** @jest-environment node */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const MIGRATION = join(process.cwd(), 'migrations/2026-11-30_telegram_editorial_publication.sql');
const ROLLBACK = join(
  process.cwd(),
  'migrations/rollback/2026-11-30_telegram_editorial_publication.rollback.sql'
);

describe('editorial publication migration', () => {
  const sql = readFileSync(MIGRATION, 'utf8');
  const lower = sql.toLowerCase();

  it('is additive and does not alter delivery tables', () => {
    expect(lower).toContain('create table if not exists public.telegram_editorial_publications');
    expect(lower).toContain('alter table public.telegram_editorial_drafts');
    expect(lower).not.toMatch(
      /alter table public\.(items|distributions|temple_|vigil_|telegram_channels)/
    );
    expect(lower).not.toMatch(/drop table/);
  });

  it('requires a positive Telegram message id before a row can be sent', () => {
    expect(lower).toContain('telegram_editorial_publications_sent_requires_message');
    expect(lower).toMatch(/telegram_message_id\s+is\s+not\s+null/);
    expect(lower).toMatch(/telegram_message_id\s*>\s*0/);
    expect(lower).toMatch(/sent_at\s+is\s+not\s+null/);
    expect(lower).toContain('draft_id uuid primary key');
  });

  it('is RLS-enabled and service-role only', () => {
    expect(lower).toContain(
      'alter table public.telegram_editorial_publications enable row level security'
    );
    expect(lower).toContain(
      'revoke all on table public.telegram_editorial_publications from public, anon, authenticated'
    );
    expect(lower).toContain(
      'grant all on table public.telegram_editorial_publications to service_role'
    );
    expect(lower).not.toMatch(/grant[^;]*to\s+(anon|authenticated)/);
    expect(lower).not.toContain('security definer');
  });

  it('stores only hashes, targets and ids, never token values', () => {
    expect(lower).toContain('preview_hash');
    expect(lower).toContain('preview_parts');
    expect(lower).toContain('content_hash');
    expect(sql).not.toMatch(/bot\d{6,}:[A-Za-z0-9_-]{20,}/);
    expect(lower).not.toContain('bot_token');
  });

  it('has a paired rollback that drops only Stage 3 objects', () => {
    expect(existsSync(ROLLBACK)).toBe(true);

    const rollback = readFileSync(ROLLBACK, 'utf8').toLowerCase();

    expect(rollback).toContain('drop table if exists public.telegram_editorial_publications');
    expect(rollback).toContain('drop column if exists preview_hash');
    expect(rollback).not.toMatch(/telegram_channels|public\.items|public\.temple_/);
  });
});
