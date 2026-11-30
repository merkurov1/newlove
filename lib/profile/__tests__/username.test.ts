/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  PROFILE_USERNAME_MAX_LENGTH,
  emailLocalPart,
  isReservedUsername,
  normalizeProfileUsername,
  normalizeSiteUsername,
  profileUsernameCandidate,
} from '../username';

const USERNAME_RULES = /^[a-z0-9_.]+$/;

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

describe('automatic profile username generation', () => {
  it('normalizes an email local part with the existing username rules', () => {
    const localPart = emailLocalPart('Pilgrim.Love+Art@Example.com');

    expect(localPart).toBe('Pilgrim.Love+Art');
    expect(normalizeProfileUsername(localPart)).toBe('pilgrim.love_art');
    expect(isReservedUsername(normalizeProfileUsername(localPart))).toBe(false);
  });

  it('derives deterministic collision suffixes from the stable identity id', () => {
    const first = profileUsernameCandidate('pilgrim', 'sb:user-1', 1);
    const second = profileUsernameCandidate('pilgrim', 'sb:user-1', 2);
    const otherIdentity = profileUsernameCandidate('pilgrim', 'sb:user-2', 1);

    expect(first).toBe(profileUsernameCandidate('pilgrim', 'sb:user-1', 1));
    expect(first).toMatch(USERNAME_RULES);
    expect(first.startsWith('pilgrim_')).toBe(true);
    expect(first).not.toBe('pilgrim');
    expect(second).not.toBe(first);
    expect(otherIdentity).not.toBe(first);
  });

  it('keeps generated candidates inside the existing length and character rules', () => {
    const candidate = profileUsernameCandidate('a'.repeat(80), 'sb:user-1', 0);
    const short = profileUsernameCandidate('a', 'sb:short', 0);

    expect(candidate.length).toBeLessThanOrEqual(PROFILE_USERNAME_MAX_LENGTH);
    expect(candidate).toMatch(USERNAME_RULES);
    expect(short.length).toBeGreaterThanOrEqual(3);
    expect(short).toMatch(USERNAME_RULES);
    expect(isReservedUsername(short)).toBe(false);
  });
});
