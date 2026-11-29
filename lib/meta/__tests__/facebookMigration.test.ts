/** @jest-environment node */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from '@jest/globals';

const migration = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-12-18_facebook_page_connection.sql'),
  'utf8'
);

const baseMigration = fs.readFileSync(
  path.join(process.cwd(), 'migrations', '2026-11-30_website_analytics.sql'),
  'utf8'
);

describe('Facebook Page connection migration', () => {
  it('extends the existing provider constraint with facebook', () => {
    expect(migration).toContain('analytics_connections_provider_check');
    expect(migration).toMatch(/provider IN \(/);
    expect(migration).toMatch(/'google_analytics'/);
    expect(migration).toMatch(/'search_console'/);
    expect(migration).toMatch(/'umami'/);
    expect(migration).toMatch(/'bluesky'/);
    expect(migration).toMatch(/'youtube'/);
    expect(migration).toMatch(/'facebook'/);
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
});
