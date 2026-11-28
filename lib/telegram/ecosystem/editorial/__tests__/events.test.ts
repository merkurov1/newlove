/** @jest-environment node */

import { normalizeEvent, normalizeEvents } from '../events';
import { FLOW_ONE, NOW, eventInput, normalized } from '../testing/fixtures';

describe('source-event normalization', () => {
  it('uses a stable channel/source/source_id identity', () => {
    const result = normalizeEvent(FLOW_ONE);

    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error('expected event');
    expect(result.event.identityKey).toBe('main:flow:item-flow-1');
    expect(result.event.fingerprint).toMatch(/^[0-9a-f]{16}$/);
    expect(normalized(FLOW_ONE)).toEqual(result.event);
  });

  it('rejects non-public sources', () => {
    expect(normalizeEvent({ ...FLOW_ONE, source: 'private' })).toMatchObject({
      ok: false,
      code: 'source_not_allowed',
    });
    expect(normalizeEvent({ ...FLOW_ONE, source: 'group' })).toMatchObject({
      ok: false,
      code: 'source_not_allowed',
    });
    expect(normalizeEvent({ ...FLOW_ONE, source: 'dm' })).toMatchObject({
      ok: false,
      code: 'source_not_allowed',
    });
  });

  it('rejects private/group transcript payloads', () => {
    for (const payload of [
      { messages: [{ text: 'private' }] },
      { transcript: 'group transcript' },
      { castAnswer: 'secret' },
      { nested: { whisper_text: 'secret' } },
      { pierrot_tg_profiles: [] },
      { note: 'see lib/pierrot/telegram/store' },
    ]) {
      expect(normalizeEvent({ ...FLOW_ONE, payload })).toMatchObject({
        ok: false,
        code: 'private_content_rejected',
      });
    }
  });

  it('rejects malformed identities and times', () => {
    expect(normalizeEvent({ ...FLOW_ONE, sourceId: '' })).toMatchObject({
      ok: false,
      code: 'invalid_source_id',
    });
    expect(normalizeEvent({ ...FLOW_ONE, eventKind: 'Bad Kind' })).toMatchObject({
      ok: false,
      code: 'invalid_event_kind',
    });
    expect(normalizeEvent({ ...FLOW_ONE, occurredAt: 'not-a-date' })).toMatchObject({
      ok: false,
      code: 'invalid_occurred_at',
    });
    expect(normalizeEvent({ ...FLOW_ONE, payload: [] })).toMatchObject({
      ok: false,
      code: 'invalid_payload',
    });
  });

  it('deduplicates repeated identities deterministically', () => {
    const later = eventInput({
      ...FLOW_ONE,
      occurredAt: '2026-11-27T12:00:00.000Z',
      payload: { ...FLOW_ONE.payload, summary: 'later duplicate' },
    });
    const batch = normalizeEvents([later, FLOW_ONE]);

    expect(batch.events).toHaveLength(1);
    expect(batch.events[0].occurredAt).toBe('2026-11-27T10:00:00.000Z');
    expect(batch.duplicates).toEqual([
      { identityKey: 'main:flow:item-flow-1', source: 'flow', sourceId: 'item-flow-1' },
    ]);
    expect(batch.rejected).toEqual([]);
  });

  it('keeps the output order stable', () => {
    const first = normalized(FLOW_ONE);
    const second = normalized({ ...FLOW_ONE, sourceId: 'item-flow-0', occurredAt: NOW });
    const left = normalizeEvents([second, first]).events.map((event) => event.identityKey);
    const right = normalizeEvents([first, second]).events.map((event) => event.identityKey);

    expect(left).toEqual(right);
  });
});
