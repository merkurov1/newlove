/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import fs from 'fs';
import path from 'path';

const migration = fs.readFileSync(
  path.join(
    process.cwd(),
    'migrations',
    '2026-11-29_validate_existing_pierrot_identity_constraints.sql'
  ),
  'utf8'
);

describe('Pierrot identity constraint validation migration', () => {
  it('records the production-only migration version', () => {
    expect(migration).toContain('20261129104454');
    expect(migration).toContain('validate_existing_pierrot_identity_constraints');
  });

  it('validates every identity constraint added as NOT VALID', () => {
    for (const constraint of [
      'pierrot_conversations_identity_type_check',
      'pierrot_conversations_visitor_id_check',
      'pierrot_conversations_identity_source_check',
      'pierrot_conversations_identity_consistency_check',
    ]) {
      expect(migration).toMatch(new RegExp(`VALIDATE\\s+CONSTRAINT\\s+${constraint};`, 'i'));
    }
  });

  it('is non-destructive and does not rewrite identity history', () => {
    expect(migration).not.toMatch(/\b(DELETE|TRUNCATE|DROP)\b/i);
    expect(migration).not.toMatch(/\b(UPDATE|INSERT)\s+public\./i);
    expect(migration).not.toMatch(/ADD\s+CONSTRAINT/i);
  });
});
