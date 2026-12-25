/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  loginReturnPathFromReferrer,
  resolveLoginReturnPath,
  safeLoginReturnPath,
} from '../returnPath';

describe('login return path', () => {
  it('prefers an explicit internal next path', () => {
    expect(
      resolveLoginReturnPath({
        requested: '/journal?from=login',
        stored: '/art-engine',
        fallback: '/art-engine',
      })
    ).toBe('/journal?from=login');
  });

  it('uses the stored path when next is absent', () => {
    expect(
      resolveLoginReturnPath({
        stored: '/art-engine',
        fallback: '/art-engine',
      })
    ).toBe('/art-engine');
  });

  it('uses a same-origin referrer path', () => {
    expect(
      loginReturnPathFromReferrer('https://merkurov.love/flow/join?x=1', 'https://merkurov.love')
    ).toBe('/flow/join?x=1');
  });

  it('rejects external, protocol-relative, login loops and backslash paths', () => {
    expect(safeLoginReturnPath('https://evil.example')).toBeNull();
    expect(safeLoginReturnPath('//evil.example')).toBeNull();
    expect(safeLoginReturnPath('/\\evil.example')).toBeNull();
    expect(safeLoginReturnPath('/login?next=/art-engine')).toBeNull();
    expect(
      loginReturnPathFromReferrer('https://evil.example/x', 'https://merkurov.love')
    ).toBeNull();
  });

  it('preserves the Vigil path after authentication', () => {
    expect(
      resolveLoginReturnPath({
        requested: '/vigil',
        stored: '/art-engine',
        fallback: '/art-engine',
      })
    ).toBe('/vigil');
  });

  it('never lets an external next replace a safe Vigil return path', () => {
    expect(
      resolveLoginReturnPath({
        requested: 'https://evil.example',
        stored: '/vigil',
        fallback: '/art-engine',
      })
    ).toBe('/vigil');
  });

  it('falls back safely when nothing valid is available', () => {
    expect(resolveLoginReturnPath({})).toBe('/');
  });

  it('preserves the Pierrot Bar route through an explicit OAuth callback next value', () => {
    expect(
      resolveLoginReturnPath({ requested: '/talks', fallback: '/art-engine' })
    ).toBe('/talks');
  });

  it('does not replace a safe requested route with a stale stored route', () => {
    expect(
      resolveLoginReturnPath({ requested: '/talks', stored: '/art-engine' })
    ).toBe('/talks');
  });
});

describe('return path hardening', () => {
  it('rejects register/callback loops and encoded separators, keeps query+hash', () => {
    expect(safeLoginReturnPath('/register?next=/talks')).toBeNull();
    expect(safeLoginReturnPath('/auth/callback?next=/talks')).toBeNull();
    expect(safeLoginReturnPath('/%2Fevil.example')).toBeNull();
    expect(safeLoginReturnPath('/talks?seat=3#bar')).toBe('/talks?seat=3#bar');
    expect(safeLoginReturnPath('/profile/some-user?tab=works')).toBe('/profile/some-user?tab=works');
  });
});
