/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  decideTelegramUpdateClaim,
  TELEGRAM_UPDATE_MAX_ATTEMPTS,
  type TelegramUpdateLease,
} from '../lifecycle';

function lease(overrides: Partial<TelegramUpdateLease> = {}): TelegramUpdateLease {
  return {
    updateId: '42',
    state: 'processing',
    attempts: 1,
    leaseOwner: 'worker-a',
    leaseExpiresAt: 10_000,
    errorCode: null,
    ...overrides,
  };
}

describe('Telegram update lifecycle decisions', () => {
  it('claims a new update', () => {
    expect(decideTelegramUpdateClaim({ existing: null, now: 1_000 })).toBe('claimed');
  });

  it('acknowledges a completed update as a duplicate', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ state: 'completed' }), now: 20_000 })
    ).toBe('duplicate');
  });

  it('blocks a parallel worker while the lease is live', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ leaseExpiresAt: 30_000 }), now: 20_000 })
    ).toBe('in_progress');
  });

  it('reclaims an expired lease after a crashed worker', () => {
    expect(
      decideTelegramUpdateClaim({ existing: lease({ leaseExpiresAt: 10_000 }), now: 20_000 })
    ).toBe('reclaim');
  });

  it('retries a failed update until the budget is exhausted', () => {
    expect(
      decideTelegramUpdateClaim({
        existing: lease({ state: 'failed', attempts: 2, leaseExpiresAt: null }),
        now: 20_000,
      })
    ).toBe('reclaim');

    expect(
      decideTelegramUpdateClaim({
        existing: lease({
          state: 'failed',
          attempts: TELEGRAM_UPDATE_MAX_ATTEMPTS,
          leaseExpiresAt: null,
        }),
        now: 20_000,
      })
    ).toBe('failed_permanent');
  });

  it('stops reclaiming an expired lease after the attempt budget', () => {
    expect(
      decideTelegramUpdateClaim({
        existing: lease({ attempts: TELEGRAM_UPDATE_MAX_ATTEMPTS, leaseExpiresAt: 1 }),
        now: 20_000,
      })
    ).toBe('failed_permanent');
  });
});
