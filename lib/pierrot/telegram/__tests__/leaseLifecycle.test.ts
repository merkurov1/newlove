/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  claimTelegramUpdateLease,
  completeTelegramUpdateLease,
  failTelegramUpdateLease,
  readTelegramUpdateLease,
  recoverExpiredTelegramLeases,
} from '../lifecycle';

type Row = Record<string, unknown>;
type Filter = { op: 'eq' | 'lt'; column: string; value: unknown };

class FakeLeaseDb {
  tableExists = true;
  rows = new Map<string, Row>();

  from(table: string) {
    if (table !== 'telegram_update_leases') throw new Error(`Unexpected table ${table}`);
    return new FakeQuery(this);
  }

  asClient(): SupabaseClient {
    return this as unknown as SupabaseClient;
  }
}

class FakeQuery {
  private filters: Filter[] = [];
  private operation: 'select' | 'insert' | 'update' = 'select';
  private payload: Row = {};
  private returnRows = false;

  constructor(private readonly db: FakeLeaseDb) {}

  select(): this {
    this.returnRows = true;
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

  eq(column: string, value: unknown): this {
    this.filters.push({ op: 'eq', column, value });
    return this;
  }

  lt(column: string, value: unknown): this {
    this.filters.push({ op: 'lt', column, value });
    return this;
  }

  maybeSingle(): Promise<{ data: unknown; error: unknown }> {
    return Promise.resolve(this.run());
  }

  then(resolve: (value: unknown) => unknown, reject?: (error: unknown) => unknown) {
    return Promise.resolve(this.run()).then(resolve, reject);
  }

  private matches(row: Row): boolean {
    return this.filters.every((filter) => {
      if (filter.op === 'eq') return String(row[filter.column]) === String(filter.value);
      return Date.parse(String(row[filter.column] ?? '')) < Date.parse(String(filter.value ?? ''));
    });
  }

  private run(): { data: unknown; error: unknown } {
    if (!this.db.tableExists) {
      return {
        data: null,
        error: {
          code: 'PGRST205',
          message: "Could not find the table 'public.telegram_update_leases' in the schema cache",
        },
      };
    }

    if (this.operation === 'insert') {
      const key = String(this.payload.update_id);
      if (this.db.rows.has(key)) return { data: null, error: { code: '23505' } };
      this.db.rows.set(key, { ...this.payload });
      return { data: null, error: null };
    }

    if (this.operation === 'update') {
      const affected: Row[] = [];
      for (const row of this.db.rows.values()) {
        if (!this.matches(row)) continue;
        Object.assign(row, this.payload);
        affected.push(row);
      }
      return {
        data: this.returnRows ? affected.map((row) => ({ update_id: row.update_id })) : null,
        error: null,
      };
    }

    const row = [...this.db.rows.values()].find((candidate) => this.matches(candidate)) ?? null;
    return { data: row, error: null };
  }
}

describe('telegram_update_leases lifecycle', () => {
  it('reports a missing relation/schema-cache entry without throwing', async () => {
    const db = new FakeLeaseDb();
    db.tableExists = false;
    const client = db.asClient();

    await expect(readTelegramUpdateLease(client, 501)).resolves.toBeNull();
    await expect(claimTelegramUpdateLease(client, 501, { leaseOwner: 'worker-a' })).resolves.toBe(
      'unavailable'
    );
  });

  it('creates, reads, completes and deduplicates one update', async () => {
    const db = new FakeLeaseDb();
    const client = db.asClient();
    const now = 1_000_000;

    await expect(
      claimTelegramUpdateLease(client, 502, { leaseOwner: 'worker-a', now })
    ).resolves.toBe('claimed');

    const lease = await readTelegramUpdateLease(client, 502);
    expect(lease).toMatchObject({
      updateId: '502',
      state: 'processing',
      attempts: 1,
      leaseOwner: 'worker-a',
    });

    await completeTelegramUpdateLease(client, 502, 'worker-a');
    expect((await readTelegramUpdateLease(client, 502))?.state).toBe('completed');

    await expect(
      claimTelegramUpdateLease(client, 502, { leaseOwner: 'worker-b', now })
    ).resolves.toBe('duplicate');
  });

  it('blocks parallel workers and reclaims after expiry', async () => {
    const db = new FakeLeaseDb();
    const client = db.asClient();
    const now = 2_000_000;

    await claimTelegramUpdateLease(client, 503, {
      leaseOwner: 'worker-a',
      now,
      leaseMs: 60_000,
    });

    await expect(
      claimTelegramUpdateLease(client, 503, { leaseOwner: 'worker-b', now: now + 1_000 })
    ).resolves.toBe('in_progress');

    await expect(
      claimTelegramUpdateLease(client, 503, { leaseOwner: 'worker-b', now: now + 61_000 })
    ).resolves.toBe('reclaim');

    const lease = await readTelegramUpdateLease(client, 503);
    expect(lease).toMatchObject({ state: 'processing', attempts: 2, leaseOwner: 'worker-b' });
  });

  it('marks a pre-delivery failure retryable and recovers expired leases', async () => {
    const db = new FakeLeaseDb();
    const client = db.asClient();
    const now = 3_000_000;

    await claimTelegramUpdateLease(client, 504, {
      leaseOwner: 'worker-a',
      now,
      leaseMs: 5_000,
    });
    await failTelegramUpdateLease(client, 504, 'worker-a', 'provider_timeout');

    expect(await readTelegramUpdateLease(client, 504)).toMatchObject({
      state: 'failed',
      errorCode: 'provider_timeout',
    });

    db.rows.set('505', {
      update_id: '505',
      state: 'processing',
      attempts: 1,
      lease_owner: 'dead-worker',
      lease_expires_at: new Date(now - 60_000).toISOString(),
      error_code: null,
    });

    await expect(recoverExpiredTelegramLeases(client, now)).resolves.toBe(1);
    expect(await readTelegramUpdateLease(client, 505)).toMatchObject({
      state: 'failed',
      errorCode: 'lease_expired',
      leaseOwner: null,
    });
  });
});
