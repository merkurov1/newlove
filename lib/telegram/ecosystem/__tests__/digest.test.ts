/** @jest-environment node */

import { buildChannelRegistry, detectChannelIdentityMismatch } from '../channels';
import { buildDailySummaryDigest } from '../digest';
import { computeFlowMetrics, type FlowMetricRow } from '../metrics/flow';
import { computeTempleMetrics } from '../metrics/temple';
import { createUtcWindow, type UtcWindow } from '../metrics/windows';

const WINDOW: UtcWindow = createUtcWindow('2026-11-28T00:00:00.000Z', '2026-11-29T00:00:00.000Z');
const PREVIOUS: UtcWindow = createUtcWindow('2026-11-27T00:00:00.000Z', '2026-11-28T00:00:00.000Z');

const PINNED_REGISTRY = buildChannelRegistry({
  env: { TELEGRAM_CHANNEL_ID: '-1001111111111' } as NodeJS.ProcessEnv,
  rows: [
    {
      channel_key: 'unframed',
      telegram_chat_id: -1001111111111,
      username: 'unframed_am',
      role: 'unframed',
      bot_token_env: 'PIERROT_BOT_TOKEN',
      enabled: true,
    },
  ],
  tableAvailable: true,
});

const PINNED_DIAGNOSTIC = detectChannelIdentityMismatch(PINNED_REGISTRY);

const MISMATCH_REGISTRY = buildChannelRegistry({
  env: { TELEGRAM_CHANNEL_ID: '-1009999999999' } as NodeJS.ProcessEnv,
  rows: [
    {
      channel_key: 'unframed',
      telegram_chat_id: -1001111111111,
      username: 'unframed_am',
      role: 'unframed',
      bot_token_env: 'PIERROT_BOT_TOKEN',
      enabled: true,
    },
  ],
  tableAvailable: true,
});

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

function flow(rows: FlowMetricRow[] | null) {
  return computeFlowMetrics({
    rows,
    window: WINDOW,
    previousWindow: PREVIOUS,
    reliableSince: '2026-11-01T00:00:00.000Z',
    unframed: {
      chatId: -1001111111111,
      status: 'resolved',
      reason: null,
    },
  });
}

function temple(rows: Array<Record<string, unknown>> | null) {
  return computeTempleMetrics({
    analyticsRows: rows as never,
    sessionRows: [],
    outboxRows: [],
    lifetimeRow: null,
    letterRows: [],
    window: WINDOW,
    previousWindow: PREVIOUS,
    reliableSince: '2026-11-01T00:00:00.000Z',
  });
}

function digest(
  overrides: {
    flow?: ReturnType<typeof flow> | null;
    temple?: ReturnType<typeof temple> | null;
    registry?: typeof PINNED_REGISTRY;
    diagnostic?: typeof PINNED_DIAGNOSTIC;
  } = {}
) {
  return buildDailySummaryDigest({
    generatedAt: '2026-11-29T00:05:00.000Z',
    window: WINDOW,
    flow: overrides.flow === undefined ? flow([item()]) : overrides.flow,
    temple:
      overrides.temple === undefined
        ? temple([
            {
              event_key: 'spark-1',
              event_name: 'ritual_complete',
              ritual: 'VIGIL_SPARK',
              occurred_at: '2026-11-28T10:00:00.000Z',
              visitor_key: 'v1',
              session_key: 's1',
            },
          ])
        : overrides.temple,
    registry: overrides.registry ?? PINNED_REGISTRY,
    channelDiagnostic: overrides.diagnostic ?? PINNED_DIAGNOSTIC,
  });
}

describe('private dry-run Daily Summary digest', () => {
  it('omits a missing source instead of printing zero', () => {
    const result = digest({ flow: flow(null), temple: temple(null) });
    const flowLine = result.lines.find((line) => line.label === 'Flow published items');

    expect(flowLine).toBeUndefined();
    expect(result.omitted.some((entry) => entry.label === 'Flow published items')).toBe(true);
    expect(result.text).not.toContain('Flow published items: 0');
  });

  it('does print zero when the source answered with zero', () => {
    const result = digest({ flow: flow([]), temple: temple([]) });
    const flowLine = result.lines.find((line) => line.label === 'Flow published items');

    expect(flowLine?.value).toBe('0');
  });

  it('attaches a source and a UTC window to every metric line', () => {
    const result = digest();

    expect(result.lines.length).toBeGreaterThan(0);

    for (const line of result.lines) {
      expect(line.source.length).toBeGreaterThan(0);
      expect(line.window.start).toMatch(/Z$/);
      expect(line.window.end).toMatch(/Z$/);
    }
  });

  it('surfaces a channel identity mismatch loudly', () => {
    const result = digest({
      registry: MISMATCH_REGISTRY,
      diagnostic: detectChannelIdentityMismatch(MISMATCH_REGISTRY),
    });

    expect(result.warnings.some((warning) => warning.includes('CHANNEL IDENTITY MISMATCH'))).toBe(
      true
    );
  });

  it('is owner-private and has no public send path', () => {
    const result = digest();

    expect(result.dryRun).toBe(true);
    expect(result.audience).toBe('owner_private');
    expect(result.publicSend).toBe(false);
    expect(result.text).toContain('No public Telegram message is sent.');
  });
});
