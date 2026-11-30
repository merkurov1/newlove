/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';

import {
  buildTempleBrowserEntryHintCookie,
  buildTempleSessionCookie,
  TEMPLE_SESSION_MAX_AGE_SECONDS,
} from '../sessionCookie';

describe('Temple session cookie', () => {
  it('matches the existing Mini App cookie flags in development', () => {
    const cookie = buildTempleSessionCookie('signed-jwt', {
      isProduction: false,
    });

    expect(cookie).toBe(
      `temple_session=signed-jwt; Path=/; Max-Age=${TEMPLE_SESSION_MAX_AGE_SECONDS}; SameSite=None; HttpOnly`
    );
    expect(TEMPLE_SESSION_MAX_AGE_SECONDS).toBe(60 * 60 * 24 * 30);
  });

  it('adds Secure in production but keeps the same name and lifetime', () => {
    const cookie = buildTempleSessionCookie('signed-jwt', {
      isProduction: true,
    });

    expect(cookie).toContain('temple_session=signed-jwt');
    expect(cookie).toContain('Path=/');
    expect(cookie).toContain('Max-Age=2592000');
    expect(cookie).toContain('SameSite=None');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
  });

  it('uses a non-HttpOnly browser-entry hint that grants nothing', () => {
    const cookie = buildTempleBrowserEntryHintCookie({
      isProduction: true,
    });

    expect(cookie).toContain('temple_browser_entry=1');
    expect(cookie).toContain('SameSite=Lax');
    expect(cookie).toContain('Secure');
    expect(cookie).not.toContain('HttpOnly');
  });
});
