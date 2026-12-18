/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';
import { BAR_COPY, BAR_LANGUAGES, translateBar, translateBarError } from '../i18n';

describe('Pierrot bar interface languages', () => {
  it('ships four complete locales with identical keys', () => {
    expect(BAR_LANGUAGES).toEqual(['ru', 'en', 'de', 'fr']);
    const baseKeys = Object.keys(BAR_COPY.ru).sort();
    for (const language of BAR_LANGUAGES) {
      expect(Object.keys(BAR_COPY[language]).sort()).toEqual(baseKeys);
      for (const [key, value] of Object.entries(BAR_COPY[language])) {
        expect(value.trim().length).toBeGreaterThan(0);
        expect(key.length).toBeGreaterThan(0);
      }
    }
  });

  it('interpolates variables and translates API error codes', () => {
    expect(translateBar('en', 'occupiedCount', { occupied: 4 })).toBe('In the bar 4 / 15');
    expect(translateBar('de', 'seatLabel', { seat: 7 })).toBe('Platz 7');
    expect(translateBar('fr', 'reporterArrow', { reporter: 'Ivan', target: 'Olga' })).toBe(
      'Ivan → Olga'
    );
    expect(translateBarError('ru', 'bar_unavailable')).toContain('Бар');
    expect(translateBarError('en', 'seat_taken')).toBe('That seat is already taken.');
    expect(translateBarError('fr', null, 500)).toBe('Erreur 500');
  });
});

describe('Pierrot bar migration contract', () => {
  const migrationPath = path.join(process.cwd(), 'migrations/2026-12-26_pierrot_bar_hardening.sql');
  const sql = fs.readFileSync(migrationPath, 'utf8');

  it('is aligned with the production uuid schema and stays service-role only', () => {
    expect(sql).toContain('Version: 20261226000001');
    for (const table of [
      'bar_seats',
      'bar_messages',
      'bar_pokes',
      'bar_reports',
      'bar_bans',
      'bar_piero_state',
    ]) {
      expect(sql).toContain(`create table if not exists public.${table}`);
    }
    expect(sql).toContain('enable row level security');
    expect(sql).toContain('generate_series(1, 15)');
    expect(sql).toContain('user_id uuid unique');
    expect(sql).toContain(
      'revoke all on public.bar_seats, public.bar_messages, public.bar_reports'
    );
  });

  it('adds report resolution/snapshot fields and AI operational columns', () => {
    expect(sql).toContain('add column if not exists message_body text');
    expect(sql).toContain('add column if not exists resolved_at timestamptz');
    expect(sql).toContain('add column if not exists resolved_by uuid');
    expect(sql).toContain('add column if not exists last_error_at timestamptz');
    expect(sql).toContain('add column if not exists last_error_code text');
  });

  it('keeps seat allocation atomic and adds the stale heartbeat guard', () => {
    expect(sql).toContain('create or replace function public.bar_claim_seat');
    expect(sql).toContain('p_user uuid');
    expect(sql).toContain('security definer');
    expect(sql).toContain("pg_advisory_xact_lock(hashtext('pierrot_bar_hall'))");
    expect(sql).toContain("'first_guest'");
    expect(sql).toContain('create or replace function public.bar_touch_seat');
    expect(sql).toContain('A late heartbeat must not resurrect a seat that already expired.');
    expect(sql).toContain('create or replace function public.bar_cleanup');
  });

  it('backstops message and poke rate limits in the database', () => {
    expect(sql).toContain('bar_messages_enforce_limits');
    expect(sql).toContain('bar_pokes_enforce_limits');
    expect(sql).toContain("raise exception 'rate_limited'");
    expect(sql).toContain('pg_advisory_xact_lock');
  });

  it('keeps empty-hall deletes compatible with safe-update guards', () => {
    const fixSql = fs.readFileSync(
      path.join(process.cwd(), 'migrations/2026-12-26_pierrot_bar_safe_delete_fix.sql'),
      'utf8'
    );
    expect(fixSql).toContain('Version: 20261226000002');
    expect(fixSql).toContain('delete from public.bar_messages\n     where id is not null;');
    expect(fixSql).toContain('delete from public.bar_pokes\n     where id is not null;');
    expect(fixSql).not.toMatch(/delete from public\.bar_(messages|pokes)\s*;/i);
  });
});
