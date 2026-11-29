/** @jest-environment node */

jest.mock('@/lib/serverAuth', () => {
  type Row = Record<string, unknown>;
  const state = {
    rows: [] as Row[],
    orders: [] as Array<{ column: string; ascending: boolean; nullsFirst: boolean }>,
    reset() {
      state.rows = [];
      state.orders = [];
    },
  };

  class Builder {
    private columns = '';

    constructor(private readonly table: string) {}

    select(columns = '*') {
      this.columns = columns;
      return this;
    }
    eq() {
      return this;
    }
    is() {
      return this;
    }
    in() {
      return this;
    }
    order(column: string, options: { ascending?: boolean; nullsFirst?: boolean } = {}) {
      state.orders.push({
        column,
        ascending: options.ascending !== false,
        nullsFirst: options.nullsFirst === true,
      });
      return this;
    }
    limit() {
      return this;
    }
    maybeSingle() {
      return Promise.resolve({ data: null, error: null });
    }
    single() {
      return Promise.resolve({ data: null, error: null });
    }
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) {
      const isQueuePage = this.table === 'pierrot_dev_prompts' && this.columns.startsWith('id,');
      return Promise.resolve({
        data: isQueuePage ? state.rows : [],
        error: null,
      }).then(resolve, reject);
    }
  }

  return {
    getServerSupabaseClient: () => ({ from: (table: string) => new Builder(table) }),
    __state: state,
  };
});

import * as serverAuth from '@/lib/serverAuth';
import { readQueuedTasksForDispatch } from '../store';

const state = (
  serverAuth as unknown as {
    __state: {
      rows: Array<Record<string, unknown>>;
      orders: Array<{ column: string; ascending: boolean; nullsFirst: boolean }>;
      reset: () => void;
    };
  }
).__state;

function row(overrides: Record<string, unknown>): Record<string, unknown> {
  return {
    id: '00000000-0000-4000-8000-000000000000',
    title: 'Task',
    task: 'Task',
    objective: 'Do the work',
    repository: 'newlove',
    base_ref: 'main',
    status: 'queued',
    priority: 0,
    queue_position: 1,
    queued_at: '2026-11-19T00:00:00.000Z',
    attempt_count: 0,
    acceptance_criteria: ['done'],
    created_at: '2026-11-19T00:00:00.000Z',
    updated_at: '2026-11-19T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => state.reset());

describe('dispatcher queue read order', () => {
  it('reads the FIFO page and never lets priority decide the head', async () => {
    state.rows = [
      row({
        id: '22222222-2222-4222-8222-222222222222',
        priority: 99,
        queue_position: 2,
      }),
      row({
        id: '11111111-1111-4111-8111-111111111111',
        priority: 0,
        queue_position: 1,
      }),
      row({
        id: '33333333-3333-4333-8333-333333333333',
        priority: 50,
        queue_position: null,
      }),
    ];

    const listing = await readQueuedTasksForDispatch(10);

    expect(listing.error).toBeNull();
    expect(listing.tasks.map((task) => task.id)).toEqual([
      '11111111-1111-4111-8111-111111111111',
      '22222222-2222-4222-8222-222222222222',
      '33333333-3333-4333-8333-333333333333',
    ]);
    expect(state.orders).toEqual([
      { column: 'queue_position', ascending: true, nullsFirst: false },
      { column: 'queued_at', ascending: true, nullsFirst: true },
      { column: 'created_at', ascending: true, nullsFirst: false },
      { column: 'id', ascending: true, nullsFirst: false },
    ]);
    expect(state.orders.map((entry) => entry.column)).not.toContain('priority');
  });

  it('keeps equal queue_position and timestamps deterministic by id', async () => {
    const sameTime = '2026-11-19T00:00:00.000Z';
    state.rows = [
      row({ id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', queue_position: 4, queued_at: sameTime }),
      row({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', queue_position: 4, queued_at: sameTime }),
    ];

    const listing = await readQueuedTasksForDispatch(10);

    expect(listing.tasks.map((task) => task.id)).toEqual([
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    ]);
  });
});
