/** @jest-environment node */

import { describe, expect, it } from '@jest/globals';
import type { SupabaseClient } from '@supabase/supabase-js';

import { createEditorialStore } from '../store.server';

type Result = { data?: unknown; error?: unknown };

function fakeClient(input: {
  update: Result;
  insert: Result;
  select?: Result;
  onDelete?: (filter: Record<string, unknown>) => void;
}) {
  const calls: Array<{ op: string; values?: unknown }> = [];
  const filters: Record<string, unknown> = {};
  const client = {
    from: (table: string) => {
      calls.push({ op: `from:${table}` });

      return {
        update(values: unknown) {
          calls.push({ op: 'update', values });
          const chain = {
            eq(column: string, value: unknown) {
              filters[column] = value;
              return chain;
            },
            lt(column: string, value: unknown) {
              filters[column] = value;
              return chain;
            },
            select() {
              return Promise.resolve(input.update);
            },
          };
          return chain;
        },
        insert(values: unknown) {
          calls.push({ op: 'insert', values });
          return Promise.resolve(input.insert);
        },
        delete() {
          calls.push({ op: 'delete' });
          const chain = {
            eq(column: string, value: unknown) {
              filters[column] = value;
              return chain;
            },
            contains(column: string, value: unknown) {
              filters[column] = value;
              input.onDelete?.(filters);
              return Promise.resolve({ error: null });
            },
          };
          return chain;
        },
        select() {
          const chain = {
            eq(column: string, value: unknown) {
              filters[column] = value;
              return chain;
            },
            maybeSingle() {
              return Promise.resolve(input.select ?? { data: null, error: null });
            },
          };
          return chain;
        },
      };
    },
  } as unknown as SupabaseClient;

  return { client, calls, filters };
}

describe('editorial run lock adapter', () => {
  it('acquires by inserting the lock row when no lock exists', async () => {
    const fake = fakeClient({
      update: { data: [], error: null },
      insert: { error: null },
    });
    const store = createEditorialStore(fake.client);

    const acquired = await store.tryAcquireRunLock({
      token: 'token-1',
      now: '2026-11-29T10:00:00.000Z',
      ttlSeconds: 300,
    });

    expect(acquired).toBe(true);
    expect(fake.calls.some((call) => call.op === 'insert')).toBe(true);
    expect(fake.calls.some((call) => call.op === 'update')).toBe(true);
  });

  it('reclaims a stale lock through the conditional update', async () => {
    const fake = fakeClient({
      update: { data: [{ key: 'run_lock' }], error: null },
      insert: { error: null },
    });
    const store = createEditorialStore(fake.client);

    const acquired = await store.tryAcquireRunLock({
      token: 'token-2',
      now: '2026-11-29T10:00:00.000Z',
      ttlSeconds: 300,
    });

    expect(acquired).toBe(true);
    expect(fake.calls.some((call) => call.op === 'insert')).toBe(false);
  });

  it('reports a concurrent run when the insert conflicts', async () => {
    const fake = fakeClient({
      update: { data: [], error: null },
      insert: {
        error: { code: '23505', message: 'duplicate key value violates unique constraint' },
      },
    });
    const store = createEditorialStore(fake.client);

    const acquired = await store.tryAcquireRunLock({
      token: 'token-3',
      now: '2026-11-29T10:00:00.000Z',
      ttlSeconds: 300,
    });

    expect(acquired).toBe(false);
  });

  it('releases only the lock owned by the same token', async () => {
    const deleted: Record<string, unknown>[] = [];
    const fake = fakeClient({
      update: { data: [], error: null },
      insert: { error: null },
      onDelete: (filter) => deleted.push({ ...filter }),
    });
    const store = createEditorialStore(fake.client);

    await store.releaseRunLock('token-4');

    expect(deleted).toHaveLength(1);
    expect(deleted[0]).toMatchObject({
      key: 'run_lock',
      value: { token: 'token-4' },
    });
  });

  it('surfaces a storage error instead of silently running twice', async () => {
    const fake = fakeClient({
      update: { data: null, error: { message: 'permission denied' } },
      insert: { error: null },
    });
    const store = createEditorialStore(fake.client);

    await expect(
      store.tryAcquireRunLock({
        token: 'token-5',
        now: '2026-11-29T10:00:00.000Z',
        ttlSeconds: 300,
      })
    ).rejects.toThrow(/permission denied/);
  });
});
