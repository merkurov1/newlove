/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const MIGRATIONS_DIR = path.join(process.cwd(), 'migrations');
const MIGRATION_FILE = '2026-12-19_facebook_page_connection.sql';

const migration = fs.readFileSync(path.join(MIGRATIONS_DIR, MIGRATION_FILE), 'utf8');

const baseMigration = fs.readFileSync(
  path.join(MIGRATIONS_DIR, '2026-11-30_website_analytics.sql'),
  'utf8'
);

function readMigrations(): string[] {
  return fs
    .readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql'))
    .sort();
}

function providerCheckOf(sql: string): string[] | null {
  const match = sql.match(
    /ADD CONSTRAINT analytics_connections_provider_check[\s\S]*?CHECK\s*\(([\s\S]*?)\)\s*;/i
  );

  if (!match) return null;

  return [...match[1].matchAll(/'([^']+)'/g)].map((entry) => entry[1]);
}

function providerCheckMigrations(): Array<{ name: string; providers: string[] }> {
  return readMigrations()
    .map((name) => {
      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, name), 'utf8');
      const providers = providerCheckOf(sql);
      return providers ? { name, providers } : null;
    })
    .filter((entry): entry is { name: string; providers: string[] } => Boolean(entry));
}

describe('Facebook Page connection migration', () => {
  it('is ordered after every existing migration that changes the provider list', () => {
    const others = providerCheckMigrations().filter((entry) => entry.name !== MIGRATION_FILE);

    expect(others.length).toBeGreaterThan(0);
    expect([...others.map((entry) => entry.name), MIGRATION_FILE].sort().at(-1)).toBe(
      MIGRATION_FILE
    );

    // Main already allocated 2026-12-19 to the bar TV/board migration. Only
    // migrations changing the analytics provider list share this ordering
    // constraint; an unrelated bar migration may live on the same date.
    const sameDateProviderMigrations = providerCheckMigrations()
      .filter((entry) => entry.name !== MIGRATION_FILE && entry.name.startsWith('2026-12-19_'))
      .map((entry) => entry.name);
    expect(sameDateProviderMigrations).toEqual([]);
  });

  it('preserves every prior provider, including youtube, and adds facebook', () => {
    const previousProviders = new Set(
      providerCheckMigrations()
        .filter((entry) => entry.name !== MIGRATION_FILE)
        .flatMap((entry) => entry.providers)
    );

    expect(previousProviders).toContain('youtube');

    const facebookProviders = providerCheckOf(migration);
    expect(facebookProviders).not.toBeNull();

    for (const provider of previousProviders) {
      expect(facebookProviders).toContain(provider);
    }

    expect(facebookProviders).toContain('facebook');
  });

  it('keeps the existing YouTube provenance documentation', () => {
    expect(migration).toContain('shared YouTube channel id');
    expect(migration).toContain('channel_title');
    expect(migration).toContain('uploads_playlist_id');
  });

  it('does not create a parallel table or drop the existing UNIQUE(provider)', () => {
    expect(migration).not.toMatch(/create table/i);
    expect(migration).not.toMatch(/drop\s+constraint[^;]*unique/i);
    expect(baseMigration).toMatch(/unique\s*\(provider\)/i);
  });

  it('keeps the existing token encryption and RLS/service-role model', () => {
    expect(migration).not.toMatch(/token_ciphertext\s*=/i);
    expect(migration).not.toMatch(
      /\b(grant|revoke)\s+(all|select|insert|update|delete|execute)\b/i
    );
    expect(migration).toContain('token_ciphertext');
    expect(migration).toContain('RLS');
  });

  it('keeps a single Facebook OAuth implementation under /api/admin/analytics', () => {
    const adminRoute = path.join(process.cwd(), 'app', 'api', 'admin', 'analytics', 'facebook');
    const legacyRoute = path.join(process.cwd(), 'app', 'api', 'meta', 'facebook');

    expect(fs.existsSync(adminRoute)).toBe(true);
    expect(fs.existsSync(legacyRoute)).toBe(false);

    for (const route of ['authorize', 'callback', 'select', 'status', 'disconnect']) {
      expect(fs.existsSync(path.join(adminRoute, route, 'route.ts'))).toBe(true);
    }
  });
});
