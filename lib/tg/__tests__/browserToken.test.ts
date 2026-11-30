/** @jest-environment node */

import { beforeEach, describe, expect, it } from '@jest/globals';

import {
  normalizeTelegramId,
  signTgBrowserToken,
  TG_BROWSER_TOKEN_TTL_SECONDS,
  verifyTgBrowserToken,
} from '../browserToken';

const SECRET = 'tg-browser-entry-test-secret-with-32-chars';
const NOW = 1_800_000_000;
const NONCE = 'nonce_abcdefghijklmnopqrstuvwxyz012345';

beforeEach(() => {
  process.env.TG_BROWSER_ENTRY_SECRET = SECRET;
  delete process.env.NEXT_JWT_SECRET;
  delete process.env.NEXTAUTH_SECRET;
});

describe('Telegram browser token', () => {
  it('signs the tg_id.ts.nonce.sig format and verifies it', () => {
    const signed = signTgBrowserToken({
      telegramId: '100200300',
      issuedAt: NOW,
      nonce: NONCE,
    });

    expect(signed.token).toMatch(
      /^tg_100200300\.\d+\.nonce_[A-Za-z0-9_-]+\.([a-f0-9]{64})$/
    );
    expect(
      verifyTgBrowserToken(signed.token, { nowSeconds: NOW })
    ).toEqual({
      ok: true,
      telegramId: '100200300',
      issuedAt: NOW,
      nonce: NONCE,
    });
  });

  it('rejects a tampered signature and a tampered owner id', () => {
    const signed = signTgBrowserToken({
      telegramId: '100200300',
      issuedAt: NOW,
      nonce: NONCE,
    });
    const separator = signed.token.lastIndexOf('.');
    const body = signed.token.slice(0, separator);
    const signature = signed.token.slice(separator + 1);
    const tamperedSignature = `${body}.${'0'.repeat(64)}`;
    const foreignBody = body.replace('tg_100200300', 'tg_999999999');

    expect(
      verifyTgBrowserToken(tamperedSignature, { nowSeconds: NOW })
    ).toEqual({ ok: false, reason: 'signature' });
    expect(
      verifyTgBrowserToken(`${foreignBody}.${signature}`, {
        nowSeconds: NOW,
      })
    ).toEqual({ ok: false, reason: 'signature' });
  });

  it('enforces the 24 hour TTL', () => {
    const signed = signTgBrowserToken({
      telegramId: '100200300',
      issuedAt: NOW,
      nonce: NONCE,
    });

    expect(
      verifyTgBrowserToken(signed.token, {
        nowSeconds: NOW + TG_BROWSER_TOKEN_TTL_SECONDS,
      }).ok
    ).toBe(true);
    expect(
      verifyTgBrowserToken(signed.token, {
        nowSeconds: NOW + TG_BROWSER_TOKEN_TTL_SECONDS + 1,
      })
    ).toEqual({ ok: false, reason: 'expired' });
  });

  it('rejects tokens issued too far in the future', () => {
    const signed = signTgBrowserToken({
      telegramId: '100200300',
      issuedAt: NOW + 120,
      nonce: NONCE,
    });

    expect(
      verifyTgBrowserToken(signed.token, { nowSeconds: NOW })
    ).toEqual({ ok: false, reason: 'future' });
  });

  it('accepts only canonical numeric Telegram ids', () => {
    expect(normalizeTelegramId('100200300')).toBe('100200300');
    expect(normalizeTelegramId(100200300)).toBe('100200300');
    expect(normalizeTelegramId(BigInt('100200300'))).toBe('100200300');
    expect(normalizeTelegramId('0100200300')).toBeNull();
    expect(normalizeTelegramId('anna')).toBeNull();
    expect(normalizeTelegramId('@anna')).toBeNull();
    expect(normalizeTelegramId('0')).toBeNull();
    expect(normalizeTelegramId('-100200300')).toBeNull();
    expect(normalizeTelegramId(Number.MAX_SAFE_INTEGER + 1)).toBeNull();
    expect(normalizeTelegramId('999999999999999999999')).toBeNull();
  });

  it('fails closed when the signing secret is not configured', () => {
    delete process.env.TG_BROWSER_ENTRY_SECRET;
    delete process.env.NEXT_JWT_SECRET;
    delete process.env.NEXTAUTH_SECRET;

    expect(() =>
      signTgBrowserToken({ telegramId: '100200300' })
    ).toThrow(/must be configured/i);
    expect(
      verifyTgBrowserToken(
        'tg_100200300.1800000000.nonce_abcdefghijklmnopqrstuvwxyz012345.' +
          '0'.repeat(64),
        { nowSeconds: NOW }
      )
    ).toEqual({ ok: false, reason: 'missing_secret' });
  });
});
