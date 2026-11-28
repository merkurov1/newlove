/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import { isOwnerTelegramUser, ownerTelegramIds } from '../ownerMedia';

describe('owner Telegram identity', () => {
  it('accepts only ids explicitly configured as owner or allowlisted', () => {
    const env = {
      PIERROT_OWNER_TELEGRAM_ID: '42',
      MY_TELEGRAM_ID: '43',
      TELEGRAM_ALLOWED_USER_IDS: '44, 45',
    };

    expect(isOwnerTelegramUser(42, env)).toBe(true);
    expect(isOwnerTelegramUser('43', env)).toBe(true);
    expect(isOwnerTelegramUser(44, env)).toBe(true);
    expect(isOwnerTelegramUser(45, env)).toBe(true);
    expect(isOwnerTelegramUser(46, env)).toBe(false);
    expect(isOwnerTelegramUser('@42', env)).toBe(false);
    expect(isOwnerTelegramUser(null, env)).toBe(false);
  });

  it('ignores malformed and non-numeric ids', () => {
    const ids = ownerTelegramIds({
      PIERROT_OWNER_TELEGRAM_ID: 'abc',
      MY_TELEGRAM_ID: '-1',
      TELEGRAM_ALLOWED_USER_IDS: '7, x, 8',
    });

    expect([...ids]).toEqual(['7', '8']);
  });
});
