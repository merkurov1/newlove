/** @jest-environment node */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockPublish = jest.fn();

jest.mock('@/lib/vigil/channelPost', () => ({
  publishVigilChannelPost: (...args: unknown[]) => mockPublish(...args),
}));

const {
  VIGIL_CHANNEL_OUTBOX_TABLE,
  deliverVigilChannelEvent,
  enqueueVigilChannelEvent,
  flushVigilChannelOutbox,
  vigilChannelEventKey,
} = require('@/lib/vigil/channelOutbox') as typeof import('@/lib/vigil/channelOutbox');
const { notifyVigilChannelSpark } = require('@/lib/vigil/channelNotification') as typeof import('@/lib/vigil/channelNotification');

type Row = Record<string, any>;

function createOutboxAdmin(
  options: { missingTable?: boolean; totalUnavailable?: boolean } = {}
) {
  const rows = new Map<string, Row>();

  function applyConditions(row: Row, conditions: Array<(row: Row) => boolean>) {
    return conditions.every((condition) => condition(row));
  }

  function builder(intent: {
    action: 'select' | 'update';
    payload?: Row;
    conditions: Array<(row: Row) => boolean>;
    columns?: string;
    limit?: number;
  }) {
    const builderObject: any = {
      eq(column: string, value: unknown) {
        intent.conditions.push((row) => row[column] === value);
        return builderObject;
      },
      or(expression: string) {
        const clauses = expression.split(',').map((clause) => {
          const [column, operator, ...rest] = clause.split('.');
          return { column, operator, value: rest.join('.') };
        });

        intent.conditions.push((row) =>
          clauses.some(({ column, operator, value: rawValue }) => {
            const value = rawValue.replace(/^"|"$/g, '');

            if (operator === 'is' && value === 'null') {
              return row[column] === null || row[column] === undefined;
            }

            if (operator === 'lte') {
              return String(row[column] ?? '') <= value;
            }

            return false;
          })
        );

        return builderObject;
      },
      order() {
        return builderObject;
      },
      limit(value: number) {
        intent.limit = value;
        return builderObject;
      },
      select(columns?: string) {
        intent.columns = columns;
        return builderObject;
      },
      maybeSingle() {
        return terminalSingle();
      },
      single() {
        return terminalSingle();
      },
      then(resolve: any, reject: any) {
        return terminalList().then(resolve, reject);
      },
    };

    function terminalSingle(): Promise<any> {
      if (options.missingTable) {
        return Promise.resolve({
          data: null,
          error: { message: 'relation does not exist' },
        });
      }

      const matching = Array.from(rows.values()).filter((row) =>
        applyConditions(row, intent.conditions)
      );
      const row = matching[0] ?? null;

      if (!row) return Promise.resolve({ data: null, error: null });

      if (intent.action === 'update' && intent.payload) {
        Object.assign(row, intent.payload);
      }

      return Promise.resolve({
        data: intent.columns === 'event_key' ? { event_key: row.event_key } : row,
        error: null,
      });
    }

    function terminalList(): Promise<any> {
      if (options.missingTable) {
        return Promise.resolve({
          data: null,
          error: { message: 'relation does not exist' },
        });
      }

      const matching = Array.from(rows.values()).filter((row) =>
        applyConditions(row, intent.conditions)
      );

      if (intent.action === 'update' && intent.payload) {
        for (const row of matching) Object.assign(row, intent.payload);
        return Promise.resolve({ data: null, error: null });
      }

      const limited = intent.limit ? matching.slice(0, intent.limit) : matching;

      return Promise.resolve({
        data: limited.map((row) => ({ ...row })),
        error: null,
      });
    }

    return builderObject;
  }

  return {
    rows,
    from(table: string) {
      if (table === 'vigil_spark_metrics') {
        return {
          select: () => ({
            maybeSingle: async () =>
              options.totalUnavailable
                ? { data: null, error: { message: 'metrics unavailable' } }
                : { data: { lifetime_total: rows.size }, error: null },
          }),
        };
      }

      if (table === 'vigil_spark_stats' || table === 'temple_log') {
        throw new Error(`Unexpected total fallback ${table}`);
      }

      if (table !== VIGIL_CHANNEL_OUTBOX_TABLE) {
        throw new Error(`Unexpected table ${table}`);
      }

      return {
        upsert(row: Row, config: { onConflict?: string; ignoreDuplicates?: boolean }) {
          if (options.missingTable) {
            return Promise.resolve({ error: { message: 'relation does not exist' } });
          }

          const key = String(row[config.onConflict || 'event_key']);

          if (rows.has(key) && config.ignoreDuplicates) {
            return Promise.resolve({ error: null });
          }

          rows.set(key, { ...row });
          return Promise.resolve({ error: null });
        },
        select(columns?: string) {
          return builder({ action: 'select', conditions: [], columns });
        },
        update(payload: Row) {
          return builder({ action: 'update', payload, conditions: [] });
        },
      };
    },
  };
}

const sparkAt = '2026-11-28T12:00:00.000Z';
const identityKey = 'tg:100200300';

beforeEach(() => {
  jest.clearAllMocks();
  mockPublish.mockResolvedValue({ ok: true, messageId: 42, chatId: -1001 });
});

describe('Vigil channel outbox', () => {
  it('derives one deterministic event key for one accepted spark', () => {
    expect(vigilChannelEventKey(identityKey, sparkAt)).toBe(
      vigilChannelEventKey(identityKey, sparkAt)
    );
    expect(vigilChannelEventKey(identityKey, sparkAt)).not.toBe(
      vigilChannelEventKey(identityKey, '2026-11-28T12:00:00.001Z')
    );
  });

  it('enqueues idempotently and delivers exactly one message', async () => {
    const admin = createOutboxAdmin();
    const first = await enqueueVigilChannelEvent(admin as any, {
      identityKey,
      sparkAt,
    });
    const second = await enqueueVigilChannelEvent(admin as any, {
      identityKey,
      sparkAt,
    });

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(admin.rows.size).toBe(1);

    const delivered = await deliverVigilChannelEvent(admin as any, first.eventKey);
    const duplicate = await deliverVigilChannelEvent(
      admin as any,
      first.eventKey
    );

    expect(delivered).toMatchObject({ ok: true, delivered: true });
    expect(duplicate).toMatchObject({ ok: false, delivered: false });
    expect(mockPublish).toHaveBeenCalledTimes(1);
    // The total is read from the authoritative source right before delivery,
    // not supplied by the browser or frozen at enqueue time.
    expect(mockPublish).toHaveBeenCalledWith(
      expect.objectContaining({ total: 1 })
    );
    expect(admin.rows.get(first.eventKey)?.status).toBe('sent');
    expect(admin.rows.get(first.eventKey)?.message_id).toBe(42);
  });

  it('leaves the event pending when no authoritative total can be read', async () => {
    const admin = createOutboxAdmin({ totalUnavailable: true });

    const enqueued = await enqueueVigilChannelEvent(admin as any, {
      identityKey,
      sparkAt,
    });
    const result = await deliverVigilChannelEvent(admin as any, enqueued.eventKey);

    expect(result).toMatchObject({
      ok: false,
      delivered: false,
      reason: 'total_unavailable',
    });
    expect(mockPublish).not.toHaveBeenCalled();
    expect(admin.rows.get(enqueued.eventKey)?.status).toBe('pending');
    expect(admin.rows.get(enqueued.eventKey)?.last_error).toBe(
      'total_unavailable'
    );
    expect(admin.rows.get(enqueued.eventKey)?.next_attempt_at).toBeTruthy();
  });

  it('keeps a failed Telegram delivery pending and retries without duplication', async () => {
    const admin = createOutboxAdmin();

    mockPublish.mockResolvedValueOnce({ ok: false, reason: 'request_failed' });

    const enqueued = await enqueueVigilChannelEvent(admin as any, {
      identityKey,
      sparkAt,
    });
    const failed = await deliverVigilChannelEvent(admin as any, enqueued.eventKey);

    expect(failed).toMatchObject({
      ok: false,
      delivered: false,
      reason: 'request_failed',
    });
    expect(admin.rows.get(enqueued.eventKey)?.status).toBe('pending');
    expect(admin.rows.get(enqueued.eventKey)?.attempts).toBe(1);
    expect(admin.rows.get(enqueued.eventKey)?.next_attempt_at).toBeTruthy();

    const early = await flushVigilChannelOutbox(admin as any, {
      nowMs: Date.now(),
    });
    expect(early.processed).toBe(0);
    expect(mockPublish).toHaveBeenCalledTimes(1);

    const later = await flushVigilChannelOutbox(admin as any, {
      nowMs: Date.now() + 2 * 60 * 1000,
    });

    expect(later).toMatchObject({ ok: true, processed: 1, delivered: 1 });
    expect(mockPublish).toHaveBeenCalledTimes(2);
    expect(admin.rows.get(enqueued.eventKey)?.status).toBe('sent');

    await flushVigilChannelOutbox(admin as any, {
      nowMs: Date.now() + 3 * 60 * 1000,
    });
    expect(mockPublish).toHaveBeenCalledTimes(2);
  });

  it('does not create an event when enqueue is unavailable and keeps the legacy fallback', async () => {
    const admin = createOutboxAdmin({ missingTable: true });

    const result = await notifyVigilChannelSpark(admin as any, {
      identityKey,
      sparkAt,
    });

    expect(result).toMatchObject({ ok: true, delivered: true, durable: false });
    expect(mockPublish).toHaveBeenCalledTimes(1);
  });

  it('uses the durable path when the outbox exists', async () => {
    const admin = createOutboxAdmin();

    const result = await notifyVigilChannelSpark(admin as any, {
      identityKey,
      sparkAt,
    });

    expect(result).toMatchObject({ ok: true, delivered: true, durable: true });
    expect(admin.rows.size).toBe(1);
    expect(mockPublish).toHaveBeenCalledTimes(1);
  });
});
