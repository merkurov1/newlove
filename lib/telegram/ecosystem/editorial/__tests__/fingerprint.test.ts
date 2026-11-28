/** @jest-environment node */

import {
  DEFAULT_SIMILARITY_THRESHOLD,
  findRecentDuplicate,
  hashFingerprint,
  jaccardSimilarity,
  normalizeFingerprintText,
} from '../fingerprint';

describe('deterministic fingerprint', () => {
  it('normalizes case, punctuation and the signature', () => {
    expect(normalizeFingerprintText('Привет, МИР! — Пьеро')).toBe('привет мир');
  });

  it('returns the same hash for equivalent text and a different hash for new facts', () => {
    expect(hashFingerprint('Привет, мир! — Пьеро')).toBe(hashFingerprint('привет мир — Пьеро'));
    expect(hashFingerprint('Привет, мир!')).not.toBe(hashFingerprint('Привет, другой мир!'));
    expect(hashFingerprint('текст')).toMatch(/^[0-9a-f]{16}$/);
  });

  it('scores identical text as fully similar and unrelated text below the threshold', () => {
    expect(jaccardSimilarity('одинаковый текст недели', 'одинаковый текст недели')).toBe(1);
    expect(
      jaccardSimilarity('одинаковый текст недели', 'совершенно другой набор слов')
    ).toBeLessThan(DEFAULT_SIMILARITY_THRESHOLD);
  });

  it('rejects an exact fingerprint inside 14 days and allows it after expiry', () => {
    const body = 'Черновик сводки дня с фактами. — Пьеро';
    const recent = [
      {
        id: 'draft-1',
        fingerprint: hashFingerprint(body),
        body,
        createdAt: '2026-11-26T20:00:00.000Z',
      },
    ];

    expect(
      findRecentDuplicate({
        body,
        fingerprint: hashFingerprint(body),
        recent,
        now: '2026-11-27T20:00:00.000Z',
      })
    ).toMatchObject({ id: 'draft-1', kind: 'fingerprint' });

    expect(
      findRecentDuplicate({
        body,
        fingerprint: hashFingerprint(body),
        recent,
        now: '2026-12-12T20:00:00.000Z',
      })
    ).toBeNull();
  });
});
