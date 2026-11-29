/** @jest-environment node */

import { describe, expect, it, jest } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import { processTelegramUpdate } from '../processTelegramUpdate';
import { isOwnerRequestVerified, markTelegramDelivery } from '../requestContext';

type Row = Record<string, unknown>;
type Filter = { op: 'eq' | 'lt' | 'is'; column: string; value: unknown };

/**
 * Minimal in-memory Supabase double for the exact query shapes used by
 * lifecycle.ts and updateIdempotency.ts. It lets the tests exercise the real
 * claim/finish orchestration instead of mocking it.
 */
class FakeQuery {
  private filters: Filter[] = [];
  private operation: 'select' | 'insert' | 'update' | 'delete' = 'select';
  private payload: Row | null = null;
  private returningRows = false;

  constructor(
    private readonly db: FakeDb,
    private readonly table: string
  ) {}

  select(): this {
    if (this.operation !== 'insert' && this.operation !== 'delete') {
      this.returningRows = true;
    }
    return this;
  }

  insert(payload: Row): this {
    this.operation = 'insert';
    this.payload = payload;
    return this;
  }

  update(payload: Row): this {
    this.operation = 'update';
    this.payload = payload;
    return this;
  }

  delete(): this {
    this.operation = 'delete';
    return this;
  }

  eq(column: string, value: unknown): this {
    this.filters.push({ op: 'eq', column, value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ op: 'lt', column, value });
    return this;
  }

  is(column: string, value: unknown): this {
    this.filters.push({ op: 'is', column, value });
    return this;
  }

  maybeSingle(): Promise<{ data: unknown; error: unknown }> {
    return Promise.resolve(this.run());
  }

  single(): Promise<{ data: unknown; error: unknown }> {
    return Promise.resolve(this.run());
  }

  then(resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) {
    return Promise.resolve(this.run()).then(resolve, reject);
  }

  private matches(row: Row): boolean {
    return this.filters.every((filter) => {
      const value = row[filter.column];

      if (filter.op === 'eq') return String(value) === String(filter.value);
      if (filter.op === 'lt') {
        return Date.parse(String(value ?? '')) < Date.parse(String(filter.value ?? ''));
      }
      return value === filter.value;
    });
  }

  private run(): { data: unknown; error: unknown } {
    if (this.table === 'telegram_update_leases') {
      if (!this.db.leaseTableExists) {
        return {
          data: null,
          error: { code: 'PGRST205', message: 'Could not find the table in the schema cache' },
        };
      }

      if (this.operation === 'insert') {
        const row = { ...(this.payload || {}) } as Row;
        const key = String(row.update_id);

        if (this.db.leases.has(key)) return { data: null, error: { code: '23505' } };

        this.db.leases.set(key, row);
        return { data: null, error: null };
      }

      if (this.operation === 'update') {
        const affected: Row[] = [];

        for (const row of this.db.leases.values()) {
          if (!this.matches(row)) continue;
          Object.assign(row, this.payload);
          affected.push(row);
        }

        return {
          data: this.returningRows ? affected.map((row) => ({ update_id: row.update_id })) : null,
          error: null,
        };
      }

      if (this.operation === 'delete') {
        for (const [key, row] of this.db.leases) {
          if (this.matches(row)) this.db.leases.delete(key);
        }
        return { data: null, error: null };
      }

      const row =
        [...this.db.leases.entries()]
          .map(([, value]) => value)
          .find((candidate) => this.matches(candidate)) ?? null;

      return { data: row, error: null };
    }

    if (this.table === 'ingest_log') {
      if (this.db.ingestFailure) return { data: null, error: this.db.ingestFailure };

      const key = String((this.payload || {}).idempotency_key ?? '');

      if (this.operation === 'insert') {
        if (this.db.ingest.has(key)) return { data: null, error: { code: '23505' } };
        this.db.ingest.add(key);
        return { data: null, error: null };
      }

      if (this.operation === 'delete') {
        for (const existing of [...this.db.ingest]) {
          if (this.filters.every((filter) => filter.value === null)) {
            this.db.ingest.delete(existing);
          } else if (existing.includes(String(this.filters[0]?.value ?? ''))) {
            this.db.ingest.delete(existing);
          }
        }
        return { data: null, error: null };
      }

      return { data: null, error: null };
    }

    return { data: null, error: null };
  }
}

class FakeDb {
  leaseTableExists = true;
  leases = new Map<string, Row>();
  ingest = new Set<string>();
  ingestFailure: { code: string } | null = null;

  from(table: string) {
    return new FakeQuery(this, table);
  }

  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

function expiredLease(updateId: string, attempts: number): Row {
  return {
    update_id: updateId,
    state: 'processing',
    attempts,
    lease_owner: 'dead-worker',
    lease_expires_at: new Date(Date.now() - 5_000).toISOString(),
    error_code: null,
  };
}

describe('processTelegramUpdate exactly-once boundary', () => {
  it('answers a redelivered update once when the lease table is missing', async () => {
    const db = new FakeDb();
    db.leaseTableExists = false;

    let runs = 0;
    let sends = 0;

    const process = async () => {
      runs += 1;
      await markTelegramDelivery();
      sends += 1;
    };

    const first = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1001,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process,
    });

    const retry = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1001,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process,
    });

    expect(first).toEqual({ status: 'processed', delivered: true });
    expect(retry).toEqual({ status: 'duplicate' });
    expect(runs).toBe(1);
    expect(sends).toBe(1);
    expect(db.ingest.size).toBe(1);
  });

  it('keeps a pre-delivery failure retryable', async () => {
    const db = new FakeDb();
    db.leaseTableExists = false;

    let runs = 0;
    let sends = 0;
    let fail = true;

    const process = async () => {
      runs += 1;

      if (fail) {
        fail = false;
        throw new Error('provider unavailable');
      }

      await markTelegramDelivery();
      sends += 1;
    };

    const failed = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1002,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process,
    });

    expect(failed).toMatchObject({ status: 'failed', delivered: false, retryable: true });
    expect(db.ingest.size).toBe(0);

    const retry = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1002,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process,
    });

    expect(retry).toEqual({ status: 'processed', delivered: true });
    expect(runs).toBe(2);
    expect(sends).toBe(1);
  });

  it('never retries after a message already reached Telegram', async () => {
    const db = new FakeDb();
    db.leaseTableExists = false;

    let runs = 0;
    let sends = 0;

    const process = async () => {
      runs += 1;
      await markTelegramDelivery();
      sends += 1;
      throw new Error('crashed after send');
    };

    const failed = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1003,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process,
    });

    expect(failed).toMatchObject({ status: 'failed', delivered: true, retryable: false });

    const retry = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1003,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process,
    });

    expect(retry).toEqual({ status: 'duplicate' });
    expect(runs).toBe(1);
    expect(sends).toBe(1);
  });

  it('completes the lease at first delivery and deduplicates a retry', async () => {
    const db = new FakeDb();
    let runs = 0;
    let leaseStateAtDelivery: unknown = null;

    const process = async () => {
      runs += 1;
      await markTelegramDelivery();
      leaseStateAtDelivery = db.leases.get('1004')?.state;
    };

    const first = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1004,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process,
    });

    expect(first).toEqual({ status: 'processed', delivered: true });
    expect(leaseStateAtDelivery).toBe('completed');
    // The legacy store is only a fallback; it must stay untouched.
    expect(db.ingest.size).toBe(0);

    const retry = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1004,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process,
    });

    expect(retry).toEqual({ status: 'duplicate' });
    expect(runs).toBe(1);
  });

  it('marks a pre-delivery lease failure retryable and reclaims it', async () => {
    const db = new FakeDb();
    let fail = true;

    const process = async () => {
      if (fail) {
        fail = false;
        throw new Error('model timeout');
      }
      await markTelegramDelivery();
    };

    const first = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1005,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process,
    });

    expect(first).toMatchObject({ status: 'failed', delivered: false, retryable: true });
    expect(db.leases.get('1005')?.state).toBe('failed');

    const retry = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1005,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process,
    });

    expect(retry).toEqual({ status: 'processed', delivered: true });
    expect(Number(db.leases.get('1005')?.attempts)).toBe(2);
  });

  it('lets only one concurrent worker answer the same update', async () => {
    const db = new FakeDb();
    let runs = 0;

    const process = async () => {
      runs += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      await markTelegramDelivery();
    };

    const call = (leaseOwner: string) =>
      processTelegramUpdate({
        store: db.asClient(),
        updateId: 1006,
        leaseOwner,
        ownerVerified: true,
        process,
      });

    const results = await Promise.all([call('worker-a'), call('worker-b')]);
    const statuses = results.map((result) => result.status);

    expect(runs).toBe(1);
    expect(statuses.filter((status) => status === 'processed')).toHaveLength(1);
    expect(
      statuses.filter((status) => status === 'in_progress' || status === 'duplicate')
    ).toHaveLength(1);
  });

  it('reclaims an expired lease after a crashed worker', async () => {
    const db = new FakeDb();
    db.leases.set('1007', expiredLease('1007', 1));

    const result = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1007,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      recoverExpired: true,
      process: async () => {
        await markTelegramDelivery();
      },
    });

    expect(result).toEqual({ status: 'processed', delivered: true });
    expect(db.leases.get('1007')?.state).toBe('completed');
  });

  it('stops after the retry budget instead of looping forever', async () => {
    const db = new FakeDb();
    db.leases.set('1008', expiredLease('1008', 5));

    let runs = 0;
    const result = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1008,
      leaseOwner: 'worker-b',
      ownerVerified: true,
      process: async () => {
        runs += 1;
      },
    });

    expect(result).toEqual({ status: 'failed_permanent' });
    expect(runs).toBe(0);
  });

  it('fails closed when neither idempotency store is available', async () => {
    const db = new FakeDb();
    db.leaseTableExists = false;
    db.ingestFailure = { code: '08006' };

    let runs = 0;
    const result = await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1009,
      leaseOwner: 'worker-a',
      ownerVerified: true,
      process: async () => {
        runs += 1;
      },
    });

    expect(result).toEqual({ status: 'unavailable' });
    expect(runs).toBe(0);
  });

  it('waits for a slow handler instead of applying a 10 second webhook timeout', async () => {
    jest.useFakeTimers();
    const db = new FakeDb();
    let delivered = false;

    try {
      const pending = processTelegramUpdate({
        store: db.asClient(),
        updateId: 1011,
        leaseOwner: 'worker-a',
        ownerVerified: true,
        process: async () => {
          await new Promise((resolve) => setTimeout(resolve, 15_000));
          await markTelegramDelivery();
          delivered = true;
        },
      });

      await jest.advanceTimersByTimeAsync(15_000);
      const result = await pending;

      expect(result).toEqual({ status: 'processed', delivered: true });
      expect(delivered).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it('carries the verified-owner flag into the handler without leaking it', async () => {
    const db = new FakeDb();
    let observed: boolean | null = null;

    await processTelegramUpdate({
      store: db.asClient(),
      updateId: 1010,
      leaseOwner: 'worker-a',
      ownerVerified: false,
      process: async () => {
        observed = isOwnerRequestVerified();
      },
    });

    expect(observed).toBe(false);
    expect(isOwnerRequestVerified()).toBe(true);
  });
});
