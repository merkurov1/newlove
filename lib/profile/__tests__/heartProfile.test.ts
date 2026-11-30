/** @jest-environment node */

import type { SupabaseClient } from '@supabase/supabase-js';

import { ensureSupabaseHeartProfile } from '../heartProfile';
import { profileUsernameCandidate } from '../username';

type Row = Record<string, any>;

type Operation = {
  action: 'select' | 'insert' | 'update';
  values?: Row;
};

function createFakeDatabase(initial: Row[] = []) {
  const rows = new Map<string, Row>();
  const operations: Operation[] = [];

  for (const row of initial) {
    rows.set(String(row.id), { ...row });
  }

  function uniqueError(message: string) {
    return { code: '23505', message, details: message };
  }

  function from(_table: string) {
    const filters: Array<{ column: string; value: unknown }> = [];
    let action: Operation['action'] = 'select';
    let values: Row | undefined;
    let allowEmpty = false;

    const builder = {
      select() {
        return builder;
      },
      eq(column: string, value: unknown) {
        filters.push({ column, value });
        return builder;
      },
      or(expression: string) {
        expect(expression).toBe('username.is.null,username.eq.');
        allowEmpty = true;
        return builder;
      },
      insert(nextValues: Row) {
        action = 'insert';
        values = nextValues;
        return builder;
      },
      update(nextValues: Row) {
        action = 'update';
        values = nextValues;
        return builder;
      },
      async maybeSingle() {
        operations.push({ action, values });

        if (action === 'select') {
          const id = filters.find((filter) => filter.column === 'id')?.value;
          const row = rows.get(String(id));

          return { data: row ? { ...row } : null, error: null };
        }

        if (action === 'insert' && values) {
          const id = String(values.id);
          const username = String(values.username || '');

          if (rows.has(id)) {
            return { data: null, error: uniqueError('duplicate key users_pkey') };
          }

          for (const row of rows.values()) {
            if (String(row.username || '') === username) {
              return {
                data: null,
                error: uniqueError('duplicate key users_username_key'),
              };
            }
          }

          rows.set(id, { ...values });
          return { data: { ...values }, error: null };
        }

        if (action === 'update' && values) {
          const id = filters.find((filter) => filter.column === 'id')?.value;
          const row = rows.get(String(id));

          if (!row) return { data: null, error: null };
          if (!allowEmpty && String(row.username || '')) {
            return { data: null, error: null };
          }
          if (!allowEmpty && row.username !== null && row.username !== '') {
            return { data: null, error: null };
          }

          const username = String(values.username || '');

          for (const other of rows.values()) {
            if (other.id !== row.id && String(other.username || '') === username) {
              return {
                data: null,
                error: uniqueError('duplicate key users_username_key'),
              };
            }
          }

          Object.assign(row, values);
          return { data: { ...row }, error: null };
        }

        return { data: null, error: null };
      },
    };

    return builder;
  }

  return {
    client: { from } as unknown as SupabaseClient,
    rows,
    operations,
  };
}

describe('ensureSupabaseHeartProfile', () => {
  it('opens an existing profile without changing its username or data', async () => {
    const db = createFakeDatabase([
      {
        id: '11111111-1111-4111-8111-111111111111',
        username: 'anna',
        name: 'Anna',
        bio: 'Keep this',
      },
    ]);

    const profile = await ensureSupabaseHeartProfile(db.client, {
      id: '11111111-1111-4111-8111-111111111111',
      email: 'new@example.com',
      displayName: 'New Name',
    });

    expect(profile).toEqual({
      id: '11111111-1111-4111-8111-111111111111',
      username: 'anna',
      created: false,
    });
    expect(db.rows.get('11111111-1111-4111-8111-111111111111')).toMatchObject({
      username: 'anna',
      name: 'Anna',
      bio: 'Keep this',
    });
    expect(db.operations.some((operation) => operation.action !== 'select')).toBe(false);
  });

  it('assigns a missing username from the verified email local part', async () => {
    const db = createFakeDatabase([
      {
        id: '22222222-2222-4222-8222-222222222222',
        username: null,
        name: 'Pilgrim',
        bio: 'Existing bio',
      },
    ]);

    const profile = await ensureSupabaseHeartProfile(db.client, {
      id: '22222222-2222-4222-8222-222222222222',
      email: 'Pilgrim.Love@example.com',
      displayName: 'Pilgrim',
    });

    expect(profile.username).toBe('pilgrim.love');
    expect(profile.created).toBe(false);
    expect(db.rows.get('22222222-2222-4222-8222-222222222222')).toMatchObject({
      username: 'pilgrim.love',
      name: 'Pilgrim',
      bio: 'Existing bio',
    });
  });

  it('creates the canonical users row for a new registration', async () => {
    const db = createFakeDatabase();

    const profile = await ensureSupabaseHeartProfile(db.client, {
      id: '33333333-3333-4333-8333-333333333333',
      email: 'New.User@example.com',
      displayName: 'New User',
    });

    expect(profile).toEqual({
      id: '33333333-3333-4333-8333-333333333333',
      username: 'new.user',
      created: true,
    });
    expect(db.rows.get('33333333-3333-4333-8333-333333333333')).toMatchObject({
      email: 'New.User@example.com',
      username: 'new.user',
      name: 'New User',
    });
  });

  it('moves to the deterministic suffix when the initial username is taken', async () => {
    const db = createFakeDatabase([{ id: 'someone-else', username: 'pilgrim' }]);

    const input = {
      id: '44444444-4444-4444-8444-444444444444',
      email: 'pilgrim@example.com',
      displayName: 'Pilgrim',
    };
    const profile = await ensureSupabaseHeartProfile(db.client, input);
    const expected = profileUsernameCandidate('pilgrim', `sb:${input.id}`, 1);

    expect(profile.username).toBe(expected);
    expect(profile.username).not.toBe('pilgrim');
    expect(db.rows.get(input.id)).toMatchObject({ username: expected });
  });

  it('is idempotent under repeated and simultaneous first clicks', async () => {
    const db = createFakeDatabase();
    const input = {
      id: '55555555-5555-4555-8555-555555555555',
      email: 'pilgrim@example.com',
      displayName: 'Pilgrim',
    };

    const [first, second] = await Promise.all([
      ensureSupabaseHeartProfile(db.client, input),
      ensureSupabaseHeartProfile(db.client, input),
    ]);
    const third = await ensureSupabaseHeartProfile(db.client, input);

    expect(first.username).toBe('pilgrim');
    expect(second.username).toBe('pilgrim');
    expect(third.username).toBe('pilgrim');
    expect(third.created).toBe(false);
    expect(db.rows.size).toBe(1);
  });
});
