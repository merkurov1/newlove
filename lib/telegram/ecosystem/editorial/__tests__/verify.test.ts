/** @jest-environment node */

import { FLOW_ONE, allSourceEvents, normalized, NOW, draftFor } from '../testing/fixtures';
import { composeDraft } from '../compose';
import { hashFingerprint } from '../fingerprint';
import { validateDraft } from '../verify';
import type { EditorialEvent, ManualCoveredEvent, RecentDraft } from '../types';

function baseline(overrides: Partial<Parameters<typeof validateDraft>[0]> = {}) {
  const events = allSourceEvents().map(normalized);
  const composed = composeDraft({ format: 'daily_summary', events, now: NOW });

  return {
    id: '11111111-1111-4111-8111-111111111111',
    channelKey: 'main',
    format: 'daily_summary' as const,
    body: composed.body,
    sourceKeys: composed.sourceKeys,
    events,
    recentDrafts: [] as RecentDraft[],
    manualCovered: [] as ManualCoveredEvent[],
    now: NOW,
    ...overrides,
  };
}

function codes(result: ReturnType<typeof validateDraft>): string[] {
  return result.violations.map((violation) => violation.code);
}

describe('deterministic draft validation', () => {
  it('accepts a source-grounded draft', () => {
    const result = validateDraft(baseline());

    expect(result).toMatchObject({ ok: true, violations: [] });
    expect(result.fingerprint).toHaveLength(16);
    expect(result.bodyHash).toBe(result.fingerprint);
  });

  it('accepts the legacy Daily Summary label without losing compatibility', () => {
    const input = baseline();
    const result = validateDraft({
      ...input,
      body: input.body.replace('Вечерний Пьеро', 'Пьеро · сводка дня'),
    });

    expect(result.ok).toBe(true);
    expect(codes(result)).not.toContain('format_label_missing');
  });

  it('blocks a number absent from the source payload', () => {
    const input = baseline();
    const result = validateDraft({ ...input, body: input.body.replace('3 искры', '999 искр') });

    expect(result.ok).toBe(false);
    expect(codes(result)).toContain('number_not_in_source');
  });

  it('does not borrow a number from an unrelated event', () => {
    const input = baseline();
    const project = input.events.find((event) => event.source === 'owner');
    if (!project) throw new Error('project event missing');

    const result = validateDraft({ ...input, sourceKeys: [project.identityKey] });

    expect(codes(result)).toContain('number_not_in_source');
  });

  it('allows a different number only when the source payload contains it', () => {
    const events = allSourceEvents().map(normalized);
    const withNumber = events.map((event) =>
      event.identityKey === normalized(FLOW_ONE).identityKey
        ? { ...event, payload: { ...event.payload, summary: `${event.payload.summary} 999` } }
        : event
    );
    const input = baseline({ events: withNumber });
    const result = validateDraft({ ...input, body: input.body.replace('3 искры', '999 искр') });

    expect(result.ok).toBe(true);
  });

  it('blocks non-allowlisted and shortener URLs', () => {
    const input = baseline();
    const external = validateDraft({
      ...input,
      body: input.body.replace(
        'https://www.merkurov.love/flow/doroga-k-hramu',
        'https://example.com/news'
      ),
    });
    const shortener = validateDraft({
      ...input,
      body: input.body.replace(
        'https://www.merkurov.love/flow/doroga-k-hramu',
        'https://bit.ly/abc'
      ),
    });

    expect(codes(external)).toContain('url_not_allowed');
    expect(codes(shortener)).toContain('url_not_allowed');
  });

  it('blocks a Telegram deep link to an unapproved chat', () => {
    const input = baseline();
    const result = validateDraft({
      ...input,
      body: input.body.replace(
        'https://www.merkurov.love/flow/doroga-k-hramu',
        'https://t.me/some_other_channel'
      ),
    });

    expect(codes(result)).toContain('url_not_allowed');
  });

  it('blocks forbidden signatures and first-person Anton text', () => {
    const input = baseline();
    const signedAsAnton = validateDraft({
      ...input,
      body: `${input.body.replace(/— Пьеро\s*$/, '')}\n— Антон`,
    });
    const firstPerson = validateDraft({
      ...input,
      body: input.body.replace('Контекст:', 'Я, Антон, пишу. Контекст:'),
    });

    expect(codes(signedAsAnton)).toContain('forbidden_anton_signature');
    expect(codes(signedAsAnton)).toContain('signature_missing');
    expect(codes(firstPerson)).toContain('forbidden_first_person_anton');
  });

  it('blocks private/group content and metric overclaims', () => {
    const input = baseline();
    const privateContent = validateDraft({
      ...input,
      body: input.body.replace('Контекст:', 'Текст из группы: Контекст:'),
    });
    const metricClaim = validateDraft({
      ...input,
      body: input.body.replace('Контекст:', 'Охват канала вырос. Контекст:'),
    });

    expect(codes(privateContent)).toContain('forbidden_private_content');
    expect(codes(metricClaim)).toContain('forbidden_metric_claim');
  });

  it('enforces length, label and signature', () => {
    const input = baseline();
    const short = validateDraft({ ...input, body: 'Вечерний Пьеро\n— Пьеро' });
    const noLabel = validateDraft({
      ...input,
      body: input.body.replace('Вечерний Пьеро', 'Сводка'),
    });
    const noSignature = validateDraft({
      ...input,
      body: input.body.replace(/\n— Пьеро\s*$/, ''),
    });

    expect(codes(short)).toContain('too_short');
    expect(codes(noLabel)).toContain('format_label_missing');
    expect(codes(noSignature)).toContain('signature_missing');
  });

  it('rejects a draft similar to a recent published draft inside 14 days', () => {
    const input = baseline();
    const recent: RecentDraft = {
      id: 'recent-1',
      format: 'daily_summary',
      status: 'approved',
      body: input.body,
      fingerprint: hashFingerprint(input.body),
      sourceKeys: input.sourceKeys,
      topicKeys: [],
      createdAt: '2026-11-26T20:00:00.000Z',
    };
    const result = validateDraft({ ...input, recentDrafts: [recent] });

    expect(codes(result)).toContain('duplicate_recent');
  });

  it.each(['skipped', 'rejected', 'cancelled'] as const)(
    'does not treat a %s draft as a duplicate commitment',
    (status) => {
      const input = baseline();
      const recent: RecentDraft = {
        id: `recent-${status}`,
        format: 'daily_summary',
        status,
        body: input.body,
        fingerprint: hashFingerprint(input.body),
        sourceKeys: input.sourceKeys,
        topicKeys: [],
        createdAt: '2026-11-26T20:00:00.000Z',
      };
      const result = validateDraft({ ...input, recentDrafts: [recent] });

      expect(codes(result)).not.toContain('duplicate_recent');
    }
  );

  it('does not reject the same text when it is older than 14 days', () => {
    const input = baseline();
    const recent: RecentDraft = {
      id: 'recent-old',
      format: 'daily_summary',
      status: 'skipped',
      body: input.body,
      fingerprint: hashFingerprint(input.body),
      sourceKeys: input.sourceKeys,
      topicKeys: [],
      createdAt: '2026-11-10T20:00:00.000Z',
    };
    const result = validateDraft({ ...input, recentDrafts: [recent] });

    expect(codes(result)).not.toContain('duplicate_recent');
  });

  it('blocks a draft whose source event the owner already covered', () => {
    const input = baseline();
    const covered: ManualCoveredEvent = {
      channelKey: 'main',
      source: 'flow',
      sourceId: 'item-flow-1',
      identityKey: normalized(FLOW_ONE).identityKey,
      coveredBy: 42,
      reason: 'manual post',
      coveredAt: NOW,
    };
    const result = validateDraft({ ...input, manualCovered: [covered] });

    expect(codes(result)).toContain('manual_covered');
  });

  it('blocks missing provenance, unverified provenance and another channel', () => {
    const input = baseline();
    const missing = validateDraft({ ...input, sourceKeys: ['main:flow:missing'] });
    const unverified = validateDraft({
      ...input,
      events: input.events.map((event) => ({ ...event, verified: false })),
    });
    const other = normalized({ ...FLOW_ONE, channelKey: 'other' });
    const otherChannel = validateDraft({
      ...input,
      sourceKeys: [other.identityKey],
      events: [other] as EditorialEvent[],
    });

    expect(codes(missing)).toContain('source_event_missing');
    expect(codes(unverified)).toContain('unverified_source');
    expect(codes(otherChannel)).toContain('source_channel_mismatch');
  });

  it('blocks too many links for the format', () => {
    const input = baseline();
    const result = validateDraft({
      ...input,
      body: `${input.body}\nhttps://www.merkurov.love/flow/a https://www.merkurov.love/flow/b https://www.merkurov.love/flow/c`,
    });

    expect(codes(result)).toContain('too_many_links');
  });

  it('produces byte-equal verdicts for repeated runs', () => {
    const input = baseline();
    input.body = input.body.replace('3 искры', '999 искр');

    expect(validateDraft(input)).toEqual(validateDraft(input));
  });

  it('keeps the fixture draft valid for approval tests', () => {
    expect(draftFor('daily_summary').body.length).toBeGreaterThan(700);
  });
});
