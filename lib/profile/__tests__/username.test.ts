/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  isReservedUsername,
  normalizeSiteUsername,
} from '../username';

describe('site username namespace', () => {
  it('reserves the tg- prefix for Telegram browser profiles', () => {
    expect(isReservedUsername('tg-100200300')).toBe(true);
    expect(isReservedUsername('TG-Anna')).toBe(true);
    expect(isReservedUsername('  tg-1  ')).toBe(true);
  });

  it('keeps ordinary usernames available', () => {
    expect(isReservedUsername('anna')).toBe(false);
    expect(isReservedUsername('anna.tg-1')).toBe(false);
    expect(isReservedUsername('telegram')).toBe(false);
  });

  it('normalizes site usernames to lowercase', () => {
    expect(normalizeSiteUsername('  Anna ')).toBe('anna');
    expect(normalizeSiteUsername(null)).toBe('');
  });
});
