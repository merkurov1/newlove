/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import {
  isInlineQueryExpired,
  sanitizeTelegramDescription,
  TelegramApiError,
} from '../botApi';

describe('Telegram API error diagnostics', () => {
  it('redacts tokens, usernames, URLs and long identifiers from descriptions', () => {
    const sanitized = sanitizeTelegramDescription(
      'Bad Request: bot123456:secret-token @private_user 987654321 https://example.com/?q=secret failed'
    );

    expect(sanitized).toContain('Bad Request');
    expect(sanitized).toContain('bot<redacted>');
    expect(sanitized).toContain('@<redacted>');
    expect(sanitized).toContain('<number>');
    expect(sanitized).toContain('<url>');
    expect(sanitized).not.toContain('secret-token');
    expect(sanitized).not.toContain('987654321');
    expect(sanitized).not.toContain('private_user');
    expect(sanitized).not.toContain('https://example.com');
  });

  it('detects an expired or invalid inline query id', () => {
    const expired = new TelegramApiError({
      errorCode: 400,
      description:
        'Bad Request: query is too old and response timeout expired or query ID is invalid',
      retryAfter: null,
      ambiguous: false,
    });
    const validation = new TelegramApiError({
      errorCode: 400,
      description: 'Bad Request: can not parse rich message',
      retryAfter: null,
      ambiguous: false,
    });

    expect(isInlineQueryExpired(expired)).toBe(true);
    expect(isInlineQueryExpired(validation)).toBe(false);
  });
});
