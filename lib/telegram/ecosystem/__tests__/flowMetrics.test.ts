/** @jest-environment node */

import { computeFlowMetrics, type FlowMetricRow, type FlowUnframedBinding } from '../metrics/flow';
import { createUtcWindow, type UtcWindow } from '../metrics/windows';

const WINDOW: UtcWindow = createUtcWindow('2026-11-28T00:00:00.000Z', '2026-11-29T00:00:00.000Z');
const PREVIOUS: UtcWindow = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');
const RESOLVED: FlowUnframedBinding = {
  chatId: -1001111111111,
  status: 'resolved',
  reason: null,
};

function item(overrides: Partial<FlowMetricRow> = {}): FlowMetricRow {
  return {
    id: 'item-1',
    type: 'note',
    lang: 'ru',
    status: 'published',
    visibility: 'public',
    published_at: '2026-11-28T10:00:00.000Z',
    created_at: '2026-11-28T09:00:00.000Z',
    source_url: null,
    metadata: {},
    ...overrides,
  };
}

function withTelegram(state: Record<string, unknown> | null): FlowMetricRow['metadata'] {
  return {
    crosspost: {
      channels: state ? { telegram: state } : {},
    },
  };
}

describe('Flow metrics', () => {
  it('returns null, never zero, when the source is missing', () => {
    const metrics = computeFlowMetrics({
      rows: null,
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.available).toBe(false);
    expect(metrics.published.value).toBeNull();
    expect(metrics.published.status).toBe('unavailable');
    expect(metrics.byType.value).toBeNull();
    expect(metrics.unframedDelivered.value).toBeNull();
    expect(metrics.publishedDelta.value).toBeNull();
  });

  it('returns zero when the source answered with no matching rows', () => {
    const metrics = computeFlowMetrics({
      rows: [],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.available).toBe(true);
    expect(metrics.published.value).toBe(0);
    expect(metrics.published.status).toBe('ok');
    expect(metrics.byType.value).toEqual({});
  });

  it('counts only published public items in the UTC window', () => {
    const metrics = computeFlowMetrics({
      rows: [
        item({ id: 'published-note' }),
        item({
          id: 'published-link',
          type: 'link',
          lang: 'en',
          source_url: 'https://www.merkurov.love/flow/essay',
          published_at: '2026-11-28T12:00:00.000Z',
        }),
        item({ id: 'draft', status: 'draft' }),
        item({ id: 'private', visibility: 'private' }),
        item({
          id: 'previous',
          type: 'photo',
          published_at: '2026-11-27T12:00:00.000Z',
        }),
      ],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.published.value).toBe(2);
    expect(metrics.previousPublished.value).toBe(1);
    expect(metrics.publishedDelta.value).toBe(1);
    expect(metrics.byType.value).toEqual({ link: 1, note: 1 });
    expect(metrics.byLang.value).toEqual({ en: 1, ru: 1 });
    expect(metrics.ownExternal.value).toEqual({ own: 2, external: 0 });
    expect(metrics.perDay.value).toEqual([{ date: '2026-11-28', count: 2 }]);
    expect(metrics.medianDelaySeconds.value).toBe(7200);
  });

  it('excludes uncertain crossposts from both success and failure', () => {
    const metrics = computeFlowMetrics({
      rows: [
        item({
          id: 'uncertain-failed',
          metadata: withTelegram({ status: 'failed', uncertain: true, chatId: null }),
        }),
        item({
          id: 'uncertain-published',
          metadata: withTelegram({
            status: 'published',
            uncertain: true,
            chatId: '-1001111111111',
          }),
        }),
        item({
          id: 'confirmed',
          metadata: withTelegram({
            status: 'published',
            uncertain: false,
            chatId: '-1001111111111',
          }),
        }),
      ],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.deliveryHealth.success.value).toBe(1);
    expect(metrics.deliveryHealth.failed.value).toBe(0);
    expect(metrics.deliveryHealth.uncertain.value).toBe(2);
    expect(metrics.unframedDelivered.value).toBe(1);
  });

  it('refuses to label Telegram delivery as UNFRAMED on a channel mismatch', () => {
    const metrics = computeFlowMetrics({
      rows: [
        item({
          metadata: withTelegram({
            status: 'published',
            uncertain: false,
            chatId: '-1009999999999',
          }),
        }),
      ],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: {
        chatId: null,
        status: 'mismatch',
        reason: 'CHANNEL IDENTITY MISMATCH',
      },
    });

    expect(metrics.unframedDelivered.value).toBeNull();
    expect(metrics.unframedDelivered.status).toBe('unresolved');
    expect(metrics.unframedDelivered.reason).toContain('MISMATCH');
  });

  it('does not count a delivery whose actual chat id differs from the registry', () => {
    const metrics = computeFlowMetrics({
      rows: [
        item({
          metadata: withTelegram({
            status: 'published',
            uncertain: false,
            chatId: '-1009999999999',
          }),
        }),
      ],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-01T00:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.unframedDelivered.value).toBe(0);
  });

  it('suppresses a delta when reliableSince is inside the comparison window', () => {
    const metrics = computeFlowMetrics({
      rows: [
        item({ id: 'current' }),
        item({ id: 'previous', published_at: '2026-11-27T12:00:00.000Z' }),
      ],
      window: WINDOW,
      previousWindow: PREVIOUS,
      reliableSince: '2026-11-27T12:00:00.000Z',
      unframed: RESOLVED,
    });

    expect(metrics.published.value).toBe(1);
    expect(metrics.publishedDelta.value).toBeNull();
    expect(metrics.publishedDelta.comparable).toBe(false);
  });
});
