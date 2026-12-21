import {
  mergeBarMessages,
  parseBarRealtimeMessage,
  realtimeReconnectDelay,
  summarizeDiagnosticError,
} from '../realtime';

describe('Bar realtime message helpers', () => {
  it('validates broadcast payloads and rejects malformed data', () => {
    const valid = {
      id: 'm1',
      seatId: 2,
      kind: 'guest',
      body: 'hello',
      name: 'Ольга',
      createdAt: new Date().toISOString(),
    };
    expect(parseBarRealtimeMessage(valid)).toEqual(valid);
    expect(parseBarRealtimeMessage({ ...valid, kind: 'admin' })).toBeNull();
    expect(parseBarRealtimeMessage({ ...valid, body: '' })).toBeNull();
    expect(parseBarRealtimeMessage({ ...valid, createdAt: 'not-a-date' })).toBeNull();
    expect(parseBarRealtimeMessage(null)).toBeNull();
  });

  it('deduplicates by server id, keeps chronological order and drops expired rows', () => {
    const now = Date.parse('2026-12-21T12:00:00.000Z');
    const fresh = (id: string, offsetMs: number) => ({
      id,
      createdAt: new Date(now - offsetMs).toISOString(),
    });
    const merged = mergeBarMessages(
      [fresh('a', 20_000), fresh('b', 10_000), fresh('old', 70_000)],
      [fresh('b', 10_000), fresh('c', 1_000), fresh('a', 5_000)],
      now
    );
    expect(merged.map((message) => message.id)).toEqual(['b', 'a', 'c']);
    expect(merged[1].createdAt).toBe(fresh('a', 5_000).createdAt);
  });

  it('orders messages with the same timestamp deterministically by id', () => {
    const now = Date.parse('2026-12-21T12:00:00.000Z');
    const createdAt = new Date(now - 1_000).toISOString();
    const merged = mergeBarMessages(
      [{ id: 'b', createdAt }],
      [
        { id: 'a', createdAt },
        { id: 'c', createdAt },
        { id: 'a', createdAt },
      ],
      now
    );
    expect(merged.map((message) => message.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps reconnect backoff bounded and jittered', () => {
    expect(realtimeReconnectDelay(1, () => 0)).toBe(1_000);
    expect(realtimeReconnectDelay(1, () => 1)).toBe(1_250);
    expect(realtimeReconnectDelay(3, () => 0)).toBe(4_000);
    expect(realtimeReconnectDelay(50, () => 1)).toBe(30_000);
    expect(realtimeReconnectDelay(0, () => 0.5)).toBeGreaterThanOrEqual(1_000);
  });

  it('redacts token-like values from diagnostic details', () => {
    const detail = summarizeDiagnosticError(
      new Error('Bearer eyJhbGciOi.eyJzdWIi.sig failed with eyJhbGciOi.eyJzdWIi.sig')
    );
    expect(detail).not.toContain('eyJhbGciOi');
    expect(detail).toContain('<redacted-jwt>');
  });
});
