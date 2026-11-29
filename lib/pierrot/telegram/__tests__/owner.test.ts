/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  describeOwnerIdentity,
  isOwnerTelegramUser,
  ownerTelegramIds,
} from '../owner';
import {
  isTelegramOwnerRequestVerified,
  isTelegramWebhookSecretConfigured,
} from '../../personalAssistant/webhookAuth';

const SECRET = 'unit-test-webhook-secret';

function headers(value?: string) {
  return {
    get(name: string) {
      return name === 'x-telegram-bot-api-secret-token' ? (value ?? null) : null;
    },
  };
}

describe('Telegram owner identity', () => {
  it('accepts the explicit owner id, the legacy id and allowlisted ids', () => {
    expect(isOwnerTelegramUser(1674900, { TELEGRAM_ALLOWED_USER_IDS: '1674900' })).toBe(true);
    expect(
      isOwnerTelegramUser(1674900, {
        TELEGRAM_ALLOWED_USER_IDS: '1, 1674900 ,2',
      })
    ).toBe(true);
    expect(isOwnerTelegramUser(1674900, { PIERROT_OWNER_TELEGRAM_ID: '1674900' })).toBe(true);
    expect(isOwnerTelegramUser(1674900, { MY_TELEGRAM_ID: '1674900' })).toBe(true);
  });

  it('never authorizes a username, a missing id or another Telegram user', () => {
    const env = {
      TELEGRAM_ALLOWED_USER_IDS: '1674900',
      PIERROT_OWNER_TELEGRAM_ID: '1674900',
      MY_TELEGRAM_ID: '1674900',
    };

    expect(isOwnerTelegramUser('merkurov', env)).toBe(false);
    expect(isOwnerTelegramUser('@merkurov', env)).toBe(false);
    expect(isOwnerTelegramUser(undefined, env)).toBe(false);
    expect(isOwnerTelegramUser(null, env)).toBe(false);
    expect(isOwnerTelegramUser(0, env)).toBe(false);
    expect(isOwnerTelegramUser(291983727, env)).toBe(false);
    expect(isOwnerTelegramUser(999, env)).toBe(false);
  });

  it('keeps the set numeric and deduplicated', () => {
    const ids = ownerTelegramIds({
      TELEGRAM_ALLOWED_USER_IDS: '1674900, x, 10, 1674900',
      PIERROT_OWNER_TELEGRAM_ID: '1674900',
      MY_TELEGRAM_ID: '20',
    });

    expect([...ids].sort()).toEqual(['10', '1674900', '20']);
  });

  it('reports consistency as booleans without echoing ids', () => {
    const diagnostics = describeOwnerIdentity({
      TELEGRAM_ALLOWED_USER_IDS: '1674900,20',
      PIERROT_OWNER_TELEGRAM_ID: '1674900',
      MY_TELEGRAM_ID: '99',
    });

    expect(diagnostics).toEqual({
      allowlist_configured: true,
      owner_id_configured: true,
      legacy_owner_id_configured: true,
      owner_ids_count: 3,
      explicit_owner_in_allowlist: true,
      legacy_owner_in_allowlist: false,
      explicit_owner_matches_legacy: false,
    });
    expect(JSON.stringify(diagnostics)).not.toContain('1674900');
  });
});

describe('owner request secret', () => {
  it('requires the matching secret whenever one is configured', () => {
    const env = {
      TELEGRAM_WEBHOOK_SECRET: SECRET,
      TELEGRAM_WEBHOOK_ENFORCE_SECRET: '0',
    };

    expect(isTelegramOwnerRequestVerified(headers(SECRET), env)).toBe(true);
    expect(isTelegramOwnerRequestVerified(headers('wrong'), env)).toBe(false);
    expect(isTelegramOwnerRequestVerified(headers(), env)).toBe(false);
  });

  it('fails closed when enforcement is on but the secret is missing', () => {
    expect(
      isTelegramOwnerRequestVerified(headers(SECRET), {
        TELEGRAM_WEBHOOK_ENFORCE_SECRET: '1',
        TELEGRAM_WEBHOOK_SECRET: '',
      })
    ).toBe(false);
    expect(
      isTelegramOwnerRequestVerified(headers(), {
        TELEGRAM_WEBHOOK_ENFORCE_SECRET: '1',
        TELEGRAM_WEBHOOK_SECRET: SECRET,
      })
    ).toBe(false);
  });

  it('preserves the documented opt-in mode when no secret exists at all', () => {
    expect(isTelegramOwnerRequestVerified(headers(), {})).toBe(true);
    expect(isTelegramWebhookSecretConfigured({})).toBe(false);
    expect(isTelegramWebhookSecretConfigured({ TELEGRAM_WEBHOOK_SECRET: SECRET })).toBe(true);
  });
});
