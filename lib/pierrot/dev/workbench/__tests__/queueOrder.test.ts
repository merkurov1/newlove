/** @jest-environment node */

import { QUEUE_FIFO_ORDER, compareQueueFifo, sortQueueFifo } from '../queueOrder';

type Task = {
  id: string;
  priority: number;
  queuePosition: number | null;
  queuedAt: string | null;
  createdAt: string | null;
};

function task(overrides: Partial<Task> & Pick<Task, 'id'>): Task {
  return {
    priority: 0,
    queuePosition: 1,
    queuedAt: '2026-11-19T00:00:00.000Z',
    createdAt: '2026-11-19T00:00:00.000Z',
    ...overrides,
  };
}

describe('FIFO queue order', () => {
  it('defines queue_position, queued_at, created_at and id as the only order keys', () => {
    expect(QUEUE_FIFO_ORDER).toEqual([
      { column: 'queue_position', ascending: true, nullsFirst: false },
      { column: 'queued_at', ascending: true, nullsFirst: true },
      { column: 'created_at', ascending: true, nullsFirst: false },
      { column: 'id', ascending: true, nullsFirst: false },
    ]);
    expect(QUEUE_FIFO_ORDER.map((entry) => entry.column)).not.toContain('priority');
  });

  it('does not let a higher priority task overtake a lower queue_position', () => {
    const head = task({ id: 'head', queuePosition: 1, priority: 0 });
    const laterHighPriority = task({
      id: 'later-high-priority',
      queuePosition: 2,
      priority: 99,
      queuedAt: '2026-11-18T00:00:00.000Z',
      createdAt: '2026-11-18T00:00:00.000Z',
    });

    const sorted = sortQueueFifo([laterHighPriority, head]);

    expect(sorted.map((entry) => entry.id)).toEqual(['head', 'later-high-priority']);
    expect(compareQueueFifo(head, laterHighPriority)).toBeLessThan(0);
  });

  it('sorts null queue_position last and null queued_at first', () => {
    const sorted = sortQueueFifo([
      task({ id: 'null-position', queuePosition: null, queuedAt: null }),
      task({ id: 'position-2', queuePosition: 2 }),
      task({ id: 'position-1-null-queued', queuePosition: 1, queuedAt: null }),
      task({ id: 'position-1', queuePosition: 1 }),
    ]);

    expect(sorted.map((entry) => entry.id)).toEqual([
      'position-1-null-queued',
      'position-1',
      'position-2',
      'null-position',
    ]);
  });

  it('uses id as a stable tie-breaker for identical timestamps', () => {
    const sameTime = '2026-11-19T00:00:00.000Z';
    const sorted = sortQueueFifo([
      task({ id: 'bbbbbbbb', queuePosition: 1, queuedAt: sameTime, createdAt: sameTime }),
      task({ id: 'aaaaaaaa', queuePosition: 1, queuedAt: sameTime, createdAt: sameTime }),
      task({ id: 'cccccccc', queuePosition: 1, queuedAt: sameTime, createdAt: sameTime }),
    ]);

    expect(sorted.map((entry) => entry.id)).toEqual(['aaaaaaaa', 'bbbbbbbb', 'cccccccc']);
    // Re-running the sort on an already sorted page returns the same order.
    expect(sortQueueFifo(sorted).map((entry) => entry.id)).toEqual(sorted.map((entry) => entry.id));
  });
});
