/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';

const MIGRATION_FILE = 'migrations/2026-12-24_heart_profile_server_model.sql';
const MIGRATION = fs.readFileSync(path.join(process.cwd(), MIGRATION_FILE), 'utf8');
const LOWER = MIGRATION.toLowerCase();
/** SQL prose/comment strings may name forbidden fields while explaining absence. */
const CODE = MIGRATION.replace(/--.*$/gm, '')
  .replace(/'(?:''|[^'])*'/g, "''")
  .toLowerCase();

describe('heart profile additive migration', () => {
  it('is a single additive, idempotent migration above the production floor', () => {
    expect(MIGRATION).toContain('begin;');
    expect(MIGRATION).toContain('commit;');
    expect(MIGRATION).toContain('Version: 20261224000001');
    expect('20261224000001' > '20261223000000').toBe(true);
    expect(LOWER).toContain('create table if not exists public.hearts');
    expect(LOWER).toContain('create table if not exists public.heart_fragments');
    expect(LOWER).toContain('create table if not exists public.heart_fragment_slots');
    expect(LOWER).toContain('create or replace function public.award_heart_fragments');
    expect(LOWER).not.toMatch(/\bdrop table\b/);
    expect(LOWER).not.toMatch(/\btruncate\b/);
    expect(LOWER).not.toMatch(/\bdelete\s+from\b/);
    expect(LOWER).not.toMatch(
      /\balter table public\.(users|profiles|casts|temple_log|vigil_hearts|temple_users)\b/
    );
  });

  it('keeps the fragment journal idempotent by unique source_event_id', () => {
    expect(LOWER).toContain('source_event_id text not null');
    expect(LOWER).toContain(
      'constraint heart_fragments_source_event_unique\n    unique (source_event_id)'
    );
    expect(LOWER).toContain('on conflict (source_event_id) do nothing');
  });

  it('does backfill nothing from anonymous activity, temple_log or casts', () => {
    expect(LOWER).not.toMatch(
      /insert\s+into\s+public\.heart_fragments[\s\S]{0,500}\bfrom\s+public\.(temple_log|casts|vigil_spark_claims)\b/
    );
    expect(LOWER).not.toMatch(/\bfrom\s+public\.casts\b/);
    expect(LOWER).not.toMatch(/\bfrom\s+public\.temple_log\b/);
    expect(CODE).not.toMatch(/\breason\s*,\s*'anonymous'[^)]*from\b/);
  });

  it('stores no Cast answers, analysis, scores or archetype', () => {
    for (const forbidden of [
      'answers',
      'executive_summary',
      'structural_weaknesses',
      'core_assets',
      'strategic_directive',
      'archetype',
      'agency_index',
      'capturetoken',
      'capture_token',
    ]) {
      expect(CODE).not.toContain(forbidden);
    }
  });

  it('enables RLS and removes raw table access from anon/authenticated', () => {
    for (const table of ['hearts', 'heart_fragments', 'heart_fragment_slots']) {
      expect(LOWER).toContain(`alter table public.${table} enable row level security`);
      expect(LOWER).toContain(
        `revoke all on table public.${table} from public, anon, authenticated`
      );
      expect(LOWER).toContain(`grant all on table public.${table} to service_role`);
    }

    expect(LOWER).toContain(
      'grant select on public.heart_public_summaries to anon, authenticated, service_role'
    );
    expect(LOWER).not.toMatch(
      /grant[^;]*(?:insert|update|delete|all)[^;]*on (?:table )?public\.hearts?[^;]*to (?:anon|authenticated)/
    );
  });

  it('public summary exposes only safe aggregate columns', () => {
    const start = LOWER.indexOf('create or replace view public.heart_public_summaries');
    const end = LOWER.indexOf('comment on view public.heart_public_summaries');
    const view = LOWER.slice(start, end);

    expect(start).toBeGreaterThanOrEqual(0);
    expect(view).toContain('username');
    expect(view).toContain('fragments');
    expect(view).toContain('total');
    expect(view).toContain('state');
    const selected = view.slice(view.indexOf('select'), view.indexOf('from public.hearts'));

    for (const forbidden of [
      'owner_id',
      'owner_type',
      'seed',
      'source_event_id',
      'supabase_user_id',
      'answers',
      'archetype',
    ]) {
      expect(selected).not.toContain(forbidden);
    }
  });

  it('implements the transaction lock, daily fragment budget, Cast cooldown and cap', () => {
    const start = LOWER.indexOf('create or replace function public.award_heart_fragments');
    const end = LOWER.indexOf('comment on function public.award_heart_fragments');
    const fn = LOWER.slice(start, end);

    expect(fn).toContain('for update');
    expect(fn).toContain("interval '24 hours'");
    expect(fn).toContain('greatest(0, 3 - v_daily)');
    expect(fn).toContain("interval '7 days'");
    expect(fn).toContain('greatest(0, 100 - v_heart.fragments_count)');
    expect(fn).toContain("case when v_source = 'cast' then 2 else 1 end");
    expect(fn).toContain('v_completed_at :=');
    expect(fn).toContain('fragments_count = v_new_total');
    expect(fn).toContain('jsonb_typeof(v_neighbors)');
    expect(fn).toContain('v_existing_cast || v_selected');
    expect(fn).toContain("set search_path = ''");
  });

  it('exposes the award RPC only to service_role', () => {
    expect(LOWER).toContain('revoke all on function public.award_heart_fragments(');
    expect(LOWER).toContain('from public, anon, authenticated');
    expect(LOWER).toContain('grant execute on function public.award_heart_fragments(');
    expect(LOWER).toContain('to service_role');
  });

  it('adapts the proposed Telegram/profile names to existing tables', () => {
    expect(LOWER).toContain("to_regclass('public.temple_users')");
    expect(LOWER).toContain('telegram_id::text');
    expect(LOWER).toContain('create view public.telegram_profiles');
    expect(LOWER).toContain("to_regclass('public.users')");
    expect(LOWER).toContain("upper(coalesce(role, ''))");
    expect(LOWER).toContain('create view public.profile_sections');
    expect(LOWER).toContain('existing objects are left untouched');
    expect(LOWER).toContain('service-role only');
  });

  it('contains no production apply action or anonymous event path', () => {
    expect(LOWER).not.toContain('supabase_migrations.schema_migrations');
    expect(CODE).not.toMatch(/insert\s+into\s+public\.heart_fragments\s*\([^)]*\)\s*select\b/);
    expect(LOWER).not.toMatch(/anonymous\s*=>/);
  });
});
